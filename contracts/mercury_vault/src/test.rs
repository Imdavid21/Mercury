#![cfg(test)]
extern crate std;

use super::*;
use mercury_ratings::{MarketKey as RKey, MercuryRatings, MercuryRatingsClient, RatingInput};
use soroban_sdk::{
    contract, contractimpl, testutils::Address as _, testutils::Ledger, token::StellarAssetClient,
    vec, Address, BytesN, Env, String,
};

// A minimal adapter: holds tokens per market and can simulate yield.
#[contract]
pub struct MockAdapter;

#[contracttype]
enum MockKey {
    Asset,
    Held(Address),
    Supply(Address),
}

#[contractimpl]
impl MockAdapter {
    pub fn __constructor(env: Env, asset: Address) {
        env.storage().instance().set(&MockKey::Asset, &asset);
    }
    pub fn supply(env: Env, market: Address, amount: i128) {
        let k = MockKey::Held(market);
        let h: i128 = env.storage().instance().get(&k).unwrap_or(0);
        env.storage().instance().set(&k, &(h + amount));
    }
    pub fn withdraw(env: Env, market: Address, amount: i128, to: Address) -> i128 {
        let k = MockKey::Held(market);
        let h: i128 = env.storage().instance().get(&k).unwrap_or(0);
        let out = if amount > h { h } else { amount };
        env.storage().instance().set(&k, &(h - out));
        let asset: Address = env.storage().instance().get(&MockKey::Asset).unwrap();
        token::Client::new(&env, &asset).transfer(&env.current_contract_address(), &to, &out);
        out
    }
    pub fn balance(env: Env, market: Address) -> i128 {
        env.storage().instance().get(&MockKey::Held(market)).unwrap_or(0)
    }
    pub fn market_supply(env: Env, market: Address) -> i128 {
        env.storage().instance().get(&MockKey::Supply(market)).unwrap_or(1_000_000_0000000)
    }
    /// Test helper: credit yield to a market position.
    pub fn accrue(env: Env, market: Address, amount: i128) {
        Self::supply(env, market, amount);
    }
    pub fn set_supply(env: Env, market: Address, amount: i128) {
        env.storage().instance().set(&MockKey::Supply(market), &amount);
    }
}

struct T<'a> {
    env: Env,
    vault: MercuryVaultClient<'a>,
    ratings: MercuryRatingsClient<'a>,
    usdc: Address,
    usdc_admin: StellarAssetClient<'a>,
    adapter: MockAdapterClient<'a>,
    m1: Address,
    m2: Address,
}

const UNIT: i128 = 1_0000000;
/// One share: three more decimals than the asset.
const SHARE: i128 = 1_000 * UNIT;

fn setup(floor: u32) -> T<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);
    let admin = Address::generate(&env);
    let keeper = Address::generate(&env);
    let rater = Address::generate(&env);
    let usdc = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let ratings_id = env.register(MercuryRatings, (admin.clone(), rater));
    let vault_id = env.register(
        MercuryVault,
        (
            admin.clone(),
            keeper,
            Config {
                asset: usdc.clone(),
                ratings: ratings_id.clone(),
                floor,
                max_market_bps: 6_000,
                max_share_bps: 1_000,
                buffer_bps: 500,
                max_rating_age: 86_400,
            },
            String::from_str(&env, "Mercury Core USDC"),
            String::from_str(&env, "mCORE"),
        ),
    );
    let adapter_id = env.register(MockAdapter, (usdc.clone(),));
    let vault = MercuryVaultClient::new(&env, &vault_id);
    let m1 = Address::generate(&env);
    let m2 = Address::generate(&env);
    vault.register_market(&m1, &adapter_id);
    vault.register_market(&m2, &adapter_id);
    T {
        env: env.clone(),
        vault,
        ratings: MercuryRatingsClient::new(&env, &ratings_id),
        usdc: usdc.clone(),
        usdc_admin: StellarAssetClient::new(&env, &usdc),
        adapter: MockAdapterClient::new(&env, &adapter_id),
        m1,
        m2,
    }
}

fn rate(t: &T, market: &Address, grade: u32) {
    t.ratings.publish(&RatingInput {
        market: RKey { pool: market.clone(), asset: t.usdc.clone() },
        grade,
        score: 50,
        version: 1,
        inputs_hash: BytesN::from_array(&t.env, &[1u8; 32]),
    });
}

fn user_with(t: &T, amount: i128) -> Address {
    let u = Address::generate(&t.env);
    t.usdc_admin.mint(&u, &amount);
    u
}

#[test]
fn deposit_and_withdraw_one_to_one() {
    let t = setup(4);
    let u = user_with(&t, 100 * UNIT);
    let shares = t.vault.deposit(&u, &(100 * UNIT));
    assert_eq!(shares, 100 * SHARE);
    assert_eq!(t.vault.balance(&u), 100 * SHARE);
    assert_eq!(t.vault.total_assets(), 100 * UNIT);
    let out = t.vault.withdraw(&u, &(40 * SHARE));
    assert_eq!(out, 40 * UNIT);
    assert_eq!(token::Client::new(&t.env, &t.usdc).balance(&u), 40 * UNIT);
}

