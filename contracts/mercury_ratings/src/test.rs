#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    vec, Address, BytesN, Env,
};

fn setup() -> (Env, MercuryRatingsClient<'static>, Address, Address) {
    let env = Env::default();
    env.ledger().set_timestamp(10_000);
    let admin = Address::generate(&env);
    let rater = Address::generate(&env);
    let id = env.register(MercuryRatings, (admin.clone(), rater.clone()));
    (env.clone(), MercuryRatingsClient::new(&env, &id), admin, rater)
}

fn input(env: &Env, pool: &Address, asset: &Address, grade: u32, score: u32) -> RatingInput {
    RatingInput {
        market: MarketKey { pool: pool.clone(), asset: asset.clone() },
        grade,
        score,
        version: 1,
        inputs_hash: BytesN::from_array(env, &[7u8; 32]),
    }
}

#[test]
fn publish_and_read() {
    let (env, ratings, _, _) = setup();
    env.mock_all_auths();
    let pool = Address::generate(&env);
    let usdc = Address::generate(&env);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_A, 74));
    let r = ratings.get(&MarketKey { pool: pool.clone(), asset: usdc.clone() }).unwrap();
    assert_eq!(r.grade, GRADE_A);
    assert_eq!(r.score, 74);
    assert_eq!(r.timestamp, 10_000);
    assert_eq!(ratings.markets().len(), 1);
}

#[test]
fn grade_expires_after_max_age() {
    let (env, ratings, _, _) = setup();
    env.mock_all_auths();
    let pool = Address::generate(&env);
    let usdc = Address::generate(&env);
    let key = MarketKey { pool: pool.clone(), asset: usdc.clone() };
    ratings.publish(&input(&env, &pool, &usdc, GRADE_BBB, 63));
    assert_eq!(ratings.grade_of(&key, &3_600), Some(GRADE_BBB));
    env.ledger().set_timestamp(10_000 + 3_601);
    assert_eq!(ratings.grade_of(&key, &3_600), None);
}

#[test]
fn unrated_market_has_no_grade() {
    let (env, ratings, _, _) = setup();
    let key = MarketKey { pool: Address::generate(&env), asset: Address::generate(&env) };
    assert_eq!(ratings.grade_of(&key, &3_600), None);
}

#[test]
fn batch_publish_tracks_markets_once() {
    let (env, ratings, _, _) = setup();
    env.mock_all_auths();
    let usdc = Address::generate(&env);
    let a = Address::generate(&env);
    let b = Address::generate(&env);
    ratings.publish_batch(&vec![
        &env,
        input(&env, &a, &usdc, GRADE_AA, 84),
        input(&env, &b, &usdc, GRADE_B, 41),
    ]);
    ratings.publish(&input(&env, &a, &usdc, GRADE_A, 78));
    assert_eq!(ratings.markets().len(), 2);
    assert_eq!(ratings.grade_of(&MarketKey { pool: a, asset: usdc }, &60), Some(GRADE_A));
}

#[test]
fn rejects_invalid_grade_and_score() {
    let (env, ratings, _, _) = setup();
    env.mock_all_auths();
    let pool = Address::generate(&env);
    let usdc = Address::generate(&env);
    assert_err(ratings.try_publish(&input(&env, &pool, &usdc, 8, 50)), RatingsError::InvalidGrade);
    assert_err(ratings.try_publish(&input(&env, &pool, &usdc, GRADE_A, 101)), RatingsError::InvalidScore);
}

#[test]
#[should_panic]
fn only_rater_can_publish() {
    let (env, ratings, _, _) = setup();
    let pool = Address::generate(&env);
    let usdc = Address::generate(&env);
    // No auths mocked: the rater has not signed.
    ratings.publish(&input(&env, &pool, &usdc, GRADE_A, 74));
}

// ---------- a raise waits, a cut does not ----------

const SIX_HOURS: u64 = 6 * 3_600;

fn market(env: &Env) -> (Address, Address, MarketKey) {
    let pool = Address::generate(env);
    let usdc = Address::generate(env);
    let key = MarketKey { pool: pool.clone(), asset: usdc.clone() };
    (pool, usdc, key)
}

#[test]
fn a_raise_waits_out_the_delay() {
    let (env, ratings, _, _) = setup();
    env.mock_all_auths();
    let (pool, usdc, key) = market(&env);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_BBB, 63));
    ratings.set_upgrade_delay(&SIX_HOURS);

    ratings.publish(&input(&env, &pool, &usdc, GRADE_A, 74));
    // The record shows the raise, readers still get the old grade.
    let r = ratings.get(&key).unwrap();
    assert_eq!((r.grade, r.prior_grade, r.effective_at), (GRADE_A, GRADE_BBB, 10_000 + SIX_HOURS));
    assert_eq!(ratings.grade_of(&key, &86_400), Some(GRADE_BBB));

    env.ledger().set_timestamp(10_000 + SIX_HOURS - 1);
    assert_eq!(ratings.grade_of(&key, &86_400), Some(GRADE_BBB));
    env.ledger().set_timestamp(10_000 + SIX_HOURS);
    assert_eq!(ratings.grade_of(&key, &86_400), Some(GRADE_A));
}

