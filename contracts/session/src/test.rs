extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger as _},
    vec, IntoVal, String,
};

struct Setup {
    env: Env,
    guard: SessionGuardClient<'static>,
    account: Address,
    desk: Address,
    usdc: Address,
}

fn rule(env: &Env, id: u32, until: Option<u32>, signers: u32) -> Map<Symbol, Val> {
    let mut m: Map<Symbol, Val> = Map::new(env);
    m.set(Symbol::new(env, "id"), id.into_val(env));
    m.set(Symbol::new(env, "name"), String::from_str(env, "Mercury session").into_val(env));
    m.set(Symbol::new(env, "valid_until"), until.into_val(env));
    let keys: Vec<u32> = Vec::from_iter(env, 0..signers);
    m.set(Symbol::new(env, "signers"), keys.into_val(env));
    m
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_sequence_number(1_000);
    let guard = SessionGuardClient::new(&env, &env.register(SessionGuard, ()));
    let (account, desk, usdc) = (Address::generate(&env), Address::generate(&env), Address::generate(&env));
    guard.install(&vec![&env, desk.clone(), usdc.clone()], &rule(&env, 3, Some(1_720), 1), &account);
    Setup { env, guard, account, desk, usdc }
}

impl Setup {
    fn ask(&self, contract: &Address, name: &str, args: Vec<Val>, signed: bool) -> Option<Error> {
        let context = Context::Contract(ContractContext { contract: contract.clone(), fn_name: Symbol::new(&self.env, name), args });
        let signers: Vec<Val> = if signed { vec![&self.env, 1u32.into_val(&self.env)] } else { vec![&self.env] };
        match self.guard.try_enforce(&context, &signers, &rule(&self.env, 3, Some(1_720), 1), &self.account) {
            Ok(_) => None,
            Err(e) => Some(e.unwrap().try_into().unwrap()),
        }
    }
}

#[test]
fn lets_the_owner_use_the_approved_contracts() {
    let s = setup();
    let (e, me) = (&s.env, s.account.clone());
    assert_eq!(s.ask(&s.desk, "post", (me.clone(), s.usdc.clone(), 5i128).into_val(e), true), None);
    assert_eq!(s.ask(&s.usdc, "transfer", (me.clone(), s.desk.clone(), 5i128).into_val(e), true), None);
    // The shape of a Blend pool request: an address inside a map inside a list.
    let req: Map<Symbol, Val> = Map::from_array(e, [(Symbol::new(e, "address"), s.usdc.clone().into_val(e)), (Symbol::new(e, "amount"), 5i128.into_val(e))]);
    assert_eq!(s.ask(&s.desk, "submit", (me.clone(), me.clone(), me, vec![e, req]).into_val(e), true), None);
}

#[test]
fn nothing_goes_to_anybody_else() {
    let s = setup();
    let (e, me, thief) = (&s.env, s.account.clone(), Address::generate(&s.env));
    let no = Some(Error::AddressNotAllowed);
    assert_eq!(s.ask(&s.usdc, "transfer", (me.clone(), thief.clone(), 5i128).into_val(e), true), no);
    assert_eq!(s.ask(&s.desk, "submit", (me.clone(), me.clone(), thief.clone(), Vec::<Val>::new(e)).into_val(e), true), no);
    assert_eq!(s.ask(&s.desk, "repay", (me.clone(), thief.clone(), 5i128).into_val(e), true), no);
    let req: Map<Symbol, Val> = Map::from_array(e, [(Symbol::new(e, "address"), thief.into_val(e))]);
    assert_eq!(s.ask(&s.desk, "submit", (me.clone(), vec![e, req]).into_val(e), true), no);
    // A multiplexed recipient carries a number beside its address. It is still somebody else.
    let muxed = <MuxedAddress as soroban_sdk::testutils::MuxedAddress>::generate(e);
    assert_eq!(s.ask(&s.usdc, "transfer", (me, muxed, 5i128).into_val(e), true), no);
}