#[test]
fn rebalance_into_eligible_markets() {
    let t = setup(4); // BBB floor
    rate(&t, &t.m1, 5); // A
    rate(&t, &t.m2, 4); // BBB
    let u = user_with(&t, 1_000 * UNIT);
    t.vault.deposit(&u, &(1_000 * UNIT));
    t.vault.rebalance(&vec![
        &t.env,
        Target { market: t.m1.clone(), amount: 550 * UNIT },
        Target { market: t.m2.clone(), amount: 400 * UNIT },
    ]);
    assert_eq!(t.adapter.balance(&t.m1), 550 * UNIT);
    assert_eq!(t.adapter.balance(&t.m2), 400 * UNIT);
    assert_eq!(t.vault.idle(), 50 * UNIT);
    assert_eq!(t.vault.total_assets(), 1_000 * UNIT);
}

#[test]
fn rebalance_refuses_market_below_floor() {
    let t = setup(5); // A floor
    rate(&t, &t.m1, 4); // BBB, below
    let u = user_with(&t, 100 * UNIT);
    t.vault.deposit(&u, &(100 * UNIT));
    let res = t.vault.try_rebalance(&vec![&t.env, Target { market: t.m1.clone(), amount: 50 * UNIT }]);
    assert_err(res, VaultError::BelowFloor);
}

#[test]
fn rebalance_refuses_unrated_market() {
    let t = setup(3);
    let u = user_with(&t, 100 * UNIT);
    t.vault.deposit(&u, &(100 * UNIT));
    let res = t.vault.try_rebalance(&vec![&t.env, Target { market: t.m1.clone(), amount: 50 * UNIT }]);
    assert_err(res, VaultError::BelowFloor);
}

#[test]
fn rebalance_enforces_market_cap_and_buffer() {
    let t = setup(3);
    rate(&t, &t.m1, 6);
    rate(&t, &t.m2, 6);
    let u = user_with(&t, 100 * UNIT);
    t.vault.deposit(&u, &(100 * UNIT));
    let over_cap = t.vault.try_rebalance(&vec![&t.env, Target { market: t.m1.clone(), amount: 61 * UNIT }]);
    assert_err(over_cap, VaultError::MarketCapExceeded);
    let no_buffer = t.vault.try_rebalance(&vec![
        &t.env,
        Target { market: t.m1.clone(), amount: 60 * UNIT },
        Target { market: t.m2.clone(), amount: 38 * UNIT },
    ]);
    assert_err(no_buffer, VaultError::BufferTooLow);
}

#[test]
fn rebalance_enforces_share_of_market() {
    let t = setup(3);
    rate(&t, &t.m1, 6);
    t.adapter.set_supply(&t.m1, &(100 * UNIT)); // small market
    let u = user_with(&t, 100 * UNIT);
    t.vault.deposit(&u, &(100 * UNIT));
    // 50 into a market of 100 + 50 is 33%, above the 10% cap.
    let res = t.vault.try_rebalance(&vec![&t.env, Target { market: t.m1.clone(), amount: 50 * UNIT }]);
    assert_err(res, VaultError::MarketShareExceeded);
}

#[test]
fn rebalance_rejects_duplicates_and_unknown_markets() {
    let t = setup(3);
    rate(&t, &t.m1, 6);
    let u = user_with(&t, 100 * UNIT);
    t.vault.deposit(&u, &(100 * UNIT));
    let dup = t.vault.try_rebalance(&vec![
        &t.env,
        Target { market: t.m1.clone(), amount: 10 * UNIT },
        Target { market: t.m1.clone(), amount: 10 * UNIT },
    ]);
    assert_err(dup, VaultError::DuplicateTarget);
    let stranger = Address::generate(&t.env);
    let unknown = t.vault.try_rebalance(&vec![&t.env, Target { market: stranger, amount: 10 * UNIT }]);
    assert_err(unknown, VaultError::UnknownMarket);
}

#[test]
fn anyone_can_exit_a_downgraded_market() {
    let t = setup(4);
    rate(&t, &t.m1, 5);
    let u = user_with(&t, 100 * UNIT);
    t.vault.deposit(&u, &(100 * UNIT));
    t.vault.rebalance(&vec![&t.env, Target { market: t.m1.clone(), amount: 60 * UNIT }]);
    assert_err(t.vault.try_exit_market(&t.m1), VaultError::StillEligible);
    rate(&t, &t.m1, 2); // downgraded to B
    let got = t.vault.exit_market(&t.m1);
    assert_eq!(got, 60 * UNIT);
    assert_eq!(t.vault.idle(), 100 * UNIT);
}

#[test]
fn stale_rating_allows_exit() {
    let t = setup(4);
    rate(&t, &t.m1, 6);
    let u = user_with(&t, 100 * UNIT);
    t.vault.deposit(&u, &(100 * UNIT));
    t.vault.rebalance(&vec![&t.env, Target { market: t.m1.clone(), amount: 60 * UNIT }]);
    t.env.ledger().set_timestamp(1_000_000 + 86_401);
    assert_eq!(t.vault.exit_market(&t.m1), 60 * UNIT);
}

