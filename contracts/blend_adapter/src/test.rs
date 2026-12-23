#![cfg(test)]
extern crate std;

use super::*;
use blend_contract_sdk::{
    pool,
    testutils::{default_reserve_config, BlendFixture},
};
use mercury_ratings::{MarketKey, MercuryRatings, MercuryRatingsClient, RatingInput};
use mercury_vault::{Config, MercuryVault, MercuryVaultClient, Target};
use mock_feed::{Asset as FeedAsset, MockFeed, MockFeedClient};
use soroban_sdk::{
    testutils::{Address as _, BytesN as _, Ledger},
    token::StellarAssetClient,
    Address, BytesN, Env, String,
};

const UNIT: i128 = 1_0000000;

struct World<'a> {
    env: Env,
    usdc: Address,
    usdc_admin: StellarAssetClient<'a>,
    pool: Address,
    vault: MercuryVaultClient<'a>,
    adapter: BlendAdapterClient<'a>,
    ratings: MercuryRatingsClient<'a>,
}

fn world() -> World<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_700_000_000);
    env.cost_estimate().budget().reset_unlimited();

    let deployer = Address::generate(&env);
    let blnd = env.register_stellar_asset_contract_v2(deployer.clone()).address();
    let usdc = env.register_stellar_asset_contract_v2(deployer.clone()).address();
    let blend = BlendFixture::deploy(&env, &deployer, &blnd, &usdc);

    // Oracle for the pool: USDC at 1.0 with 7 decimals.
    let oracle_id = env.register(MockFeed, (deployer.clone(), 7u32));
    MockFeedClient::new(&env, &oracle_id).set_price(&FeedAsset::Stellar(usdc.clone()), &UNIT, &0);

    let pool_id = blend.pool_factory.deploy(
        &deployer,
        &String::from_str(&env, "Mercury test pool"),
        &BytesN::<32>::random(&env),
        &oracle_id,
        &0_1000000,
        &4,
        &1_0000000,
    );
    let pool_client = pool::Client::new(&env, &pool_id);
    pool_client.queue_set_reserve(&usdc, &default_reserve_config());
    pool_client.set_reserve(&usdc);
    blend.backstop.deposit(&deployer, &pool_id, &50_000_0000000);
    pool_client.set_status(&3);
    pool_client.update_status();

    let admin = Address::generate(&env);
    let keeper = Address::generate(&env);
    let rater = Address::generate(&env);
    let ratings_id = env.register(MercuryRatings, (admin.clone(), rater));
    let vault_id = env.register(
        MercuryVault,
        (
            admin.clone(),
            keeper,
            Config {
                asset: usdc.clone(),
                ratings: ratings_id.clone(),
                floor: 4,
                max_market_bps: 10_000,
                max_share_bps: 10_000,
                buffer_bps: 500,
                max_rating_age: 86_400,
            },
            String::from_str(&env, "Mercury Core USDC"),
            String::from_str(&env, "mCORE"),
        ),
    );
    let adapter_id = env.register(BlendAdapter, (vault_id.clone(), usdc.clone()));
    let vault = MercuryVaultClient::new(&env, &vault_id);
    vault.register_market(&pool_id, &adapter_id);

    World {
        env: env.clone(),
        usdc: usdc.clone(),
        usdc_admin: StellarAssetClient::new(&env, &usdc),
        pool: pool_id,
        vault,
        adapter: BlendAdapterClient::new(&env, &adapter_id),
        ratings: MercuryRatingsClient::new(&env, &ratings_id),
    }
}

fn rate(w: &World, grade: u32) {
    w.ratings.publish(&RatingInput {
        market: MarketKey { pool: w.pool.clone(), asset: w.usdc.clone() },
        grade,
        score: 70,
        version: 1,
        inputs_hash: BytesN::from_array(&w.env, &[9u8; 32]),
    });
}

fn close(a: i128, b: i128) -> bool {
    (a - b).abs() <= 2
}

#[test]
fn full_round_trip_through_a_blend_pool() {
    let w = world();
    rate(&w, 5); // A
    let user = Address::generate(&w.env);
    w.usdc_admin.mint(&user, &(1_000 * UNIT));

    w.vault.deposit(&user, &(1_000 * UNIT));
    w.vault.rebalance(&soroban_sdk::vec![
        &w.env,
        Target { market: w.pool.clone(), amount: 900 * UNIT }
    ]);
    assert!(close(w.adapter.balance(&w.pool), 900 * UNIT));
    assert!(close(w.adapter.market_supply(&w.pool), 900 * UNIT));
    assert!(close(w.vault.total_assets(), 1_000 * UNIT));
    assert_eq!(w.vault.idle(), 100 * UNIT);

    // Withdrawing more than is idle pulls from the pool.
    // Vault shares carry three more decimals than USDC.
    let out = w.vault.withdraw(&user, &(500 * UNIT * 1_000));
    assert!(close(out, 500 * UNIT));
    assert!(close(w.adapter.balance(&w.pool), 500 * UNIT));
    let user_usdc = soroban_sdk::token::Client::new(&w.env, &w.usdc).balance(&user);
    assert!(close(user_usdc, 500 * UNIT));
}

#[test]
fn downgrade_lets_anyone_pull_funds_out_of_the_pool() {
    let w = world();
    rate(&w, 5);
    let user = Address::generate(&w.env);
    w.usdc_admin.mint(&user, &(200 * UNIT));
    w.vault.deposit(&user, &(200 * UNIT));
    w.vault.rebalance(&soroban_sdk::vec![
        &w.env,
        Target { market: w.pool.clone(), amount: 150 * UNIT }
    ]);
    rate(&w, 2); // B, below the BBB floor
    let got = w.vault.exit_market(&w.pool);
    assert!(close(got, 150 * UNIT));
    assert_eq!(w.adapter.balance(&w.pool), 0);
    assert!(close(w.vault.idle(), 200 * UNIT));
}
