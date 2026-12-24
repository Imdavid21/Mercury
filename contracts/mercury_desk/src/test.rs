#![cfg(test)]
extern crate std;

use super::*;
use mercury_ratings::{MarketKey as RKey, MercuryRatings, MercuryRatingsClient, RatingInput};
use mock_feed::{Asset as FeedAsset, MockFeed, MockFeedClient};
use price_guard::{Asset as GAsset, AssetConfig, Feed, PriceGuard, PriceGuardClient};
use soroban_sdk::{testutils::Address as _, testutils::Ledger, vec, BytesN, Env, String};
use test_usdc::{TestUsdc, TestUsdcClient};

const U: i128 = 10_000_000; // one unit at 7 decimals
const AAA: u32 = 7;
const A: u32 = 5;
const BB: u32 = 3;

struct S<'a> {
    env: Env,
    desk: MercuryDeskClient<'a>,
    usdc: TestUsdcClient<'a>,
    fund: TestUsdcClient<'a>,
    ratings: MercuryRatingsClient<'a>,
    feeds: std::vec::Vec<MockFeedClient<'a>>,
}

fn setup() -> S<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);
    let admin = Address::generate(&env);
    let usdc_id = env.register(TestUsdc, (admin.clone(), String::from_str(&env, "Test USDC"), String::from_str(&env, "USDC")));
    let fund_id = env.register(TestUsdc, (admin.clone(), String::from_str(&env, "Test Treasury Fund"), String::from_str(&env, "tUSTB")));
    let ratings_id = env.register(MercuryRatings, (admin.clone(), admin.clone()));
    let guard_id = env.register(PriceGuard, (admin.clone(),));
    let guard = PriceGuardClient::new(&env, &guard_id);

    let mut feeds = std::vec::Vec::new();
    let mut cfg_feeds = Vec::new(&env);
    for _ in 0..2 {
        let id = env.register(MockFeed, (admin.clone(), 14u32));
        let f = MockFeedClient::new(&env, &id);
        f.set_price(&FeedAsset::Stellar(fund_id.clone()), &(105 * PRICE_ONE / 100), &0);
        feeds.push(f);
        cfg_feeds.push_back(Feed { oracle: id, asset: GAsset::Stellar(fund_id.clone()) });
    }
    guard.set_config(&fund_id, &AssetConfig { feeds: cfg_feeds, max_age: 3_600, max_spread_bps: 100, min_feeds: 2 });

    let config = Config {
        usdc: usdc_id.clone(),
        ratings: ratings_id.clone(),
        guard: guard_id,
        ltv_bps: vec![&env, 0, 0, 0, 0, 6_000, 7_500, 8_500, 9_000],
        liq_buffer_bps: 500,
        liq_bonus_bps: 300,
        rate_bps: 500,
        max_rating_age: 86_400,
    };
    let desk_id = env.register(MercuryDesk, (admin.clone(), config));
    let desk = MercuryDeskClient::new(&env, &desk_id);
    desk.add_asset(&fund_id);
    S {
        usdc: TestUsdcClient::new(&env, &usdc_id),
        fund: TestUsdcClient::new(&env, &fund_id),
        ratings: MercuryRatingsClient::new(&env, &ratings_id),
        desk,
        feeds,
        env,
    }
}

fn grade(s: &S, g: u32) {
    s.ratings.publish(&RatingInput {
        market: RKey { pool: s.desk.address.clone(), asset: s.fund.address.clone() },
        grade: g,
        score: 50,
        version: 2,
        inputs_hash: BytesN::from_array(&s.env, &[0; 32]),
    });
}

fn price(s: &S, p: i128) {
    for f in &s.feeds {
        f.set_price(&FeedAsset::Stellar(s.fund.address.clone()), &p, &0);
    }
}

/// A lender funds the desk with 100,000 USDC; a borrower posts 1,000 fund units worth $1,050.
fn funded() -> (S<'static>, Address, Address) {
    let s = setup();
    let lender = Address::generate(&s.env);
    let borrower = Address::generate(&s.env);
    s.usdc.mint(&lender, &(100_000 * U));
    s.desk.lend(&lender, &(100_000 * U));
    s.fund.mint(&borrower, &(1_000 * U));
    s.desk.post(&borrower, &s.fund.address, &(1_000 * U));
    (s, lender, borrower)
}

fn assert_err<T: core::fmt::Debug, C: core::fmt::Debug>(
    res: Result<Result<T, C>, Result<soroban_sdk::Error, soroban_sdk::InvokeError>>,
    expected: DeskError,
) {
    match res {
        Err(Ok(e)) => assert_eq!(e, soroban_sdk::Error::from_contract_error(expected as u32)),
        other => panic!("expected {:?}, got {:?}", expected, other),
    }
}

#[test]
fn grade_sets_the_borrowing_limit() {
    let (s, _, b) = funded();
    grade(&s, AAA);
    assert_eq!(s.desk.position(&b).limit, 945 * U); // $1,050 at 90%
    grade(&s, A);
    assert_eq!(s.desk.position(&b).limit, 7875 * U / 10); // 75%
    grade(&s, BB);
    assert_eq!(s.desk.position(&b).limit, 0);
}

#[test]
fn ungraded_or_stale_collateral_lends_nothing() {
    let (s, _, b) = funded();
    assert_eq!(s.desk.ltv_of(&s.fund.address), 0);
    assert_err(s.desk.try_borrow(&b, &U), DeskError::OverLimit);
    grade(&s, AAA);
    s.desk.borrow(&b, &(100 * U));
    s.env.ledger().set_timestamp(1_000_000 + 86_401);
    assert_eq!(s.desk.ltv_of(&s.fund.address), 0);
}

