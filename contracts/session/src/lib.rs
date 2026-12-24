#![no_std]
//! Session guard: approve once, then no prompts for a while.
//!
//! A smart account can hold a rule that lets a second key act for it until a given ledger. On its own such a key
//! could do anything the owner can. This contract is what holds it back. The account asks it about every call the
//! key signs, and it says yes only when:
//!
//! - the call goes to one of the contracts the owner approved, and never to the account itself;
//! - every address in the call is the account or one of those contracts, so nothing can be sent to anybody else;
//! - it is not an approval or a burn, which would outlive the session or destroy tokens.
//!
//! It also checks the key's Ed25519 signature, so one contract does both jobs. It has no admin and holds no funds.
//! The interfaces are those of OpenZeppelin's stellar-accounts: Policy and Verifier.

use soroban_sdk::{
    auth::{Context, ContractContext},
    contract, contracterror, contractimpl, contracttype, panic_with_error, symbol_short, Address, Bytes, BytesN, Env, Map, MuxedAddress, Symbol,
    TryFromVal, Val, Vec,
};

/// The longest session: about a day of five second ledgers.
pub const MAX_LEDGERS: u32 = 17_280;

#[contracttype]
enum DataKey {
    /// The contracts a session may use, by account and rule id.
    Allowed(Address, u32),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// The rule has no end, ends too late, or does not name exactly one key.
    BadRule = 1,
    /// The list of contracts is empty, or includes the account or this contract.
    BadList = 2,
    AlreadyInstalled = 3,
    /// This session was never opened, or it is over.
    NoSession = 4,
    /// The session's key did not sign.
    NotSigned = 5,
    ContractNotAllowed = 6,
    CallNotAllowed = 7,
    /// The call names an address outside the session.
    AddressNotAllowed = 8,
}

#[contract]
pub struct SessionGuard;

fn field<T: TryFromVal<Env, Val>>(env: &Env, rule: &Map<Symbol, Val>, name: &str) -> T {
    let v = rule.get(Symbol::new(env, name)).unwrap_or_else(|| panic_with_error!(env, Error::BadRule));
    T::try_from_val(env, &v).unwrap_or_else(|_| panic_with_error!(env, Error::BadRule))
}

/// Refuses an address outside the session, wherever it sits in an argument.
fn check(env: &Env, v: &Val, account: &Address, allowed: &Vec<Address>) {
    // Reads plain and multiplexed addresses alike, so a multiplexed recipient cannot slip past.
    if let Ok(a) = MuxedAddress::try_from_val(env, v) {
        let a = a.address();
        if a != *account && !allowed.contains(&a) {
            panic_with_error!(env, Error::AddressNotAllowed);
        }
    } else if let Ok(list) = Vec::<Val>::try_from_val(env, v) {
        for x in list.iter() {
            check(env, &x, account, allowed);
        }
    } else if let Ok(map) = Map::<Val, Val>::try_from_val(env, v) {
        for (k, x) in map.iter() {
            check(env, &k, account, allowed);
            check(env, &x, account, allowed);
        }
    }
}

#[contractimpl]
impl SessionGuard {
    // Policy

    /// Called by the account when the owner adds the rule. `allowed` is the list of contracts the key may use.
    pub fn install(env: Env, allowed: Vec<Address>, context_rule: Map<Symbol, Val>, smart_account: Address) {
        smart_account.require_auth();
        let now = env.ledger().sequence();
        let until: Option<u32> = field(&env, &context_rule, "valid_until");
        let signers: Vec<Val> = field(&env, &context_rule, "signers");
        let until = match until {
            Some(u) if u > now && u - now <= MAX_LEDGERS && signers.len() == 1 => u,
            _ => panic_with_error!(&env, Error::BadRule),
        };
        if allowed.is_empty() || allowed.contains(&smart_account) || allowed.contains(&env.current_contract_address()) {
            panic_with_error!(&env, Error::BadList);
        }
        let key = DataKey::Allowed(smart_account, field(&env, &context_rule, "id"));
        if env.storage().temporary().has(&key) {
            panic_with_error!(&env, Error::AlreadyInstalled);
        }
        env.storage().temporary().set(&key, &allowed);
        env.storage().temporary().extend_ttl(&key, until - now, until - now);
    }

    /// Called by the account for every call the session's key signs. Returning means yes.
    pub fn enforce(env: Env, context: Context, authenticated_signers: Vec<Val>, context_rule: Map<Symbol, Val>, smart_account: Address) {
        // With a policy on the rule, the account leaves it to the policy to insist on a signature.
        if authenticated_signers.len() != 1 {
            panic_with_error!(&env, Error::NotSigned);
        }
        let id: u32 = field(&env, &context_rule, "id");
        let allowed: Vec<Address> = env
            .storage()
            .temporary()
            .get(&DataKey::Allowed(smart_account.clone(), id))
            .unwrap_or_else(|| panic_with_error!(&env, Error::NoSession));
        let ContractContext { contract, fn_name, args } = match context {
            Context::Contract(c) => c,
            _ => panic_with_error!(&env, Error::CallNotAllowed),
        };
        if !allowed.contains(&contract) {
            panic_with_error!(&env, Error::ContractNotAllowed);
        }
        if [symbol_short!("approve"), symbol_short!("burn"), symbol_short!("burn_from")].contains(&fn_name) {
            panic_with_error!(&env, Error::CallNotAllowed);
        }
        for a in args.iter() {
            check(&env, &a, &smart_account, &allowed);
        }
    }

    pub fn uninstall(env: Env, context_rule: Map<Symbol, Val>, smart_account: Address) {
        smart_account.require_auth();
        env.storage().temporary().remove(&DataKey::Allowed(smart_account, field(&env, &context_rule, "id")));
    }

    // Verifier

    /// True when `sig_data` is `key_data`'s signature over `hash`. A bad signature fails the whole transaction.
    pub fn verify(env: Env, hash: Bytes, key_data: BytesN<32>, sig_data: BytesN<64>) -> bool {
        env.crypto().ed25519_verify(&key_data, &hash, &sig_data);
        true
    }

    /// An Ed25519 key has one encoding, so its canonical form is itself.
    pub fn canonicalize_key(env: Env, key_data: BytesN<32>) -> Bytes {
        Bytes::from_slice(&env, &key_data.to_array())
    }

    pub fn batch_canonicalize_key(env: Env, key_data: Vec<BytesN<32>>) -> Vec<Bytes> {
        Vec::from_iter(&env, key_data.iter().map(|k| Bytes::from_slice(&env, &k.to_array())))
    }
}

#[cfg(test)]
mod test;
