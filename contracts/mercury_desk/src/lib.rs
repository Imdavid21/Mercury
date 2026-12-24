#![no_std]
#![allow(deprecated)]
//! Mercury collateral desk: USDC loans against tokenized assets, sized by grade.
//!
//! Lenders deposit USDC for shares. Borrowers post an approved tokenized asset
//! (a treasury fund, a money market fund, a bond token) and borrow USDC up to a
//! limit. The limit is the collateral's guarded price times a loan-to-value
//! ratio read from the asset's onchain Mercury grade. A downgrade lowers the
//! limit at once; a missing or stale grade or price lends nothing. Anyone can
//! repay part of a loan above its liquidation line and take collateral at a
//! small discount.

use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, panic_with_error, token,
    Address, Env, Map, Symbol, Vec,
};

const SCALE: i128 = 1_000_000_000_000; // 1e12, borrow index precision
const PRICE_ONE: i128 = 100_000_000_000_000; // 1e14, Price Guard precision
const BPS: i128 = 10_000;
const YEAR: i128 = 31_536_000;
const TTL_THRESHOLD: u32 = 500_000;
const TTL_EXTEND: u32 = 3_000_000;
/// Shares and assets counted on top of the real ones when lenders' shares are priced, so the first lender cannot
/// inflate the share price with a direct transfer and round the next one down. Same guard as the vault.
const VIRTUAL_SHARES: i128 = 1_000;
const VIRTUAL_ASSETS: i128 = 1;

// ---- external interfaces -------------------------------------------------

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MarketKey {
    pub pool: Address,
    pub asset: Address,
}

