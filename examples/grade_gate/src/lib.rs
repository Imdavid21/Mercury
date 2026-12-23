#![no_std]
//! The smallest contract that acts on a Mercury grade.
//!
//! It holds a grade floor and answers one question about any lending market: may funds go there?
//! Everything an integration needs is in this file. Copy `MarketKey` and the `Ratings` trait into
//! your own contract, point it at the ratings contract, and call `grade_of` before you move money.
//!
//! Grades are u32: 0 is D, 1 CCC, 2 B, 3 BB, 4 BBB, 5 A, 6 AA, 7 AAA.

use soroban_sdk::{contract, contractclient, contracterror, contractimpl, contracttype, Address, Env};

/// A lending market is a pool and the asset lent in it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MarketKey {
    pub pool: Address,
    pub asset: Address,
}

/// The one call an integrator needs from the Mercury ratings contract.
///
/// It returns the grade in force, or None when the market is unrated, when its rating is older
/// than `max_age` seconds, or when its first grade is still inside the raise delay. A cut takes
/// effect in the ledger it is published. A raise waits out the delay first.
#[contractclient(name = "RatingsClient")]
#[allow(dead_code)]
pub trait Ratings {
    fn grade_of(env: Env, market: MarketKey, max_age: u64) -> Option<u32>;
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum GateError {
    /// No grade in force: never rated, gone stale, or still waiting out the raise delay.
    Unrated = 1,
    /// Rated, and under the floor.
    BelowFloor = 2,
}

#[contracttype]
#[derive(Clone)]
pub struct Config {
    pub ratings: Address,
    /// Lowest grade the gate lets through.
    pub floor: u32,
    /// Oldest rating the gate accepts, in seconds.
    pub max_age: u64,
}

#[contracttype]
enum DataKey {
    Config,
}

#[contract]
pub struct GradeGate;

#[contractimpl]
impl GradeGate {
    pub fn __constructor(env: Env, config: Config) {
        env.storage().instance().set(&DataKey::Config, &config);
    }

    pub fn config(env: Env) -> Config {
        env.storage().instance().get(&DataKey::Config).unwrap()
    }

    /// The market's grade when it clears the floor. Returns `Unrated` or `BelowFloor` otherwise,
    /// which reverts whatever transaction called it.
    pub fn require(env: Env, pool: Address, asset: Address) -> Result<u32, GateError> {
        let cfg = Self::config(env.clone());
        let market = MarketKey { pool, asset };
        match RatingsClient::new(&env, &cfg.ratings).grade_of(&market, &cfg.max_age) {
            None => Err(GateError::Unrated),
            Some(grade) if grade < cfg.floor => Err(GateError::BelowFloor),
            Some(grade) => Ok(grade),
        }
    }

    /// The same answer as a boolean, for callers that would rather branch than revert.
    pub fn allows(env: Env, pool: Address, asset: Address) -> bool {
        let cfg = Self::config(env.clone());
        let market = MarketKey { pool, asset };
        matches!(
            RatingsClient::new(&env, &cfg.ratings).grade_of(&market, &cfg.max_age),
            Some(grade) if grade >= cfg.floor
        )
    }
}

#[cfg(test)]
mod test;
