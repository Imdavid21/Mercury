#![no_std]
//! Price Guard: a median price across several SEP-40 feeds, returned only
//! when enough feeds are fresh and they agree with each other.
//!
//! Every price is normalised to 14 decimals before it is compared.

use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, panic_with_error,
    Address, Env, Symbol, Vec,
};

pub const PRICE_DECIMALS: u32 = 14;
const MAX_FEEDS: u32 = 8;

/// SEP-40 asset identifier.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

/// SEP-40 price record.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

#[contractclient(name = "Sep40Client")]
#[allow(dead_code)]
pub trait Sep40 {
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
    fn decimals(env: Env) -> u32;
}

/// One feed: an oracle contract and how that oracle names the asset.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Feed {
    pub oracle: Address,
    pub asset: Asset,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AssetConfig {
    pub feeds: Vec<Feed>,
    /// Oldest acceptable price, in seconds.
    pub max_age: u64,
    /// Largest acceptable gap between the highest and lowest fresh price, in basis points of the median.
    pub max_spread_bps: u32,
    /// Fewest fresh feeds needed to return a price.
    pub min_feeds: u32,
}

/// Status of one feed reading.
pub const FEED_OK: u32 = 0;
pub const FEED_MISSING: u32 = 1;
pub const FEED_STALE: u32 = 2;
pub const FEED_FAILED: u32 = 3;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FeedReading {
    pub oracle: Address,
    /// Normalised to 14 decimals. Zero unless the status is OK or stale.
    pub price: i128,
    pub timestamp: u64,
    pub status: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GuardedPrice {
    pub price: i128,
    pub decimals: u32,
    /// Timestamp of the oldest feed used.
    pub timestamp: u64,
    pub feeds_used: u32,
    pub spread_bps: u32,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum GuardError {
    NoConfig = 1,
    InsufficientFeeds = 2,
    Divergent = 3,
    BadConfig = 4,
}

#[contracttype]
enum DataKey {
    Admin,
    Config(Address),
}

#[contract]
pub struct PriceGuard;

#[contractimpl]
impl PriceGuard {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&DataKey::Admin, &admin);
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Admin).unwrap()
    }

    pub fn set_admin(env: Env, new_admin: Address) {
        Self::admin(env.clone()).require_auth();
        env.storage().instance().set(&DataKey::Admin, &new_admin);
    }

    /// Configure the feeds for a token. `token` is the asset's contract address.
    pub fn set_config(env: Env, token: Address, config: AssetConfig) {
        Self::admin(env.clone()).require_auth();
        let n = config.feeds.len();
        if n == 0
            || n > MAX_FEEDS
            || config.min_feeds == 0
            || config.min_feeds > n
            || config.max_age == 0
            || config.max_spread_bps == 0
        {
            panic_with_error!(&env, GuardError::BadConfig);
        }
        let key = DataKey::Config(token);
        env.storage().persistent().set(&key, &config);
        env.storage().persistent().extend_ttl(&key, 500_000, 3_000_000);
        env.storage().instance().extend_ttl(500_000, 3_000_000);
    }

    pub fn config(env: Env, token: Address) -> Option<AssetConfig> {
        env.storage().persistent().get(&DataKey::Config(token))
    }

    /// Every feed's reading for a token, including failed and stale ones.
    pub fn feeds(env: Env, token: Address) -> Vec<FeedReading> {
        let config = load_config(&env, &token);
        read_feeds(&env, &config)
    }

    /// The median price for a token. Fails if too few feeds are fresh or the
    /// fresh feeds disagree by more than the configured spread.
    pub fn price(env: Env, token: Address) -> GuardedPrice {
        let config = load_config(&env, &token);
        let readings = read_feeds(&env, &config);

        let mut prices: Vec<i128> = Vec::new(&env);
        let mut oldest = u64::MAX;
        for r in readings.iter() {
            if r.status == FEED_OK {
                prices.push_back(r.price);
                if r.timestamp < oldest {
                    oldest = r.timestamp;
                }
            }
        }
        let n = prices.len();
        if n < config.min_feeds || n == 0 {
            panic_with_error!(&env, GuardError::InsufficientFeeds);
        }

        let sorted = sort(&env, &prices);
        let median = if n % 2 == 1 {
            sorted.get_unchecked(n / 2)
        } else {
            (sorted.get_unchecked(n / 2 - 1) + sorted.get_unchecked(n / 2)) / 2
        };
        if median <= 0 {
            panic_with_error!(&env, GuardError::Divergent);
        }
        let spread = sorted.get_unchecked(n - 1) - sorted.get_unchecked(0);
        let spread_bps = (spread * 10_000 / median) as u32;
        if spread_bps > config.max_spread_bps {
            panic_with_error!(&env, GuardError::Divergent);
        }

        GuardedPrice {
            price: median,
            decimals: PRICE_DECIMALS,
            timestamp: oldest,
            feeds_used: n,
            spread_bps,
        }
    }
}

fn load_config(env: &Env, token: &Address) -> AssetConfig {
    match env.storage().persistent().get(&DataKey::Config(token.clone())) {
        Some(c) => c,
        None => panic_with_error!(env, GuardError::NoConfig),
    }
}

fn read_feeds(env: &Env, config: &AssetConfig) -> Vec<FeedReading> {
    let now = env.ledger().timestamp();
    let mut out = Vec::new(env);
    for feed in config.feeds.iter() {
        let client = Sep40Client::new(env, &feed.oracle);
        let decimals = match client.try_decimals() {
            Ok(Ok(d)) => d,
            _ => {
                out.push_back(FeedReading {
                    oracle: feed.oracle.clone(),
                    price: 0,
                    timestamp: 0,
                    status: FEED_FAILED,
                });
                continue;
            }
        };
        let reading = match client.try_lastprice(&feed.asset) {
            Ok(Ok(Some(p))) => {
                let price = normalise(p.price, decimals);
                let stale = p.timestamp > now || now - p.timestamp > config.max_age;
                FeedReading {
                    oracle: feed.oracle.clone(),
                    price,
                    timestamp: p.timestamp,
                    status: if stale || price <= 0 { FEED_STALE } else { FEED_OK },
                }
            }
            Ok(Ok(None)) => FeedReading {
                oracle: feed.oracle.clone(),
                price: 0,
                timestamp: 0,
                status: FEED_MISSING,
            },
            _ => FeedReading {
                oracle: feed.oracle.clone(),
                price: 0,
                timestamp: 0,
                status: FEED_FAILED,
            },
        };
        out.push_back(reading);
    }
    out
}

fn normalise(price: i128, decimals: u32) -> i128 {
    if decimals == PRICE_DECIMALS {
        price
    } else if decimals < PRICE_DECIMALS {
        price * 10i128.pow(PRICE_DECIMALS - decimals)
    } else {
        price / 10i128.pow(decimals - PRICE_DECIMALS)
    }
}

/// Insertion sort. Feed lists are capped at 8 entries.
fn sort(env: &Env, values: &Vec<i128>) -> Vec<i128> {
    let mut out: Vec<i128> = Vec::new(env);
    for v in values.iter() {
        let mut idx = out.len();
        for (i, existing) in out.iter().enumerate() {
            if v < existing {
                idx = i as u32;
                break;
            }
        }
        out.insert(idx, v);
    }
    out
}

#[cfg(test)]
mod test;
