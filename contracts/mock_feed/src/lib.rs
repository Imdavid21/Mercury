#![no_std]
//! A SEP-40 price feed whose prices are set by an admin.
//!
//! Used in tests and, clearly labelled, on testnet where a real feed does not
//! cover an asset. It is never used on mainnet.

use soroban_sdk::{contract, contractimpl, contracttype, Address, Env, Symbol};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

#[contracttype]
enum DataKey {
    Admin,
    Decimals,
    Price(Asset),
    /// A reference price that reads as fresh at every ledger.
    Pinned(Asset),
}

/// About 170 days at 5 seconds a ledger, just under the longest a ledger entry may live.
const PIN_TTL: u32 = 3_000_000;

#[contract]
pub struct MockFeed;

#[contractimpl]
impl MockFeed {
    pub fn __constructor(env: Env, admin: Address, decimals: u32) {
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Decimals, &decimals);
    }

    /// Set the price for an asset. A timestamp of 0 means "now".
    pub fn set_price(env: Env, asset: Asset, price: i128, timestamp: u64) {
        let admin: Address = env.storage().instance().get(&DataKey::Admin).unwrap();
        admin.require_auth();
        let ts = if timestamp == 0 { env.ledger().timestamp() } else { timestamp };
        let key = DataKey::Price(asset);
        env.storage().persistent().set(&key, &PriceData { price, timestamp: ts });
        env.storage().persistent().extend_ttl(&key, 100_000, 500_000);
        env.storage().instance().extend_ttl(100_000, 500_000);
    }

    /// Pin a reference price for a test asset whose price does not move. It reads as fresh at every ledger, so
    /// a testnet deployment keeps working when nobody is there to refresh it. `set_price` still takes precedence
    /// for an asset that has been unpinned.
    pub fn pin(env: Env, asset: Asset, price: i128) {
        Self::admin(env.clone()).require_auth();
        let key = DataKey::Pinned(asset);
        env.storage().persistent().set(&key, &price);
        env.storage().persistent().extend_ttl(&key, PIN_TTL, PIN_TTL);
        env.storage().instance().extend_ttl(PIN_TTL, PIN_TTL);
    }

    pub fn unpin(env: Env, asset: Asset) {
        Self::admin(env.clone()).require_auth();
        env.storage().persistent().remove(&DataKey::Pinned(asset));
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Admin).unwrap()
    }

    pub fn set_admin(env: Env, new_admin: Address) {
        Self::admin(env.clone()).require_auth();
        env.storage().instance().set(&DataKey::Admin, &new_admin);
    }

    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        if let Some(price) = env.storage().persistent().get::<_, i128>(&DataKey::Pinned(asset.clone())) {
            return Some(PriceData { price, timestamp: env.ledger().timestamp() });
        }
        env.storage().persistent().get(&DataKey::Price(asset))
    }

    pub fn decimals(env: Env) -> u32 {
        env.storage().instance().get(&DataKey::Decimals).unwrap_or(14)
    }

    /// SEP-40 resolution in seconds.
    pub fn resolution(_env: Env) -> u32 {
        300
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::{Address as _, Ledger};

    fn setup() -> (Env, MockFeedClient<'static>, Asset) {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1_000);
        let admin = Address::generate(&env);
        let id = env.register(MockFeed, (admin, 14u32));
        let asset = Asset::Stellar(Address::generate(&env));
        (env.clone(), MockFeedClient::new(&env, &id), asset)
    }

    #[test]
    fn a_set_price_keeps_its_timestamp_and_goes_stale() {
        let (env, feed, asset) = setup();
        feed.set_price(&asset, &105, &0);
        env.ledger().set_timestamp(90_000);
        assert_eq!(feed.lastprice(&asset), Some(PriceData { price: 105, timestamp: 1_000 }));
    }

    #[test]
    fn a_pinned_price_reads_as_fresh_until_unpinned() {
        let (env, feed, asset) = setup();
        feed.set_price(&asset, &105, &0);
        feed.pin(&asset, &110);
        env.ledger().set_timestamp(90_000);
        assert_eq!(feed.lastprice(&asset), Some(PriceData { price: 110, timestamp: 90_000 }));
        feed.unpin(&asset);
        assert_eq!(feed.lastprice(&asset), Some(PriceData { price: 105, timestamp: 1_000 }));
    }

    #[test]
    #[should_panic]
    fn only_the_admin_can_pin() {
        let env = Env::default();
        let admin = Address::generate(&env);
        let id = env.register(MockFeed, (admin, 14u32));
        let asset = Asset::Stellar(Address::generate(&env));
        MockFeedClient::new(&env, &id).pin(&asset, &1);
    }
}
