use soroban_sdk::{contractclient, contracttype, Address, Env};

/// Same shape as `MarketKey` in the ratings contract, so the two encode identically.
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

/// Every market adapter implements this interface. Only its vault may call
/// `supply` and `withdraw`.
#[contractclient(name = "AdapterClient")]
#[allow(dead_code)]
pub trait Adapter {
    /// Lend `amount`, already transferred to the adapter, into `market`.
    fn supply(env: Env, market: Address, amount: i128);
    /// Withdraw up to `amount` from `market` and send it to `to`. Returns what was sent.
    fn withdraw(env: Env, market: Address, amount: i128, to: Address) -> i128;
    /// What the adapter holds in `market`, in the asset.
    fn balance(env: Env, market: Address) -> i128;
    /// Total supplied to `market` by everyone, in the asset.
    fn market_supply(env: Env, market: Address) -> i128;
}
