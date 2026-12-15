#![no_std]
//! Mercury Ratings: the onchain registry of market grades.
//!
//! A market is a lending pool plus the asset supplied to it. Only the rater
//! can publish. Anyone, including other contracts, can read.
//!
//! Grades: 0 = D, 1 = CCC, 2 = B, 3 = BB, 4 = BBB, 5 = A, 6 = AA, 7 = AAA.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, symbol_short, Address,
    BytesN, Env, Vec,
};

pub const GRADE_D: u32 = 0;
pub const GRADE_CCC: u32 = 1;
pub const GRADE_B: u32 = 2;
pub const GRADE_BB: u32 = 3;
pub const GRADE_BBB: u32 = 4;
pub const GRADE_A: u32 = 5;
pub const GRADE_AA: u32 = 6;
pub const GRADE_AAA: u32 = 7;

const TTL_THRESHOLD: u32 = 500_000;
const TTL_EXTEND: u32 = 3_000_000;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MarketKey {
    pub pool: Address,
    pub asset: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Rating {
    pub grade: u32,
    /// 0 to 100.
    pub score: u32,
    /// Methodology version, e.g. 1 for v0.1.
    pub version: u32,
    /// SHA-256 of the canonical JSON inputs, so anyone can recompute the score.
    pub inputs_hash: BytesN<32>,
    pub timestamp: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RatingInput {
    pub market: MarketKey,
    pub grade: u32,
    pub score: u32,
    pub version: u32,
    pub inputs_hash: BytesN<32>,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RatingsError {
    InvalidGrade = 1,
    InvalidScore = 2,
    EmptyBatch = 3,
}

#[contracttype]
enum DataKey {
    Admin,
    Rater,
    Rating(MarketKey),
    Markets,
}

#[contract]
pub struct MercuryRatings;

#[contractimpl]
impl MercuryRatings {
    pub fn __constructor(env: Env, admin: Address, rater: Address) {
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Rater, &rater);
        env.storage().instance().set(&DataKey::Markets, &Vec::<MarketKey>::new(&env));
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Admin).unwrap()
    }

    pub fn rater(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Rater).unwrap()
    }

    pub fn set_rater(env: Env, rater: Address) {
        Self::admin(env.clone()).require_auth();
        env.storage().instance().set(&DataKey::Rater, &rater);
    }

    pub fn set_admin(env: Env, admin: Address) {
        Self::admin(env.clone()).require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
    }

    pub fn publish(env: Env, input: RatingInput) {
        Self::rater(env.clone()).require_auth();
        write(&env, input);
        bump_instance(&env);
    }

    pub fn publish_batch(env: Env, inputs: Vec<RatingInput>) {
        Self::rater(env.clone()).require_auth();
        if inputs.is_empty() {
            panic_with_error!(&env, RatingsError::EmptyBatch);
        }
        for input in inputs.iter() {
            write(&env, input);
        }
        bump_instance(&env);
    }

    pub fn get(env: Env, market: MarketKey) -> Option<Rating> {
        env.storage().persistent().get(&DataKey::Rating(market))
    }

    /// The grade, or None if the market is unrated or its rating is older than `max_age` seconds.
    pub fn grade_of(env: Env, market: MarketKey, max_age: u64) -> Option<u32> {
        let rating: Rating = env.storage().persistent().get(&DataKey::Rating(market))?;
        let now = env.ledger().timestamp();
        if now > rating.timestamp && now - rating.timestamp > max_age {
            return None;
        }
        Some(rating.grade)
    }

    /// Every market that has ever been rated.
    pub fn markets(env: Env) -> Vec<MarketKey> {
        env.storage().instance().get(&DataKey::Markets).unwrap_or(Vec::new(&env))
    }
}

fn write(env: &Env, input: RatingInput) {
    if input.grade > GRADE_AAA {
        panic_with_error!(env, RatingsError::InvalidGrade);
    }
    if input.score > 100 {
        panic_with_error!(env, RatingsError::InvalidScore);
    }
    let key = DataKey::Rating(input.market.clone());
    let is_new = !env.storage().persistent().has(&key);
    let rating = Rating {
        grade: input.grade,
        score: input.score,
        version: input.version,
        inputs_hash: input.inputs_hash,
        timestamp: env.ledger().timestamp(),
    };
    env.storage().persistent().set(&key, &rating);
    env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
    if is_new {
        let mut markets: Vec<MarketKey> =
            env.storage().instance().get(&DataKey::Markets).unwrap_or(Vec::new(env));
        markets.push_back(input.market.clone());
        env.storage().instance().set(&DataKey::Markets, &markets);
    }
    #[allow(deprecated)]
    env.events().publish(
        (symbol_short!("rating"), input.market.pool, input.market.asset),
        (rating.grade, rating.score, rating.version),
    );
}

fn bump_instance(env: &Env) {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

#[cfg(test)]
mod test;
