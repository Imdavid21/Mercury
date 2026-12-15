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

fn assert_err<T: core::fmt::Debug, C: core::fmt::Debug>(
    res: Result<Result<T, C>, Result<soroban_sdk::Error, soroban_sdk::InvokeError>>,
    expected: RatingsError,
) {
    match res {
        Err(Ok(e)) => assert_eq!(e, soroban_sdk::Error::from_contract_error(expected as u32)),
        other => panic!("expected {:?}, got {:?}", expected, other),
    }
}
