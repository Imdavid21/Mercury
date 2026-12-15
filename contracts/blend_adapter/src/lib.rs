#![no_std]
//! Blend adapter: lets one Mercury vault supply its asset to Blend v2 pools,
//! and to Blend v2 forks such as Templar Precept.
//!
//! Funds are supplied as uncollateralised deposits (request type 0) and
//! withdrawn with request type 1, so the adapter never borrows and can never
//! be liquidated.

use blend_contract_sdk::pool::{Client as PoolClient, Request};
use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractimpl, contracttype, token, vec, Address, Env, IntoVal, Symbol,
};

const REQUEST_SUPPLY: u32 = 0;
const REQUEST_WITHDRAW: u32 = 1;
/// Blend v2 b-token rates carry 12 decimals.
const SCALAR_12: i128 = 1_000_000_000_000;

#[contracttype]
enum DataKey {
    Vault,
    Asset,
}

#[contract]
pub struct BlendAdapter;

#[contractimpl]
impl BlendAdapter {
    pub fn __constructor(env: Env, vault: Address, asset: Address) {
        env.storage().instance().set(&DataKey::Vault, &vault);
        env.storage().instance().set(&DataKey::Asset, &asset);
    }

    pub fn vault(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Vault).unwrap()
    }

    pub fn asset(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Asset).unwrap()
    }

    /// Supply `amount`, already held by this adapter, to the pool `market`.
    pub fn supply(env: Env, market: Address, amount: i128) {
        Self::vault(env.clone()).require_auth();
        if amount <= 0 {
            return;
        }
        let asset = Self::asset(env.clone());
        let me = env.current_contract_address();
        // The pool pulls the tokens from this contract, one call deeper than us.
        env.authorize_as_current_contract(vec![
            &env,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: asset.clone(),
                    fn_name: Symbol::new(&env, "transfer"),
                    args: (me.clone(), market.clone(), amount).into_val(&env),
                },
                sub_invocations: vec![&env],
            }),
        ]);
        PoolClient::new(&env, &market).submit(
            &me,
            &me,
            &me,
            &vec![&env, Request { address: asset, amount, request_type: REQUEST_SUPPLY }],
        );
        env.storage().instance().extend_ttl(500_000, 3_000_000);
    }

    /// Withdraw up to `amount` from `market` to `to`. Returns what `to` received.
    pub fn withdraw(env: Env, market: Address, amount: i128, to: Address) -> i128 {
        Self::vault(env.clone()).require_auth();
        if amount <= 0 {
            return 0;
        }
        let asset = Self::asset(env.clone());
        let me = env.current_contract_address();
        let held = Self::balance(env.clone(), market.clone());
        let ask = if amount > held { held } else { amount };
        if ask <= 0 {
            return 0;
        }
        let tok = token::Client::new(&env, &asset);
        let before = tok.balance(&to);
        PoolClient::new(&env, &market).submit(
            &me,
            &me,
            &to,
            &vec![&env, Request { address: asset, amount: ask, request_type: REQUEST_WITHDRAW }],
        );
        tok.balance(&to) - before
    }

    /// What this adapter holds in `market`, in the asset.
    pub fn balance(env: Env, market: Address) -> i128 {
        let asset = Self::asset(env.clone());
        let pool = PoolClient::new(&env, &market);
        let reserve = pool.get_reserve(&asset);
        let positions = pool.get_positions(&env.current_contract_address());
        let b_tokens = positions.supply.get(reserve.config.index).unwrap_or(0);
        b_tokens * reserve.data.b_rate / SCALAR_12
    }

    /// Total supplied to `market` by everyone, in the asset.
    pub fn market_supply(env: Env, market: Address) -> i128 {
        let asset = Self::asset(env.clone());
        let reserve = PoolClient::new(&env, &market).get_reserve(&asset);
        reserve.data.b_supply * reserve.data.b_rate / SCALAR_12
    }
}

#[cfg(test)]
mod test;
