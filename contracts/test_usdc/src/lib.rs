#![no_std]
//! Test USDC for Stellar testnet: a SEP-41 token with a public faucet.
//!
//! Anyone can claim 1,000 tokens per address every hour, so judges and users
//! can try Mercury vaults without asking anyone for funds. Testnet only.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, token, Address, Env,
    MuxedAddress, String,
};

pub const FAUCET_AMOUNT: i128 = 1_000_0000000;
pub const FAUCET_COOLDOWN: u64 = 3_600;
const TTL_THRESHOLD: u32 = 500_000;
const TTL_EXTEND: u32 = 3_000_000;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum TokenError {
    InsufficientBalance = 1,
    InsufficientAllowance = 2,
    NegativeAmount = 3,
    FaucetCooldown = 4,
    ExpiredAllowance = 5,
}

#[contracttype]
#[derive(Clone)]
struct AllowanceKey {
    from: Address,
    spender: Address,
}

#[contracttype]
#[derive(Clone)]
struct Allowance {
    amount: i128,
    expiration_ledger: u32,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Admin,
    Supply,
    Balance(Address),
    Allowance(AllowanceKey),
    LastClaim(Address),
    Name,
    Symbol,
}

#[contract]
pub struct TestUsdc;

#[contractimpl]
impl TestUsdc {
    /// `name` and `symbol` let the same faucet token stand in for USDC or a tokenized fund on testnet.
    pub fn __constructor(env: Env, admin: Address, name: String, symbol: String) {
        env.storage().instance().set(&DataKey::Name, &name);
        env.storage().instance().set(&DataKey::Symbol, &symbol);
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Supply, &0i128);
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Admin).unwrap()
    }

    pub fn set_admin(env: Env, new_admin: Address) {
        Self::admin(env.clone()).require_auth();
        env.storage().instance().set(&DataKey::Admin, &new_admin);
    }

    pub fn mint(env: Env, to: Address, amount: i128) {
        Self::admin(env.clone()).require_auth();
        if amount < 0 {
            panic_with_error!(&env, TokenError::NegativeAmount);
        }
        credit(&env, &to, amount);
    }

    /// Claim 1,000 test USDC. One claim per address per hour.
    pub fn faucet(env: Env, to: Address) -> i128 {
        to.require_auth();
        let now = env.ledger().timestamp();
        let key = DataKey::LastClaim(to.clone());
        if let Some(last) = env.storage().temporary().get::<_, u64>(&key) {
            if now < last + FAUCET_COOLDOWN {
                panic_with_error!(&env, TokenError::FaucetCooldown);
            }
        }
        env.storage().temporary().set(&key, &now);
        env.storage().temporary().extend_ttl(&key, 1_000, 1_000);
        credit(&env, &to, FAUCET_AMOUNT);
        FAUCET_AMOUNT
    }

    /// Seconds until `who` can claim again. Zero when a claim is available.
    pub fn faucet_wait(env: Env, who: Address) -> u64 {
        let now = env.ledger().timestamp();
        match env.storage().temporary().get::<_, u64>(&DataKey::LastClaim(who)) {
            Some(last) if now < last + FAUCET_COOLDOWN => last + FAUCET_COOLDOWN - now,
            _ => 0,
        }
    }

    pub fn total_supply(env: Env) -> i128 {
        env.storage().instance().get(&DataKey::Supply).unwrap_or(0)
    }
}

#[contractimpl]
impl token::TokenInterface for TestUsdc {
    fn allowance(env: Env, from: Address, spender: Address) -> i128 {
        read_allowance(&env, &from, &spender)
    }

    fn approve(env: Env, from: Address, spender: Address, amount: i128, expiration_ledger: u32) {
        from.require_auth();
        if amount < 0 {
            panic_with_error!(&env, TokenError::NegativeAmount);
        }
        if amount > 0 && expiration_ledger < env.ledger().sequence() {
            panic_with_error!(&env, TokenError::ExpiredAllowance);
        }
        let key = DataKey::Allowance(AllowanceKey { from, spender });
        env.storage().temporary().set(&key, &Allowance { amount, expiration_ledger });
        if amount > 0 {
            let live = expiration_ledger.saturating_sub(env.ledger().sequence());
            env.storage().temporary().extend_ttl(&key, live, live);
        }
    }

    fn balance(env: Env, id: Address) -> i128 {
        balance(&env, &id)
    }

    fn transfer(env: Env, from: Address, to: MuxedAddress, amount: i128) {
        from.require_auth();
        move_funds(&env, &from, &to.address(), amount);
    }

    fn transfer_from(env: Env, spender: Address, from: Address, to: Address, amount: i128) {
        spender.require_auth();
        spend_allowance(&env, &from, &spender, amount);
        move_funds(&env, &from, &to, amount);
    }

