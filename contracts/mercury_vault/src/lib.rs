#![no_std]
//! Mercury Vault: holds one asset (USDC), issues SEP-41 shares, and lends
//! through registered market adapters.
//!
//! The keeper proposes allocations. The vault accepts only allocations to
//! markets whose current grade in the ratings registry meets the vault's
//! floor, within per-market caps, with an idle buffer kept for withdrawals.
//! When a held market falls below the floor or its rating goes stale, anyone
//! can call `exit_market` to pull the funds back.

mod interfaces;
mod shares;
mod storage;

use interfaces::{AdapterClient, MarketKey, RatingsClient};
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, symbol_short, token,
    Address, Env, String, Vec,
};
use storage::DataKey;

pub use interfaces::MarketKey as RatingsMarketKey;

const BPS: i128 = 10_000;
/// Largest loss in total assets a rebalance may cause, in basis points.
const MAX_REBALANCE_LOSS_BPS: i128 = 10;
/// Withdrawal shortfall forgiven for rounding inside lending pools, in stroops.
const ROUNDING_DUST: i128 = 100;
/// Shares and assets counted on top of the real ones in every conversion. Without them the first depositor could
/// mint one share, send the vault a large amount directly, and round the next deposit down to almost nothing.
/// With them a donation is shared with a thousand shares nobody owns, so the attack costs more than it takes.
/// A share therefore has three more decimals than the asset.
const VIRTUAL_SHARES: i128 = 1_000;
const VIRTUAL_ASSETS: i128 = 1;
const SHARE_DECIMALS: u32 = 10;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    /// The deposit asset, e.g. USDC.
    pub asset: Address,
    pub ratings: Address,
    /// Lowest grade the vault may hold. 5 = A, 4 = BBB, 3 = BB.
    pub floor: u32,
    /// Most of the vault one market may hold, in basis points of total assets.
    pub max_market_bps: u32,
    /// Most of one market's supply the vault may be, in basis points.
    pub max_share_bps: u32,
    /// Idle balance kept for withdrawals, in basis points of total assets.
    pub buffer_bps: u32,
    /// A rating older than this, in seconds, counts as unrated.
    pub max_rating_age: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Target {
    pub market: Address,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Allocation {
    pub market: Address,
    pub adapter: Address,
    pub amount: i128,
    /// None when unrated or stale.
    pub grade: Option<u32>,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VaultError {
    Paused = 1,
    InvalidAmount = 2,
    UnknownMarket = 3,
    BelowFloor = 4,
    MarketCapExceeded = 5,
    MarketShareExceeded = 6,
    BufferTooLow = 7,
    ValueLost = 8,
    StillEligible = 9,
    InsufficientLiquidity = 10,
    DuplicateTarget = 11,
    AlreadyRegistered = 12,
    InsufficientShares = 13,
    InsufficientAllowance = 14,
    BadConfig = 15,
}

#[contract]
pub struct MercuryVault;

#[contractimpl]
impl MercuryVault {
    pub fn __constructor(
        env: Env,
        admin: Address,
        keeper: Address,
        config: Config,
        name: String,
        symbol: String,
    ) {
        validate(&env, &config);
        let s = env.storage().instance();
        s.set(&DataKey::Admin, &admin);
        s.set(&DataKey::Keeper, &keeper);
        s.set(&DataKey::Config, &config);
        s.set(&DataKey::Paused, &false);
        s.set(&DataKey::Markets, &Vec::<Address>::new(&env));
        s.set(&DataKey::Name, &name);
        s.set(&DataKey::Symbol, &symbol);
        s.set(&DataKey::TotalShares, &0i128);
    }

    // ---- admin ----

    pub fn register_market(env: Env, market: Address, adapter: Address) {
        storage::admin(&env).require_auth();
        let key = DataKey::Adapter(market.clone());
        if env.storage().instance().has(&key) {
            panic_with_error!(&env, VaultError::AlreadyRegistered);
        }
        env.storage().instance().set(&key, &adapter);
        let mut markets = storage::markets(&env);
        markets.push_back(market.clone());
        env.storage().instance().set(&DataKey::Markets, &markets);
        storage::bump(&env);
        #[allow(deprecated)]
        env.events().publish((symbol_short!("register"), market), adapter);
    }

    pub fn set_keeper(env: Env, keeper: Address) {
        storage::admin(&env).require_auth();
        env.storage().instance().set(&DataKey::Keeper, &keeper);
    }

    pub fn set_config(env: Env, config: Config) {
        storage::admin(&env).require_auth();
        validate(&env, &config);
        let old = storage::config(&env);
        if old.asset != config.asset {
            panic_with_error!(&env, VaultError::BadConfig);
        }
        env.storage().instance().set(&DataKey::Config, &config);
    }

    pub fn set_paused(env: Env, paused: bool) {
        storage::admin(&env).require_auth();
        env.storage().instance().set(&DataKey::Paused, &paused);
    }

    pub fn set_admin(env: Env, admin: Address) {
        storage::admin(&env).require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
    }

    // ---- views ----

    pub fn config(env: Env) -> Config {
        storage::config(&env)
    }

    pub fn admin(env: Env) -> Address {
        storage::admin(&env)
    }

    pub fn keeper(env: Env) -> Address {
        storage::keeper(&env)
    }

    pub fn paused(env: Env) -> bool {
        env.storage().instance().get(&DataKey::Paused).unwrap_or(false)
    }

    pub fn markets(env: Env) -> Vec<Address> {
        storage::markets(&env)
    }

    /// Idle balance plus everything held in markets.
    pub fn total_assets(env: Env) -> i128 {
        total_assets(&env)
    }

    pub fn idle(env: Env) -> i128 {
        idle(&env)
    }

    pub fn allocations(env: Env) -> Vec<Allocation> {
        let config = storage::config(&env);
        let mut out = Vec::new(&env);
        for market in storage::markets(&env).iter() {
            let adapter = storage::adapter(&env, &market);
            let amount = AdapterClient::new(&env, &adapter).balance(&market);
            out.push_back(Allocation {
                market: market.clone(),
                adapter,
                amount,
                grade: grade(&env, &config, &market),
            });
        }
        out
    }

    /// Assets a number of shares is worth right now.
    pub fn preview_redeem(env: Env, shares: i128) -> i128 {
        to_assets(&env, shares, total_assets(&env))
    }

    /// Shares a deposit of `amount` would mint right now.
    pub fn preview_deposit(env: Env, amount: i128) -> i128 {
        to_shares(&env, amount, total_assets(&env))
    }

    // ---- user actions ----

    pub fn deposit(env: Env, from: Address, amount: i128) -> i128 {
        from.require_auth();
        if Self::paused(env.clone()) {
            panic_with_error!(&env, VaultError::Paused);
        }
        if amount <= 0 {
            panic_with_error!(&env, VaultError::InvalidAmount);
        }
        let config = storage::config(&env);
        let shares = to_shares(&env, amount, total_assets(&env));
        if shares <= 0 {
            panic_with_error!(&env, VaultError::InvalidAmount);
        }
        token::Client::new(&env, &config.asset).transfer(
            &from,
            &env.current_contract_address(),
            &amount,
        );
        shares::mint(&env, &from, shares);
        storage::bump(&env);
        #[allow(deprecated)]
        env.events().publish((symbol_short!("deposit"), from), (amount, shares));
        shares
    }

    pub fn withdraw(env: Env, from: Address, shares: i128) -> i128 {
        from.require_auth();
        if shares <= 0 {
            panic_with_error!(&env, VaultError::InvalidAmount);
        }
        if shares::balance(&env, &from) < shares {
            panic_with_error!(&env, VaultError::InsufficientShares);
        }
        let config = storage::config(&env);
        let amount = to_assets(&env, shares, total_assets(&env));
        shares::burn(&env, &from, shares);

        let paid = ensure_idle(&env, &config, amount);
        token::Client::new(&env, &config.asset).transfer(
            &env.current_contract_address(),
            &from,
            &paid,
        );
        storage::bump(&env);
        #[allow(deprecated)]
        env.events().publish((symbol_short!("withdraw"), from), (paid, shares));
        paid
    }

    // ---- allocation ----

    /// Move funds to the target amounts. Markets left out of `targets` go to zero.
    pub fn rebalance(env: Env, targets: Vec<Target>) {
        storage::keeper(&env).require_auth();
        let config = storage::config(&env);
        let before = total_assets(&env);
        let vault = env.current_contract_address();
        let asset = token::Client::new(&env, &config.asset);

        // Every target must be a known market, listed once, with a sane amount.
        for (i, t) in targets.iter().enumerate() {
            if t.amount < 0 {
                panic_with_error!(&env, VaultError::InvalidAmount);
            }
            if !env.storage().instance().has(&DataKey::Adapter(t.market.clone())) {
                panic_with_error!(&env, VaultError::UnknownMarket);
            }
            for (j, other) in targets.iter().enumerate() {
                if i != j && other.market == t.market {
                    panic_with_error!(&env, VaultError::DuplicateTarget);
                }
            }
        }

        // Step 1: pull down every market above its target.
        for market in storage::markets(&env).iter() {
            let adapter = AdapterClient::new(&env, &storage::adapter(&env, &market));
            let current = adapter.balance(&market);
            let target = target_for(&targets, &market);
            if current > target {
                adapter.withdraw(&market, &(current - target), &vault);
            }
        }

        // Step 2: check every non-zero target, then top up the ones below target.
        for t in targets.iter() {
            if t.amount == 0 {
                continue;
            }
            match grade(&env, &config, &t.market) {
                Some(g) if g >= config.floor => {}
                _ => panic_with_error!(&env, VaultError::BelowFloor),
            }
            if t.amount * BPS > config.max_market_bps as i128 * before {
                panic_with_error!(&env, VaultError::MarketCapExceeded);
            }
            let adapter_id = storage::adapter(&env, &t.market);
            let adapter = AdapterClient::new(&env, &adapter_id);
            let current = adapter.balance(&t.market);
            if t.amount > current {
                let increase = t.amount - current;
                let market_after = adapter.market_supply(&t.market) + increase;
                if t.amount * BPS > config.max_share_bps as i128 * market_after {
                    panic_with_error!(&env, VaultError::MarketShareExceeded);
                }
                asset.transfer(&vault, &adapter_id, &increase);
                adapter.supply(&t.market, &increase);
            }
        }

        // Step 3: no value lost, buffer kept.
        let after = total_assets(&env);
        if after * BPS < before * (BPS - MAX_REBALANCE_LOSS_BPS) {
            panic_with_error!(&env, VaultError::ValueLost);
        }
        if idle(&env) * BPS < config.buffer_bps as i128 * after {
            panic_with_error!(&env, VaultError::BufferTooLow);
        }
        storage::bump(&env);
        #[allow(deprecated)]
        env.events().publish((symbol_short!("rebalance"),), (before, after));
    }

    /// Pull all funds out of a market that is below the floor, unrated, or
    /// stale. Anyone can call this.
    pub fn exit_market(env: Env, market: Address) -> i128 {
        let config = storage::config(&env);
        if !env.storage().instance().has(&DataKey::Adapter(market.clone())) {
            panic_with_error!(&env, VaultError::UnknownMarket);
        }
        if let Some(g) = grade(&env, &config, &market) {
            if g >= config.floor {
                panic_with_error!(&env, VaultError::StillEligible);
            }
        }
        let adapter = AdapterClient::new(&env, &storage::adapter(&env, &market));
        let held = adapter.balance(&market);
        let got = if held > 0 {
            adapter.withdraw(&market, &held, &env.current_contract_address())
        } else {
            0
        };
        #[allow(deprecated)]
        env.events().publish((symbol_short!("exit"), market), got);
        got
    }
}

// ---- SEP-41 share token ----

#[contractimpl]
impl token::TokenInterface for MercuryVault {
    fn allowance(env: Env, from: Address, spender: Address) -> i128 {
        shares::allowance(&env, &from, &spender)
    }

    fn approve(env: Env, from: Address, spender: Address, amount: i128, expiration_ledger: u32) {
        from.require_auth();
        shares::approve(&env, &from, &spender, amount, expiration_ledger);
    }

    fn balance(env: Env, id: Address) -> i128 {
        shares::balance(&env, &id)
    }

    fn transfer(env: Env, from: Address, to: soroban_sdk::MuxedAddress, amount: i128) {
        from.require_auth();
        shares::transfer(&env, &from, &to.address(), amount);
    }

    fn transfer_from(env: Env, spender: Address, from: Address, to: Address, amount: i128) {
        spender.require_auth();
        shares::spend_allowance(&env, &from, &spender, amount);
        shares::transfer(&env, &from, &to, amount);
    }

    fn burn(env: Env, from: Address, amount: i128) {
        from.require_auth();
        shares::burn(&env, &from, amount);
    }

    fn burn_from(env: Env, spender: Address, from: Address, amount: i128) {
        spender.require_auth();
        shares::spend_allowance(&env, &from, &spender, amount);
        shares::burn(&env, &from, amount);
    }

    fn decimals(_env: Env) -> u32 {
        SHARE_DECIMALS
    }

    fn name(env: Env) -> String {
        env.storage().instance().get(&DataKey::Name).unwrap()
    }

    fn symbol(env: Env) -> String {
        env.storage().instance().get(&DataKey::Symbol).unwrap()
    }
}

#[contractimpl]
impl MercuryVault {
    pub fn total_supply(env: Env) -> i128 {
        shares::total(&env)
    }
}

// ---- helpers ----

fn validate(env: &Env, c: &Config) {
    if c.floor > 7
        || c.max_market_bps == 0
        || c.max_market_bps > 10_000
        || c.max_share_bps == 0
        || c.max_share_bps > 10_000
        || c.buffer_bps > 5_000
        || c.max_rating_age == 0
    {
        panic_with_error!(env, VaultError::BadConfig);
    }
}

fn idle(env: &Env) -> i128 {
    let config = storage::config(env);
    token::Client::new(env, &config.asset).balance(&env.current_contract_address())
}

fn total_assets(env: &Env) -> i128 {
    let mut total = idle(env);
    for market in storage::markets(env).iter() {
        let adapter = storage::adapter(env, &market);
        total += AdapterClient::new(env, &adapter).balance(&market);
    }
    total
}

/// Rounds down, in the vault's favour.
fn to_shares(env: &Env, amount: i128, assets: i128) -> i128 {
    amount * (shares::total(env) + VIRTUAL_SHARES) / (assets + VIRTUAL_ASSETS)
}

/// Rounds down, in the vault's favour.
fn to_assets(env: &Env, shares_amount: i128, assets: i128) -> i128 {
    shares_amount * (assets + VIRTUAL_ASSETS) / (shares::total(env) + VIRTUAL_SHARES)
}

fn grade(env: &Env, config: &Config, market: &Address) -> Option<u32> {
    RatingsClient::new(env, &config.ratings).grade_of(
        &MarketKey { pool: market.clone(), asset: config.asset.clone() },
        &config.max_rating_age,
    )
}

fn target_for(targets: &Vec<Target>, market: &Address) -> i128 {
    for t in targets.iter() {
        if &t.market == market {
            return t.amount;
        }
    }
    0
}

/// Make sure `amount` is idle, pulling from the lowest graded markets first.
/// Returns what can be paid, which is `amount` unless pools rounded down by dust.
fn ensure_idle(env: &Env, config: &Config, amount: i128) -> i128 {
    let vault = env.current_contract_address();
    let mut have = idle(env);
    if have >= amount {
        return amount;
    }
    // Order markets by grade, unrated first.
    let mut ordered: Vec<(i64, Address)> = Vec::new(env);
    for market in storage::markets(env).iter() {
        let g = grade(env, config, &market).map(|g| g as i64).unwrap_or(-1);
        let mut idx = ordered.len();
        for (i, (og, _)) in ordered.iter().enumerate() {
            if g < og {
                idx = i as u32;
                break;
            }
        }
        ordered.insert(idx, (g, market));
    }
    for (_, market) in ordered.iter() {
        if have >= amount {
            break;
        }
        let adapter = AdapterClient::new(env, &storage::adapter(env, &market));
        let held = adapter.balance(&market);
        if held <= 0 {
            continue;
        }
        let need = amount - have;
        let take = if held < need { held } else { need };
        adapter.withdraw(&market, &take, &vault);
        have = idle(env);
    }
    if have >= amount {
        amount
    } else if amount - have <= ROUNDING_DUST {
        have
    } else {
        panic_with_error!(env, VaultError::InsufficientLiquidity)
    }
}

#[cfg(test)]
mod test;