#[test]
fn borrow_up_to_the_limit_and_no_further() {
    let (s, _, b) = funded();
    grade(&s, AAA);
    s.desk.borrow(&b, &(945 * U));
    assert_eq!(s.usdc.balance(&b), 945 * U);
    assert_err(s.desk.try_borrow(&b, &1), DeskError::OverLimit);
    assert_err(s.desk.try_unpost(&b, &s.fund.address, &U), DeskError::OverLimit);
}

#[test]
fn divergent_prices_lend_nothing() {
    let (s, _, b) = funded();
    grade(&s, AAA);
    s.feeds[0].set_price(&FeedAsset::Stellar(s.fund.address.clone()), &(110 * PRICE_ONE / 100), &0);
    assert_eq!(s.desk.position(&b).limit, 0);
}

#[test]
fn downgrade_makes_a_loan_liquidatable() {
    let (s, _, b) = funded();
    grade(&s, AAA);
    s.desk.borrow(&b, &(900 * U));
    let liq = Address::generate(&s.env);
    s.usdc.mint(&liq, &(1_000 * U));
    assert_err(s.desk.try_liquidate(&liq, &b, &s.fund.address, &(100 * U)), DeskError::Healthy);

    grade(&s, A); // limit $787.50, line $840
    let seized = s.desk.liquidate(&liq, &b, &s.fund.address, &(100 * U));
    // $100 plus a 3% bonus at $1.05 a unit.
    assert_eq!(seized, 100 * U * 10_300 / 10_000 * 100 / 105);
    assert_eq!(s.fund.balance(&liq), seized);
    assert!(s.desk.debt_of(&b) < 900 * U);
}

#[test]
fn liquidation_repays_at_most_half() {
    let (s, _, b) = funded();
    grade(&s, AAA);
    s.desk.borrow(&b, &(900 * U));
    price(&s, PRICE_ONE / 2);
    let liq = Address::generate(&s.env);
    s.usdc.mint(&liq, &(1_000 * U));
    s.desk.liquidate(&liq, &b, &s.fund.address, &(900 * U));
    assert!(s.desk.debt_of(&b) >= 450 * U);
}

#[test]
fn interest_accrues_to_lenders() {
    let (s, lender, b) = funded();
    grade(&s, AAA);
    s.desk.borrow(&b, &(500 * U));
    s.env.ledger().set_timestamp(1_000_000 + 31_536_000 / 2);
    grade(&s, AAA);
    // 5% a year for half a year on 500 USDC is 12.5 USDC.
    let debt = s.desk.debt_of(&b);
    assert!(debt >= 5125 * U / 10 && debt <= 5125 * U / 10 + 1);
    s.usdc.mint(&b, &(20 * U));
    s.desk.repay(&b, &b, &debt);
    assert_eq!(s.desk.debt_of(&b), 0);
    let shares = s.desk.shares_of(&lender);
    assert!(s.desk.redeem(&lender, &shares) >= 100_012 * U);
}

/// A borrower signs for the exact USDC transfer. If that amount were the debt, one more second of interest would
/// change it and the network would refuse the signature, so the transfer must be the amount they named.
#[test]
fn paying_in_full_survives_interest_on_the_way() {
    let (s, _, b) = funded();
    grade(&s, AAA);
    s.desk.borrow(&b, &(500 * U));
    s.usdc.mint(&b, &(20 * U));
    let offer = 501 * U;
    let mut signed = std::vec::Vec::new();
    for later in [10u64, 86_000] {
        s.env.ledger().set_timestamp(1_000_000 + later);
        let before = s.usdc.balance(&b);
        let owed = s.desk.debt_of(&b);
        assert_eq!(s.desk.repay(&b, &b, &offer), owed);
        signed.push(std::format!("{:?}", s.env.auths()));
        assert_eq!(s.desk.debt_of(&b), 0);
        assert_eq!(s.usdc.balance(&b), before - owed);
        if signed.len() == 1 {
            s.desk.borrow(&b, &(500 * U));
        }
    }
    // Different debts, the same thing signed.
    assert_eq!(signed[0], signed[1]);
}

#[test]
fn lenders_cannot_pull_lent_out_cash() {
    let (s, lender, b) = funded();
    grade(&s, AAA);
    s.desk.borrow(&b, &(900 * U));
    let shares = s.desk.shares_of(&lender);
    assert_err(s.desk.try_redeem(&lender, &shares), DeskError::InsufficientLiquidity);
}

#[test]
fn inflating_lender_shares_costs_far_more_than_it_takes() {
    let s = setup();
    let attacker = Address::generate(&s.env);
    s.usdc.mint(&attacker, &(1_001 * U));
    s.desk.lend(&attacker, &1);
    let donation = 1_000 * U;
    soroban_sdk::token::Client::new(&s.env, &s.usdc.address).transfer(&attacker, &s.desk.address, &donation);

    let victim = Address::generate(&s.env);
    s.usdc.mint(&victim, &(1_900 * U));
    let shares = s.desk.lend(&victim, &(1_900 * U));
    let victim_loss = 1_900 * U - s.desk.preview_redeem(&shares);
    assert!(victim_loss <= 1_900 * U / 1_000, "victim lost {}", victim_loss);
    let attacker_loss = donation + 1 - s.desk.preview_redeem(&s.desk.shares_of(&attacker));
    assert!(attacker_loss > 100 * victim_loss);
}

#[test]
fn rejects_unknown_collateral() {
    let s = setup();
    let who = Address::generate(&s.env);
    let other = Address::generate(&s.env);
    assert_err(s.desk.try_post(&who, &other, &U), DeskError::UnknownAsset);
}
