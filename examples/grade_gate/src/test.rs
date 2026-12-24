#![cfg(test)]
extern crate std;

use super::*;
use mercury_ratings::{MarketKey as RKey, MercuryRatings, MercuryRatingsClient, RatingInput};
use soroban_sdk::{testutils::Address as _, testutils::Ledger, BytesN, Env};

const BB: u32 = 3;
const BBB: u32 = 4;
const A: u32 = 5;
const DAY: u64 = 86_400;

struct S<'a> {
    env: Env,
    gate: GradeGateClient<'a>,
    ratings: MercuryRatingsClient<'a>,
    pool: Address,
    asset: Address,
}

fn setup() -> S<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);
    let admin = Address::generate(&env);
    let ratings_id = env.register(MercuryRatings, (admin.clone(), admin.clone()));
    let gate_id = env.register(GradeGate, (Config { ratings: ratings_id.clone(), floor: BBB, max_age: DAY },));
    S {
        gate: GradeGateClient::new(&env, &gate_id),
        ratings: MercuryRatingsClient::new(&env, &ratings_id),
        pool: Address::generate(&env),
        asset: Address::generate(&env),
        env,
    }
}

fn publish(s: &S, grade: u32) {
    s.ratings.publish(&RatingInput {
        market: RKey { pool: s.pool.clone(), asset: s.asset.clone() },
        grade,
        score: 10 * grade + 25,
        version: 4,
        inputs_hash: BytesN::from_array(&s.env, &[7u8; 32]),
    });
}

#[test]
fn lets_a_market_through_at_or_above_the_floor() {
    let s = setup();
    publish(&s, A);
    assert_eq!(s.gate.require(&s.pool, &s.asset), A);
    assert!(s.gate.allows(&s.pool, &s.asset));
}

#[test]
fn refuses_a_market_under_the_floor() {
    let s = setup();
    publish(&s, BB);
    assert!(!s.gate.allows(&s.pool, &s.asset));
    assert_eq!(s.gate.try_require(&s.pool, &s.asset), Err(Ok(GateError::BelowFloor)));
}

#[test]
fn refuses_a_market_nobody_has_rated() {
    let s = setup();
    assert!(!s.gate.allows(&s.pool, &s.asset));
    assert_eq!(s.gate.try_require(&s.pool, &s.asset), Err(Ok(GateError::Unrated)));
}

#[test]
fn refuses_a_rating_that_has_gone_stale() {
    let s = setup();
    publish(&s, A);
    s.env.ledger().set_timestamp(1_000_000 + DAY + 1);
    assert_eq!(s.gate.try_require(&s.pool, &s.asset), Err(Ok(GateError::Unrated)));
}

#[test]
fn a_downgrade_closes_the_gate_in_the_same_ledger() {
    let s = setup();
    publish(&s, A);
    assert!(s.gate.allows(&s.pool, &s.asset));
    publish(&s, BB);
    assert!(!s.gate.allows(&s.pool, &s.asset));
}

#[test]
fn a_raise_opens_the_gate_only_after_the_delay() {
    let s = setup();
    s.ratings.set_upgrade_delay(&3_600);
    publish(&s, BB);
    // The first grade waits out the delay too.
    s.env.ledger().set_timestamp(1_000_000 + 3_600);
    assert_eq!(s.gate.try_require(&s.pool, &s.asset), Err(Ok(GateError::BelowFloor)));
    publish(&s, A);
    // Raised to A a moment ago: BB is still the grade in force.
    assert!(!s.gate.allows(&s.pool, &s.asset));
    s.env.ledger().set_timestamp(1_000_000 + 2 * 3_600);
    assert_eq!(s.gate.require(&s.pool, &s.asset), A);
}
