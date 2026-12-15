use soroban_sdk::{contracttype, Address, Env, Vec};

use crate::Config;

pub(crate) const TTL_THRESHOLD: u32 = 500_000;
pub(crate) const TTL_EXTEND: u32 = 3_000_000;

#[contracttype]
#[derive(Clone)]
pub(crate) struct AllowanceKey {
    pub from: Address,
    pub spender: Address,
}

#[contracttype]
#[derive(Clone)]
pub(crate) struct AllowanceValue {
    pub amount: i128,
    pub expiration_ledger: u32,
}

#[contracttype]
#[derive(Clone)]
pub(crate) enum DataKey {
    Admin,
    Keeper,
    Config,
    Paused,
    Markets,
    Adapter(Address),
    Name,
    Symbol,
    TotalShares,
    Balance(Address),
    Allowance(AllowanceKey),
}

pub(crate) fn admin(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Admin).unwrap()
}

pub(crate) fn keeper(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Keeper).unwrap()
}

pub(crate) fn config(env: &Env) -> Config {
    env.storage().instance().get(&DataKey::Config).unwrap()
}

pub(crate) fn markets(env: &Env) -> Vec<Address> {
    env.storage().instance().get(&DataKey::Markets).unwrap_or(Vec::new(env))
}

pub(crate) fn adapter(env: &Env, market: &Address) -> Address {
    env.storage().instance().get(&DataKey::Adapter(market.clone())).unwrap()
}

pub(crate) fn bump(env: &Env) {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}