#[test]
fn withdraw_pulls_from_lowest_grade_first() {
    let t = setup(3);
    rate(&t, &t.m1, 7); // AAA
    rate(&t, &t.m2, 3); // BB
    let u = user_with(&t, 100 * UNIT);
    t.vault.deposit(&u, &(100 * UNIT));
    t.vault.rebalance(&vec![
        &t.env,
        Target { market: t.m1.clone(), amount: 50 * UNIT },
        Target { market: t.m2.clone(), amount: 45 * UNIT },
    ]);
    let out = t.vault.withdraw(&u, &(30 * SHARE));
    assert_eq!(out, 30 * UNIT);
    // 5 idle used first, then 25 from the BB market. The AAA market is untouched.
    assert_eq!(t.adapter.balance(&t.m2), 20 * UNIT);
    assert_eq!(t.adapter.balance(&t.m1), 50 * UNIT);
}

#[test]
fn yield_raises_share_value() {
    let t = setup(3);
    rate(&t, &t.m1, 6);
    let a = user_with(&t, 100 * UNIT);
    t.vault.deposit(&a, &(100 * UNIT));
    t.vault.rebalance(&vec![&t.env, Target { market: t.m1.clone(), amount: 60 * UNIT }]);
    // Market pays 10 USDC of interest.
    t.usdc_admin.mint(&t.adapter.address, &(10 * UNIT));
    t.adapter.accrue(&t.m1, &(10 * UNIT));
    assert_eq!(t.vault.total_assets(), 110 * UNIT);
    let b = user_with(&t, 110 * UNIT);
    let b_shares = t.vault.deposit(&b, &(110 * UNIT));
    // 110 buys 100 shares at the new price. Conversions round down, so allow one stroop.
    assert!((b_shares - 100 * SHARE).abs() <= SHARE / UNIT);
    assert!((t.vault.preview_redeem(&(100 * SHARE)) - 110 * UNIT).abs() <= 1);
}

#[test]
fn paused_vault_refuses_deposits() {
    let t = setup(3);
    t.vault.set_paused(&true);
    let u = user_with(&t, 10 * UNIT);
    assert_err(t.vault.try_deposit(&u, &(10 * UNIT)), VaultError::Paused);
}

#[test]
fn shares_transfer_as_a_token() {
    let t = setup(3);
    let a = user_with(&t, 10 * UNIT);
    let b = Address::generate(&t.env);
    t.vault.deposit(&a, &(10 * UNIT));
    t.vault.transfer(&a, &b, &(4 * SHARE));
    assert_eq!(t.vault.balance(&b), 4 * SHARE);
    assert_eq!(t.vault.total_supply(), 10 * SHARE);
    assert_eq!(t.vault.decimals(), 10);
    assert_eq!(t.vault.symbol(), String::from_str(&t.env, "mCORE"));
}

#[test]
fn inflating_the_share_price_costs_far_more_than_it_takes() {
    let t = setup(4);
    // The attacker mints the smallest position, then sends the vault 1,000 USDC directly.
    let attacker = user_with(&t, 1_001 * UNIT);
    t.vault.deposit(&attacker, &1);
    let donation = 1_000 * UNIT;
    token::Client::new(&t.env, &t.usdc).transfer(&attacker, &t.vault.address, &donation);

    // The next depositor still gets shares worth what they put in, to within a tenth of a percent.
    let victim = user_with(&t, 1_900 * UNIT);
    let shares = t.vault.deposit(&victim, &(1_900 * UNIT));
    let victim_loss = 1_900 * UNIT - t.vault.preview_redeem(&shares);
    assert!(victim_loss <= 1_900 * UNIT / 1_000, "victim lost {}", victim_loss);

    // Half the donation went to shares nobody owns. The attacker is out hundreds of times what the victim lost.
    let attacker_loss = donation + 1 - t.vault.preview_redeem(&t.vault.balance(&attacker));
    assert!(attacker_loss > donation * 4 / 10, "attacker only lost {}", attacker_loss);
    assert!(attacker_loss > 100 * victim_loss);
}

#[test]
fn an_empty_vault_prices_a_share_at_one_unit() {
    let t = setup(4);
    assert_eq!(t.vault.preview_deposit(&UNIT), SHARE);
    assert_eq!(t.vault.preview_redeem(&SHARE), UNIT);
    let u = user_with(&t, 5 * UNIT);
    assert_eq!(t.vault.deposit(&u, &(5 * UNIT)), 5 * SHARE);
    assert_eq!(t.vault.preview_redeem(&SHARE), UNIT);
}

fn assert_err<T: core::fmt::Debug, C: core::fmt::Debug>(
    res: Result<Result<T, C>, Result<soroban_sdk::Error, soroban_sdk::InvokeError>>,
    expected: VaultError,
) {
    match res {
        Err(Ok(e)) => assert_eq!(e, soroban_sdk::Error::from_contract_error(expected as u32)),
        other => panic!("expected {:?}, got {:?}", expected, other),
    }
}