#[test]
fn the_key_cannot_take_over_the_account() {
    let s = setup();
    let e = &s.env;
    let no = Some(Error::ContractNotAllowed);
    for f in ["add_context_rule", "add_signer", "upgrade", "execute", "remove_context_rule"] {
        assert_eq!(s.ask(&s.account, f, vec![e], true), no);
    }
    assert_eq!(s.ask(&s.guard.address, "install", vec![e], true), no);
    assert_eq!(s.ask(&Address::generate(e), "anything", vec![e], true), no);
    for f in ["approve", "burn", "burn_from"] {
        assert_eq!(s.ask(&s.usdc, f, (s.account.clone(), 5i128).into_val(e), true), Some(Error::CallNotAllowed));
    }
}

#[test]
fn needs_the_keys_signature_and_an_open_session() {
    let s = setup();
    let args: Vec<Val> = (s.account.clone(), 5i128).into_val(&s.env);
    assert_eq!(s.ask(&s.desk, "borrow", args.clone(), false), Some(Error::NotSigned));
    s.env.ledger().set_sequence_number(1_721);
    assert_eq!(s.ask(&s.desk, "borrow", args.clone(), true), Some(Error::NoSession));

    let s = setup();
    s.guard.uninstall(&rule(&s.env, 3, Some(1_720), 1), &s.account);
    assert_eq!(s.ask(&s.desk, "borrow", (s.account.clone(), 5i128).into_val(&s.env), true), Some(Error::NoSession));
}

#[test]
fn refuses_a_loose_session() {
    let s = setup();
    let e = &s.env;
    let list = vec![e, s.desk.clone()];
    let bad = |list: &Vec<Address>, id: u32, until: Option<u32>, keys: u32| -> Error { s.guard.try_install(list, &rule(e, id, until, keys), &s.account).unwrap_err().unwrap().try_into().unwrap() };
    assert_eq!(bad(&list, 4, None, 1), Error::BadRule);
    assert_eq!(bad(&list, 4, Some(1_000 + MAX_LEDGERS + 1), 1), Error::BadRule);
    assert_eq!(bad(&list, 4, Some(1_720), 0), Error::BadRule);
    assert_eq!(bad(&list, 4, Some(1_720), 2), Error::BadRule);
    assert_eq!(bad(&vec![e], 4, Some(1_720), 1), Error::BadList);
    assert_eq!(bad(&vec![e, s.account.clone()], 4, Some(1_720), 1), Error::BadList);
    assert_eq!(bad(&vec![e, s.guard.address.clone()], 4, Some(1_720), 1), Error::BadList);
    // An open session's list cannot be swapped for a wider one.
    assert_eq!(bad(&list, 3, Some(1_720), 1), Error::AlreadyInstalled);
}

/// RFC 8032, test 2: a known key, message and signature.
const KEY: &str = "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c";
const SIG: &str = "92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00";

fn hex<const N: usize>(env: &Env, s: &str) -> BytesN<N> {
    let mut out = [0u8; N];
    for (i, b) in out.iter_mut().enumerate() {
        *b = u8::from_str_radix(&s[i * 2..i * 2 + 2], 16).unwrap();
    }
    BytesN::from_array(env, &out)
}

#[test]
fn checks_signatures() {
    let s = setup();
    let e = &s.env;
    let (key, sig) = (hex::<32>(e, KEY), hex::<64>(e, SIG));
    assert!(s.guard.verify(&Bytes::from_slice(e, &[0x72]), &key, &sig));
    assert!(s.guard.try_verify(&Bytes::from_slice(e, &[0x73]), &key, &sig).is_err());
    let same: Bytes = key.clone().into();
    assert_eq!(s.guard.canonicalize_key(&key), same);
    assert_eq!(s.guard.batch_canonicalize_key(&vec![e, key]), vec![e, same]);
}
