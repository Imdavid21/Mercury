#![cfg(test)]
extern crate std;

use super::*;
use mock_feed::{Asset as FeedAsset, MockFeed, MockFeedClient};
use soroban_sdk::{testutils::Address as _, testutils::Ledger, vec, Address, Env};

struct Setup<'a> {
    env: Env,
    guard: PriceGuardClient<'a>,
    token: Address,
    feeds: std::vec::Vec<MockFeedClient<'a>>,
}

fn setup(decimals: [u32; 3]) -> Setup<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);
    let admin = Address::generate(&env);
    let token = Address::generate(&env);
    let guard_id = env.register(PriceGuard, (admin.clone(),));
    let guard = PriceGuardClient::new(&env, &guard_id);

    let mut feeds = std::vec::Vec::new();
    let mut cfg_feeds = Vec::new(&env);
    for d in decimals {
        let id = env.register(MockFeed, (admin.clone(), d));
        feeds.push(MockFeedClient::new(&env, &id));
        cfg_feeds.push_back(Feed { oracle: id, asset: Asset::Stellar(token.clone()) });
    }
    guard.set_config(
        &token,
        &AssetConfig { feeds: cfg_feeds, max_age: 600, max_spread_bps: 200, min_feeds: 2 },
    );
    Setup { env, guard, token, feeds }
}

fn set(s: &Setup, i: usize, price: i128, ts: u64) {
    s.feeds[i].set_price(&FeedAsset::Stellar(s.token.clone()), &price, &ts);
}

#[test]
fn median_of_three_fresh_feeds() {
    let s = setup([14, 14, 14]);
    set(&s, 0, 100_000_000_000_000, 0);
    set(&s, 1, 100_500_000_000_000, 0);
    set(&s, 2, 99_800_000_000_000, 0);
    let p = s.guard.price(&s.token);
    assert_eq!(p.price, 100_000_000_000_000);
    assert_eq!(p.feeds_used, 3);
    assert_eq!(p.decimals, 14);
    assert_eq!(p.spread_bps, 70);
}

#[test]
fn normalises_feeds_with_different_decimals() {
    let s = setup([7, 14, 18]);
    set(&s, 0, 1_0000000, 0); // 1.0 at 7 decimals
    set(&s, 1, 100_000_000_000_000, 0); // 1.0 at 14 decimals
    set(&s, 2, 1_000_000_000_000_000_000, 0); // 1.0 at 18 decimals
    let p = s.guard.price(&s.token);
    assert_eq!(p.price, 100_000_000_000_000);
    assert_eq!(p.spread_bps, 0);
}

#[test]
fn skips_stale_feed_and_uses_the_rest() {
    let s = setup([14, 14, 14]);
    set(&s, 0, 100_000_000_000_000, 0);
    set(&s, 1, 101_000_000_000_000, 0);
    set(&s, 2, 500_000_000_000_000, 1_000_000 - 10_000); // stale and wrong
    let p = s.guard.price(&s.token);
    assert_eq!(p.feeds_used, 2);
    assert_eq!(p.price, 100_500_000_000_000);
    let readings = s.guard.feeds(&s.token);
    assert_eq!(readings.get(2).unwrap().status, FEED_STALE);
}

#[test]
fn refuses_divergent_feeds() {
    let s = setup([14, 14, 14]);
    set(&s, 0, 100_000_000_000_000, 0);
    set(&s, 1, 100_000_000_000_000, 0);
    set(&s, 2, 110_000_000_000_000, 0);
    let res = s.guard.try_price(&s.token);
    assert_err(res, GuardError::Divergent);
}

#[test]
fn refuses_when_too_few_feeds_are_fresh() {
    let s = setup([14, 14, 14]);
    set(&s, 0, 100_000_000_000_000, 0);
    let res = s.guard.try_price(&s.token);
    assert_err(res, GuardError::InsufficientFeeds);
    let readings = s.guard.feeds(&s.token);
    assert_eq!(readings.get(1).unwrap().status, FEED_MISSING);
}

#[test]
fn unknown_token_has_no_config() {
    let s = setup([14, 14, 14]);
    let other = Address::generate(&s.env);
    assert_err(s.guard.try_price(&other), GuardError::NoConfig);
}

#[test]
fn rejects_bad_config() {
    let s = setup([14, 14, 14]);
    let res = s.guard.try_set_config(
        &s.token,
        &AssetConfig { feeds: vec![&s.env], max_age: 600, max_spread_bps: 200, min_feeds: 1 },
    );
    assert_err(res, GuardError::BadConfig);
}

fn assert_err<T: core::fmt::Debug, C: core::fmt::Debug>(
    res: Result<Result<T, C>, Result<soroban_sdk::Error, soroban_sdk::InvokeError>>,
    expected: GuardError,
) {
    match res {
        Err(Ok(e)) => assert_eq!(e, soroban_sdk::Error::from_contract_error(expected as u32)),
        other => panic!("expected {:?}, got {:?}", expected, other),
    }
}