    fn burn(env: Env, from: Address, amount: i128) {
        from.require_auth();
        debit(&env, &from, amount);
    }

    fn burn_from(env: Env, spender: Address, from: Address, amount: i128) {
        spender.require_auth();
        spend_allowance(&env, &from, &spender, amount);
        debit(&env, &from, amount);
    }

    fn decimals(_env: Env) -> u32 {
        7
    }

    fn name(env: Env) -> String {
        env.storage().instance().get(&DataKey::Name).unwrap()
    }

    fn symbol(env: Env) -> String {
        env.storage().instance().get(&DataKey::Symbol).unwrap()
    }
}

fn balance(env: &Env, id: &Address) -> i128 {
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

fn credit(env: &Env, to: &Address, amount: i128) {
    set_balance(env, to, balance(env, to) + amount);
    let supply: i128 = env.storage().instance().get(&DataKey::Supply).unwrap_or(0);
    env.storage().instance().set(&DataKey::Supply, &(supply + amount));
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

fn debit(env: &Env, from: &Address, amount: i128) {
    if amount < 0 {
        panic_with_error!(env, TokenError::NegativeAmount);
    }
    let b = balance(env, from);
    if b < amount {
        panic_with_error!(env, TokenError::InsufficientBalance);
    }
    set_balance(env, from, b - amount);
    let supply: i128 = env.storage().instance().get(&DataKey::Supply).unwrap_or(0);
    env.storage().instance().set(&DataKey::Supply, &(supply - amount));
}

fn move_funds(env: &Env, from: &Address, to: &Address, amount: i128) {
    if amount < 0 {
        panic_with_error!(env, TokenError::NegativeAmount);
    }
    let b = balance(env, from);
    if b < amount {
        panic_with_error!(env, TokenError::InsufficientBalance);
    }
    set_balance(env, from, b - amount);
    set_balance(env, to, balance(env, to) + amount);
}

fn read_allowance(env: &Env, from: &Address, spender: &Address) -> i128 {
    let key = DataKey::Allowance(AllowanceKey { from: from.clone(), spender: spender.clone() });
    match env.storage().temporary().get::<_, Allowance>(&key) {
        Some(a) if a.expiration_ledger >= env.ledger().sequence() => a.amount,
        _ => 0,
    }
}

fn spend_allowance(env: &Env, from: &Address, spender: &Address, amount: i128) {
    let current = read_allowance(env, from, spender);
    if current < amount {
        panic_with_error!(env, TokenError::InsufficientAllowance);
    }
    let key = DataKey::Allowance(AllowanceKey { from: from.clone(), spender: spender.clone() });
    let exp = env
        .storage()
        .temporary()
        .get::<_, Allowance>(&key)
        .map(|a| a.expiration_ledger)
        .unwrap_or(0);
    env.storage()
        .temporary()
        .set(&key, &Allowance { amount: current - amount, expiration_ledger: exp });
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use soroban_sdk::testutils::{Address as _, Ledger};

    #[test]
    fn faucet_pays_once_per_hour() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(10_000);
        let admin = Address::generate(&env);
        let id = env.register(TestUsdc, (admin, String::from_str(&env, "Mercury Test USDC"), String::from_str(&env, "USDC")));
        let t = TestUsdcClient::new(&env, &id);
        let user = Address::generate(&env);
        assert_eq!(t.faucet(&user), FAUCET_AMOUNT);
        assert_eq!(t.balance(&user), FAUCET_AMOUNT);
        assert!(t.try_faucet(&user).is_err());
        assert_eq!(t.faucet_wait(&user), FAUCET_COOLDOWN);
        env.ledger().set_timestamp(10_000 + FAUCET_COOLDOWN);
        t.faucet(&user);
        assert_eq!(t.balance(&user), 2 * FAUCET_AMOUNT);
        assert_eq!(t.total_supply(), 2 * FAUCET_AMOUNT);
    }

    #[test]
    fn transfers_and_allowances() {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let id = env.register(TestUsdc, (admin.clone(), String::from_str(&env, "Mercury Test USDC"), String::from_str(&env, "USDC")));
        let t = TestUsdcClient::new(&env, &id);
        let a = Address::generate(&env);
        let b = Address::generate(&env);
        t.mint(&a, &100);
        t.transfer(&a, &b, &40);
        assert_eq!(t.balance(&b), 40);
        t.approve(&a, &b, &30, &1_000);
        t.transfer_from(&b, &a, &b, &30);
        assert_eq!(t.balance(&a), 30);
        assert!(t.try_transfer_from(&b, &a, &b, &1).is_err());
    }
}