#[test]
fn a_cut_is_immediate_and_cancels_a_waiting_raise() {
    let (env, ratings, _, _) = setup();
    env.mock_all_auths();
    let (pool, usdc, key) = market(&env);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_BBB, 63));
    ratings.set_upgrade_delay(&SIX_HOURS);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_AA, 84));
    assert_eq!(ratings.grade_of(&key, &86_400), Some(GRADE_BBB));

    env.ledger().set_timestamp(10_000 + 3_600);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_B, 41));
    assert_eq!(ratings.grade_of(&key, &86_400), Some(GRADE_B));

    // Nothing of the old raise is left to mature.
    env.ledger().set_timestamp(10_000 + 2 * SIX_HOURS);
    assert_eq!(ratings.grade_of(&key, &86_400), Some(GRADE_B));
}

#[test]
fn publishing_the_same_raise_again_does_not_restart_the_clock() {
    let (env, ratings, _, _) = setup();
    env.mock_all_auths();
    let (pool, usdc, key) = market(&env);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_BBB, 63));
    ratings.set_upgrade_delay(&SIX_HOURS);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_A, 74));

    // The keeper republishes every half hour.
    for round in 1..=11u64 {
        env.ledger().set_timestamp(10_000 + round * 1_800);
        ratings.publish(&input(&env, &pool, &usdc, GRADE_A, 74));
        assert_eq!(ratings.grade_of(&key, &86_400), Some(GRADE_BBB));
    }
    env.ledger().set_timestamp(10_000 + SIX_HOURS);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_A, 74));
    assert_eq!(ratings.grade_of(&key, &86_400), Some(GRADE_A));
}

#[test]
fn a_further_raise_starts_its_own_clock() {
    let (env, ratings, _, _) = setup();
    env.mock_all_auths();
    let (pool, usdc, key) = market(&env);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_BBB, 63));
    ratings.set_upgrade_delay(&SIX_HOURS);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_A, 74));

    env.ledger().set_timestamp(10_000 + 3_600);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_AA, 84));
    // The first clock no longer applies: at its end the market is still BBB.
    env.ledger().set_timestamp(10_000 + SIX_HOURS);
    assert_eq!(ratings.grade_of(&key, &86_400), Some(GRADE_BBB));
    env.ledger().set_timestamp(10_000 + 3_600 + SIX_HOURS);
    assert_eq!(ratings.grade_of(&key, &86_400), Some(GRADE_AA));
}

#[test]
fn a_new_market_has_no_grade_until_the_delay_passes() {
    let (env, ratings, _, _) = setup();
    env.mock_all_auths();
    ratings.set_upgrade_delay(&SIX_HOURS);
    let (pool, usdc, key) = market(&env);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_AAA, 95));
    assert_eq!(ratings.grade_of(&key, &86_400), None);
    assert_eq!(ratings.get(&key).unwrap().prior_grade, NO_GRADE);
    env.ledger().set_timestamp(10_000 + SIX_HOURS);
    assert_eq!(ratings.grade_of(&key, &86_400), Some(GRADE_AAA));
}

#[test]
fn a_waiting_raise_still_goes_stale() {
    let (env, ratings, _, _) = setup();
    env.mock_all_auths();
    let (pool, usdc, key) = market(&env);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_BBB, 63));
    ratings.set_upgrade_delay(&SIX_HOURS);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_A, 74));
    // The rater stops publishing. The raise matures, but an old rating lends nothing.
    env.ledger().set_timestamp(10_000 + 86_401);
    assert_eq!(ratings.grade_of(&key, &86_400), None);
}

#[test]
fn records_when_the_rater_last_published() {
    let (env, ratings, _, _) = setup();
    env.mock_all_auths();
    assert_eq!(ratings.latest(), 0);
    let (pool, usdc, _) = market(&env);
    env.ledger().set_timestamp(12_345);
    ratings.publish(&input(&env, &pool, &usdc, GRADE_A, 74));
    assert_eq!(ratings.latest(), 12_345);
}

#[test]
#[should_panic]
fn only_admin_can_set_the_delay() {
    let (_env, ratings, _, _) = setup();
    ratings.set_upgrade_delay(&0);
}

fn assert_err<T: core::fmt::Debug, C: core::fmt::Debug>(
    res: Result<Result<T, C>, Result<soroban_sdk::Error, soroban_sdk::InvokeError>>,
    expected: RatingsError,
) {
    match res {
        Err(Ok(e)) => assert_eq!(e, soroban_sdk::Error::from_contract_error(expected as u32)),
        other => panic!("expected {:?}, got {:?}", expected, other),
    }
}