#[contractclient(name = "RatingsClient")]
#[allow(dead_code)]
pub trait Ratings {
    fn grade_of(env: Env, market: MarketKey, max_age: u64) -> Option<u32>;
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GuardedPrice {
    pub price: i128,
    pub decimals: u32,
    pub timestamp: u64,
    pub feeds_used: u32,
    pub spread_bps: u32,
}

#[contractclient(name = "GuardClient")]
#[allow(dead_code)]
pub trait Guard {
    fn price(env: Env, token: Address) -> GuardedPrice;
}

// ---- types -----------------------------------------------------------------

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub usdc: Address,
    pub ratings: Address,
    pub guard: Address,
    /// Loan-to-value in basis points for each grade, D (0) to AAA (7).
    pub ltv_bps: Vec<u32>,
    /// Liquidation line sits this far above the loan-to-value, in basis points.
    pub liq_buffer_bps: u32,
    /// Discount a liquidator receives on seized collateral, in basis points.
    pub liq_bonus_bps: u32,
    /// Fixed yearly borrow rate in basis points.
    pub rate_bps: u32,
    /// Oldest grade the desk will lend against, in seconds.
    pub max_rating_age: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Collateral {
    pub asset: Address,
    pub amount: i128,
    /// Grade read now, or none when missing or stale.
    pub grade: Option<u32>,
    /// Guarded price at 14 decimals, zero when it cannot be read.
    pub price: i128,
    /// USDC value at 7 decimals.
    pub value: i128,
    pub ltv_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Position {
    pub debt: i128,
    /// Most USDC the account may owe now.
    pub limit: i128,
    /// Debt above this can be liquidated.
    pub liquidation_line: i128,
    pub collateral: Vec<Collateral>,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum DeskError {
    NotPositive = 1,
    UnknownAsset = 2,
    OverLimit = 3,
    InsufficientCollateral = 4,
    InsufficientLiquidity = 5,
    InsufficientShares = 6,
    Healthy = 7,
    BadConfig = 8,
    NothingOwed = 9,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Admin,
    Config,
    Assets,
    TotalShares,
    Shares(Address),
    /// Debt in index units (scaled debt).
    TotalScaled,
    Scaled(Address),
    Index,
    Accrued,
    /// Per-account collateral: asset -> amount.
    Posted(Address),
}

#[contract]
pub struct MercuryDesk;

#[contractimpl]
impl MercuryDesk {
    pub fn __constructor(env: Env, admin: Address, config: Config) {
        check_config(&env, &config);
        let s = env.storage().instance();
        s.set(&DataKey::Admin, &admin);
        s.set(&DataKey::Config, &config);
        s.set(&DataKey::Assets, &Vec::<Address>::new(&env));
        s.set(&DataKey::Index, &SCALE);
        s.set(&DataKey::Accrued, &env.ledger().timestamp());
        s.set(&DataKey::TotalShares, &0i128);
        s.set(&DataKey::TotalScaled, &0i128);
    }

    // ---- admin ----

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Admin).unwrap()
    }

    pub fn set_admin(env: Env, admin: Address) {
        Self::admin(env.clone()).require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
    }

    pub fn set_config(env: Env, config: Config) {
        Self::admin(env.clone()).require_auth();
        check_config(&env, &config);
        accrue(&env);
        env.storage().instance().set(&DataKey::Config, &config);
    }

    /// Accept a tokenized asset as collateral. Its grade still decides how much it lends.
    pub fn add_asset(env: Env, asset: Address) {
        Self::admin(env.clone()).require_auth();
        let mut assets = Self::assets(env.clone());
        if !assets.contains(&asset) {
            assets.push_back(asset);
            env.storage().instance().set(&DataKey::Assets, &assets);
        }
    }

    // ---- views ----

    pub fn config(env: Env) -> Config {
        env.storage().instance().get(&DataKey::Config).unwrap()
    }

    pub fn assets(env: Env) -> Vec<Address> {
        env.storage().instance().get(&DataKey::Assets).unwrap()
    }

    /// Loan-to-value for an asset right now, from its onchain grade. Zero if ungraded or stale.
    pub fn ltv_of(env: Env, asset: Address) -> u32 {
        ltv_now(&env, &Self::config(env.clone()), &asset).1
    }

    pub fn cash(env: Env) -> i128 {
        token::Client::new(&env, &Self::config(env.clone()).usdc).balance(&env.current_contract_address())
    }

    pub fn total_debt(env: Env) -> i128 {
        to_debt(&env, scaled_total(&env), index_now(&env))
    }

    pub fn total_assets(env: Env) -> i128 {
        Self::cash(env.clone()) + Self::total_debt(env)
    }

    pub fn utilization_bps(env: Env) -> u32 {
        let total = Self::total_assets(env.clone());
        if total == 0 {
            return 0;
        }
        (Self::total_debt(env) * BPS / total) as u32
    }

    pub fn shares_of(env: Env, who: Address) -> i128 {
        env.storage().persistent().get(&DataKey::Shares(who)).unwrap_or(0)
    }

    pub fn total_shares(env: Env) -> i128 {
        env.storage().instance().get(&DataKey::TotalShares).unwrap_or(0)
    }

    /// USDC a number of lender shares is worth now. Rounds down.
    pub fn preview_redeem(env: Env, shares: i128) -> i128 {
        let ts = Self::total_shares(env.clone());
        shares * (Self::total_assets(env) + VIRTUAL_ASSETS) / (ts + VIRTUAL_SHARES)
    }

    pub fn debt_of(env: Env, who: Address) -> i128 {
        to_debt(&env, scaled_of(&env, &who), index_now(&env))
    }

    pub fn position(env: Env, who: Address) -> Position {
        let cfg = Self::config(env.clone());
        position(&env, &cfg, &who, index_now(&env))
    }

    // ---- lenders ----

    pub fn lend(env: Env, from: Address, amount: i128) -> i128 {
        from.require_auth();
        positive(&env, amount);
        accrue(&env);
        let total = Self::total_assets(env.clone());
        let ts = Self::total_shares(env.clone());
        let shares = amount * (ts + VIRTUAL_SHARES) / (total + VIRTUAL_ASSETS);
        positive(&env, shares);
        let cfg = Self::config(env.clone());
        token::Client::new(&env, &cfg.usdc).transfer(&from, &env.current_contract_address(), &amount);
        set_shares(&env, &from, Self::shares_of(env.clone(), from.clone()) + shares);
        env.storage().instance().set(&DataKey::TotalShares, &(ts + shares));
        bump(&env);
        env.events().publish((Symbol::new(&env, "lend"), from), (amount, shares));
        shares
    }

    pub fn redeem(env: Env, from: Address, shares: i128) -> i128 {
        from.require_auth();
        positive(&env, shares);
        accrue(&env);
        let have = Self::shares_of(env.clone(), from.clone());
        if shares > have {
            panic_with_error!(&env, DeskError::InsufficientShares);
        }
        let amount = Self::preview_redeem(env.clone(), shares);
        if amount > Self::cash(env.clone()) {
            panic_with_error!(&env, DeskError::InsufficientLiquidity);
        }
        set_shares(&env, &from, have - shares);
        let ts = Self::total_shares(env.clone());
        env.storage().instance().set(&DataKey::TotalShares, &(ts - shares));
        let cfg = Self::config(env.clone());
        token::Client::new(&env, &cfg.usdc).transfer(&env.current_contract_address(), &from, &amount);
        env.events().publish((Symbol::new(&env, "redeem"), from), (amount, shares));
        amount
    }

    // ---- borrowers ----

    pub fn post(env: Env, from: Address, asset: Address, amount: i128) {
        from.require_auth();
        positive(&env, amount);
        if !Self::assets(env.clone()).contains(&asset) {
            panic_with_error!(&env, DeskError::UnknownAsset);
        }
        token::Client::new(&env, &asset).transfer(&from, &env.current_contract_address(), &amount);
        let mut posted = posted_of(&env, &from);
        posted.set(asset.clone(), posted.get(asset.clone()).unwrap_or(0) + amount);
        set_posted(&env, &from, &posted);
        env.events().publish((Symbol::new(&env, "post"), from, asset), amount);
    }

    pub fn unpost(env: Env, from: Address, asset: Address, amount: i128) {
        from.require_auth();
        positive(&env, amount);
        let index = accrue(&env);
        let mut posted = posted_of(&env, &from);
        let have = posted.get(asset.clone()).unwrap_or(0);
        if amount > have {
            panic_with_error!(&env, DeskError::InsufficientCollateral);
        }
        posted.set(asset.clone(), have - amount);
        set_posted(&env, &from, &posted);
        let cfg = Self::config(env.clone());
        let pos = position(&env, &cfg, &from, index);
        if pos.debt > pos.limit {
            panic_with_error!(&env, DeskError::OverLimit);
        }
        token::Client::new(&env, &asset).transfer(&env.current_contract_address(), &from, &amount);
        env.events().publish((Symbol::new(&env, "unpost"), from, asset), amount);
    }

    pub fn borrow(env: Env, from: Address, amount: i128) {
        from.require_auth();
        positive(&env, amount);
        let index = accrue(&env);
        if amount > Self::cash(env.clone()) {
            panic_with_error!(&env, DeskError::InsufficientLiquidity);
        }
        let cfg = Self::config(env.clone());
        let pos = position(&env, &cfg, &from, index);
        if pos.debt + amount > pos.limit {
            panic_with_error!(&env, DeskError::OverLimit);
        }
        add_scaled(&env, &from, ceil_div(amount * SCALE, index));
        token::Client::new(&env, &cfg.usdc).transfer(&env.current_contract_address(), &from, &amount);
        env.events().publish((Symbol::new(&env, "borrow"), from), amount);
    }

    /// Repay up to `amount` of `on_behalf`'s debt. Anything over the debt comes straight back. Returns what was repaid.
    pub fn repay(env: Env, from: Address, on_behalf: Address, amount: i128) -> i128 {
        from.require_auth();
        positive(&env, amount);
        let index = accrue(&env);
        let paid = repay_inner(&env, &from, &on_behalf, amount, amount, index);
        env.events().publish((Symbol::new(&env, "repay"), on_behalf), paid);
        paid
    }

    /// Repay part of a loan above its liquidation line and take `asset` collateral at a discount.
    /// At most half the debt is repaid per call, and the rest of `amount` comes straight back. Returns the collateral seized.
    pub fn liquidate(env: Env, liquidator: Address, borrower: Address, asset: Address, amount: i128) -> i128 {
        liquidator.require_auth();
        positive(&env, amount);
        let index = accrue(&env);
        let cfg = Self::config(env.clone());
        let pos = position(&env, &cfg, &borrower, index);
        if pos.debt <= pos.liquidation_line {
            panic_with_error!(&env, DeskError::Healthy);
        }
        let price = GuardClient::new(&env, &cfg.guard).price(&asset).price;
        let mut posted = posted_of(&env, &borrower);
        let have = posted.get(asset.clone()).unwrap_or(0);
        if have == 0 || price <= 0 {
            panic_with_error!(&env, DeskError::InsufficientCollateral);
        }
        let max_repay = pos.debt / 2;
        let want = amount.min(max_repay).max(1);
        // Collateral worth the repayment plus the bonus, capped by what is posted.
        let mut seize = want * (BPS + cfg.liq_bonus_bps as i128) * PRICE_ONE / BPS / price;
        let mut pay = want;
        if seize > have {
            seize = have;
            pay = have * price * BPS / (BPS + cfg.liq_bonus_bps as i128) / PRICE_ONE;
        }
        let paid = repay_inner(&env, &liquidator, &borrower, amount, pay, index);
        posted.set(asset.clone(), have - seize);
        set_posted(&env, &borrower, &posted);
        token::Client::new(&env, &asset).transfer(&env.current_contract_address(), &liquidator, &seize);
        env.events().publish((Symbol::new(&env, "liquidate"), borrower, asset), (paid, seize));
        seize
    }
}

// ---- internals ---------------------------------------------------------------

fn check_config(env: &Env, c: &Config) {
    if c.ltv_bps.len() != 8 || c.liq_bonus_bps > 2_000 || c.rate_bps > 10_000 {
        panic_with_error!(env, DeskError::BadConfig);
    }
    let mut last = 0u32;
    for v in c.ltv_bps.iter() {
        if v < last || v as i128 + c.liq_buffer_bps as i128 > BPS {
            panic_with_error!(env, DeskError::BadConfig);
        }
        last = v;
    }
}

fn positive(env: &Env, n: i128) {
    if n <= 0 {
        panic_with_error!(env, DeskError::NotPositive);
    }
}

fn ceil_div(a: i128, b: i128) -> i128 {
    (a + b - 1) / b
}

fn bump(env: &Env) {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

fn index_now(env: &Env) -> i128 {
    let s = env.storage().instance();
    let index: i128 = s.get(&DataKey::Index).unwrap();
    let last: u64 = s.get(&DataKey::Accrued).unwrap();
    let cfg: Config = s.get(&DataKey::Config).unwrap();
    let dt = env.ledger().timestamp().saturating_sub(last) as i128;
    index + index * cfg.rate_bps as i128 * dt / (BPS * YEAR)
}

fn accrue(env: &Env) -> i128 {
    let index = index_now(env);
    let s = env.storage().instance();
    s.set(&DataKey::Index, &index);
    s.set(&DataKey::Accrued, &env.ledger().timestamp());
    bump(env);
    index
}

fn scaled_total(env: &Env) -> i128 {
    env.storage().instance().get(&DataKey::TotalScaled).unwrap_or(0)
}

fn scaled_of(env: &Env, who: &Address) -> i128 {
    env.storage().persistent().get(&DataKey::Scaled(who.clone())).unwrap_or(0)
}

fn to_debt(_env: &Env, scaled: i128, index: i128) -> i128 {
    ceil_div(scaled * index, SCALE)
}

fn add_scaled(env: &Env, who: &Address, delta: i128) {
    let key = DataKey::Scaled(who.clone());
    let v = scaled_of(env, who) + delta;
    env.storage().persistent().set(&key, &v);
    env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
    env.storage().instance().set(&DataKey::TotalScaled, &(scaled_total(env) + delta));
}

/// Take `offered` from the payer, use up to `amount` of it against the debt, and hand the rest back.
///
/// The payer signs for the exact transfer, and the debt grows with every second between signing and landing. So the
/// transfer is always the amount they named, never the debt itself. Otherwise paying a loan in full would be
/// rejected whenever interest moved by a single unit on the way.
fn repay_inner(env: &Env, from: &Address, on_behalf: &Address, offered: i128, amount: i128, index: i128) -> i128 {
    let scaled = scaled_of(env, on_behalf);
    if scaled == 0 {
        panic_with_error!(env, DeskError::NothingOwed);
    }
    let debt = to_debt(env, scaled, index);
    let pay = amount.min(debt);
    let cut = if pay == debt { scaled } else { (pay * SCALE / index).min(scaled) };
    let cfg: Config = env.storage().instance().get(&DataKey::Config).unwrap();
    let usdc = token::Client::new(env, &cfg.usdc);
    let desk = env.current_contract_address();
    usdc.transfer(from, &desk, &offered);
    if offered > pay {
        usdc.transfer(&desk, from, &(offered - pay));
    }
    add_scaled(env, on_behalf, -cut);
    pay
}

fn set_shares(env: &Env, who: &Address, v: i128) {
    let key = DataKey::Shares(who.clone());
    env.storage().persistent().set(&key, &v);
    env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
}

fn posted_of(env: &Env, who: &Address) -> Map<Address, i128> {
    env.storage().persistent().get(&DataKey::Posted(who.clone())).unwrap_or(Map::new(env))
}

fn set_posted(env: &Env, who: &Address, m: &Map<Address, i128>) {
    let key = DataKey::Posted(who.clone());
    env.storage().persistent().set(&key, m);
    env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
}

/// (grade, ltv) for an asset now. A missing or stale grade lends nothing.
fn ltv_now(env: &Env, cfg: &Config, asset: &Address) -> (Option<u32>, u32) {
    let key = MarketKey { pool: env.current_contract_address(), asset: asset.clone() };
    let grade = RatingsClient::new(env, &cfg.ratings).grade_of(&key, &cfg.max_rating_age);
    let ltv = match grade {
        Some(g) if g < 8 => cfg.ltv_bps.get(g).unwrap_or(0),
        _ => 0,
    };
    (grade, ltv)
}

fn position(env: &Env, cfg: &Config, who: &Address, index: i128) -> Position {
    let posted = posted_of(env, who);
    let guard = GuardClient::new(env, &cfg.guard);
    let mut collateral = Vec::new(env);
    let mut limit = 0i128;
    let mut line = 0i128;
    for (asset, amount) in posted.iter() {
        if amount == 0 {
            continue;
        }
        let (grade, ltv) = ltv_now(env, cfg, &asset);
        // A price the guard refuses counts as zero: the desk will not lend against it.
        let price = match guard.try_price(&asset) {
            Ok(Ok(p)) => p.price,
            _ => 0,
        };
        let value = amount * price / PRICE_ONE;
        limit += value * ltv as i128 / BPS;
        if ltv > 0 {
            line += value * (ltv + cfg.liq_buffer_bps) as i128 / BPS;
        }
        collateral.push_back(Collateral { asset, amount, grade, price, value, ltv_bps: ltv });
    }
    Position { debt: to_debt(env, scaled_of(env, who), index), limit, liquidation_line: line, collateral }
}

#[cfg(test)]
mod test;
