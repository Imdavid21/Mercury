//! Share accounting for the SEP-41 interface.

use soroban_sdk::{panic_with_error, Address, Env};

use crate::storage::{AllowanceKey, AllowanceValue, DataKey, TTL_EXTEND, TTL_THRESHOLD};
use crate::VaultError;

pub(crate) fn total(env: &Env) -> i128 {
    env.storage().instance().get(&DataKey::TotalShares).unwrap_or(0)
}

pub(crate) fn balance(env: &Env, id: &Address) -> i128 {
    let key = DataKey::Balance(id.clone());
    match env.storage().persistent().get::<_, i128>(&key) {
        Some(b) => {
            env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
            b
        }
        None => 0,
    }
}

fn set_balance(env: &Env, id: &Address, amount: i128) {
    let key = DataKey::Balance(id.clone());
    env.storage().persistent().set(&key, &amount);
    env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
}

pub(crate) fn mint(env: &Env, to: &Address, amount: i128) {
    set_balance(env, to, balance(env, to) + amount);
    env.storage().instance().set(&DataKey::TotalShares, &(total(env) + amount));
}

pub(crate) fn burn(env: &Env, from: &Address, amount: i128) {
    if amount < 0 {
        panic_with_error!(env, VaultError::InvalidAmount);
    }
    let b = balance(env, from);
    if b < amount {
        panic_with_error!(env, VaultError::InsufficientShares);
    }
    set_balance(env, from, b - amount);
    env.storage().instance().set(&DataKey::TotalShares, &(total(env) - amount));
}

pub(crate) fn transfer(env: &Env, from: &Address, to: &Address, amount: i128) {
    if amount < 0 {
        panic_with_error!(env, VaultError::InvalidAmount);
    }
    let b = balance(env, from);
    if b < amount {
        panic_with_error!(env, VaultError::InsufficientShares);
    }
    set_balance(env, from, b - amount);
    set_balance(env, to, balance(env, to) + amount);
}

pub(crate) fn allowance(env: &Env, from: &Address, spender: &Address) -> i128 {
    let key = DataKey::Allowance(AllowanceKey { from: from.clone(), spender: spender.clone() });
    match env.storage().temporary().get::<_, AllowanceValue>(&key) {
        Some(a) if a.expiration_ledger >= env.ledger().sequence() => a.amount,
        _ => 0,
    }
}

pub(crate) fn approve(env: &Env, from: &Address, spender: &Address, amount: i128, expiration_ledger: u32) {
    if amount < 0 {
        panic_with_error!(env, VaultError::InvalidAmount);
    }
    if amount > 0 && expiration_ledger < env.ledger().sequence() {
        panic_with_error!(env, VaultError::InvalidAmount);
    }
    let key = DataKey::Allowance(AllowanceKey { from: from.clone(), spender: spender.clone() });
    env.storage()
        .temporary()
        .set(&key, &AllowanceValue { amount, expiration_ledger });
    if amount > 0 {
        let live_for = expiration_ledger.saturating_sub(env.ledger().sequence());
        env.storage().temporary().extend_ttl(&key, live_for, live_for);
    }
}

pub(crate) fn spend_allowance(env: &Env, from: &Address, spender: &Address, amount: i128) {
    let current = allowance(env, from, spender);
    if current < amount {
        panic_with_error!(env, VaultError::InsufficientAllowance);
    }
    let key = DataKey::Allowance(AllowanceKey { from: from.clone(), spender: spender.clone() });
    let exp = env
        .storage()
        .temporary()
        .get::<_, AllowanceValue>(&key)
        .map(|a| a.expiration_ledger)
        .unwrap_or(0);
    env.storage()
        .temporary()
        .set(&key, &AllowanceValue { amount: current - amount, expiration_ledger: exp });
}
