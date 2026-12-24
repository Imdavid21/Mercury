# Mercury

Post-quantum credit ratings for Stellar lending, and products that obey them onchain.

Every market gets a grade from D to AAA. Beside it Mercury reports quantum exposure: who holds the admin role, and whether a quantum computer could forge the keys behind it. That check is `apps/web/lib/rater/quantum.ts`. It does not change the grade, and Mercury's own keys are still Ed25519.

On 22 February 2026 an attacker drained $10.97M from the YieldBlox pool on Blend. The pool priced a tokenized treasury from a Stellar DEX market where almost nothing traded. Every fact needed to see that was public. Nothing onchain acted on it.

Mercury reads every USDC lending market it can find on Stellar mainnet, grades each one from AAA to D, and publishes the grade to a contract. The site lists only markets that take a deposit right now, and you can lend in them from your own wallet. Two testnet products then obey the grades:

- **Earn.** Three USDC vaults with a grade floor. The contract refuses to lend below it, and when a market is cut under the floor anyone can pull the vault's funds out.
- **Borrow.** A desk that lends USDC against tokenized treasuries. The asset's grade sets the borrowing limit, and a cut lowers it in the same ledger.

Any contract can do the same with one call: `grade_of(market, max_age)`.

Built for Stellar Hacks: Full Orbit. Live site: https://mercury-ten-brown.vercel.app. If it does not answer, `pnpm demo` runs the same app locally.

## How to run

Needs Node 22 and pnpm 10. No environment variables, no keys, no wallet.

```bash
pnpm demo     # installs, then starts the app at http://localhost:3000
pnpm judge    # checks the claims in this file against Stellar testnet
```

[JUDGE.md](JUDGE.md) is a five minute walkthrough with what to expect at each step.

## What is real and what is not

| Part | State |
| --- | --- |
| Market ratings | Real. Read live from Stellar mainnet: 13 markets across 7 protocols. If no endpoint answers, the app shows the last read stored in the repo and says so. |
| Lending on mainnet | Real USDC. The board shows a market only after a deposit simulated against the current ledger goes through. Your wallet signs the pool's own `submit` call. No Mercury contract, no fee. CI quotes every route; no signed mainnet deposit has been made in testing. |
| Ratings contract, vaults, desk, price guard | Real contracts on **testnet**. Not audited. Not on mainnet. |
| Blend pool the vaults use | Real Blend v2 contracts, deployed to testnet by this repo's script. |
| USDC, USDY, deJAAA, CETES on testnet | **Test tokens** that stand in for the real assets. |
| Testnet prices | **Mocked.** Two feeds pinned by this repo. The price guard's median, spread and freshness checks run on them for real. |
| Grade publishing | One keeper key signs every grade. It needs `KEEPER_SECRET` in the host or in GitHub Actions. While it is not running, no new grades reach the contract and vaults stop lending after a day. The desk accepts asset grades for 30 days. |
| Demo account | A testnet key kept in your browser, funded by friendbot. |
| Passkey account | A real OpenZeppelin smart account. A second testnet key in the browser pays its fees, where mainnet would use a relayer. |
| YieldBlox replay | A reconstruction. Inputs the public record leaves out are swept over 108 combinations. |

The full list of privileged roles, limits and dependencies is on the app's `/docs/risk` page.

## What it found on mainnet

`pnpm judge --offline` recomputes these from the committed read:

- **No market** holds first-loss capital worth 5% of what it lent, the benchmark in [SDF's DeFi security standards](https://stellar.org/blog/ecosystem/stellar-defi-security-standards-and-best-practices).
- **Fixed v2.1**, the largest market on Blend, rates BBB. Its score is held there by a backstop under 1% of borrowing.
- **YieldBlox** is on ice and rates B. Its oracle still prices XLM from DEX trades with no limit on a price jump.
- The **USPC market on Templar Precept** can be changed by one key and has no first-loss capital. It rates CCC.

These move with the chain. The app shows the current read.

## How a grade is made

Methodology v0.4 is a pure function in [`score.ts`](apps/web/lib/rater/score.ts).

| Factor | Weight | Measures |
| --- | --- | --- |
| Oracle integrity | 20% | Price age, and where each price comes from, read from the oracle contract |
| Security and track record | 20% | Audits, months live, incidents, and who holds the admin role, followed down to signers and timelocks |
| Collateral quality | 15% | Asset class, collateral factor, and whether a liquidator could sell it |
| Backstop coverage | 15% | First-loss capital against everything borrowed |
| Liquidity | 15% | Utilization and withdrawable balance |
| Size | 15% | USDC supplied, on a log scale |

Hard caps then apply, so one serious flaw cannot be averaged away. The **thin-market rule** caps a market at B when collateral is priced from Stellar DEX trades and too little of it trades there. That is the YieldBlox condition. Each report says which caps bind and what would lift each one, and checks the market against seven areas of SDF's standards.

The keeper publishes the grade with a hash of its inputs. A **cut applies at once. A raise waits an hour**, so a wrong or stolen key cannot pull funds toward a market on the spot.

## Use a grade in your contract

```rust
match RatingsClient::new(&env, &ratings).grade_of(&market, &86_400) {
    Some(grade) if grade >= 4 => { /* BBB or better: lend */ }
    _ => return Err(Error::BelowFloor),
}
```

[`examples/grade_gate`](examples/grade_gate) is the whole integration as a contract, with six tests.

## Deployed on Stellar testnet

| Contract | Address |
| --- | --- |
| Mercury Ratings | [`CD2JNTHTB6KVJ4PJTQI2XSC4MGHGXE3BCNIO5RTPCFBMIDHHWPTI2ZNJ`](https://stellar.expert/explorer/testnet/contract/CD2JNTHTB6KVJ4PJTQI2XSC4MGHGXE3BCNIO5RTPCFBMIDHHWPTI2ZNJ) |
| Borrowing desk | [`CBWZ676H4A3UBF6VAHEB4UEQ4PD5R34NZTT76N3HSCV5X7OWYHS7XTKX`](https://stellar.expert/explorer/testnet/contract/CBWZ676H4A3UBF6VAHEB4UEQ4PD5R34NZTT76N3HSCV5X7OWYHS7XTKX) |
| Prime vault | [`CCKCYQMC5NGI7QXSNAAIZIWVTTXVDCUPTIHFKHYBEPLI3A72N7AY4JJ3`](https://stellar.expert/explorer/testnet/contract/CCKCYQMC5NGI7QXSNAAIZIWVTTXVDCUPTIHFKHYBEPLI3A72N7AY4JJ3) |
| Core vault | [`CB4GA4SNVAH5CQYWGROC55WIXPHXIK5YOP7FDSOSKVGPAPKYNYBC7CRE`](https://stellar.expert/explorer/testnet/contract/CB4GA4SNVAH5CQYWGROC55WIXPHXIK5YOP7FDSOSKVGPAPKYNYBC7CRE) |
| Yield vault | [`CBNHWHDXECQKK546UVXT4IMXXBVKGNOYWYPUTMVI7QWEACE22KQFUR7A`](https://stellar.expert/explorer/testnet/contract/CBNHWHDXECQKK546UVXT4IMXXBVKGNOYWYPUTMVI7QWEACE22KQFUR7A) |
| Price Guard | [`CCGXHA3RDBHDEWIJCDMWQC4BWJDSZT2FFBTJUFFBQPB3TN3LEMYJJXIP`](https://stellar.expert/explorer/testnet/contract/CCGXHA3RDBHDEWIJCDMWQC4BWJDSZT2FFBTJUFFBQPB3TN3LEMYJJXIP) |
| Blend pool the vaults lend into | [`CCUXJEOL7P7M6654XD4IWJNGBIWAX3BAVH55UIGUOV7RQJKC4JU66YAW`](https://stellar.expert/explorer/testnet/contract/CCUXJEOL7P7M6654XD4IWJNGBIWAX3BAVH55UIGUOV7RQJKC4JU66YAW) |
| Test USDC | [`CB554AYDWDDWED2V2DUEXNUEPELTP7EE27BMB56UNOKG5RL2RMS2WFCN`](https://stellar.expert/explorer/testnet/contract/CB554AYDWDDWED2V2DUEXNUEPELTP7EE27BMB56UNOKG5RL2RMS2WFCN) |

All 23 addresses are in [`deployments.testnet.json`](apps/web/lib/deployments.testnet.json) with the SHA-256 of each WASM. CI rebuilds the contracts and compares, and `pnpm judge` compares them with what the chain runs.

The deploy also ran the whole story onchain:

| Step | Transaction |
| --- | --- |
| User deposits 1,000 USDC into Core | [`0c8432bffafe`](https://stellar.expert/explorer/testnet/tx/0c8432bffafec2433e01a11e810d7abc89ce9d731a6e450f5c4c1e226a407566) |
| Keeper moves 400 USDC into the pool | [`bac119a09989`](https://stellar.expert/explorer/testnet/tx/bac119a099899da843a98ed2c08c4caf8d79b3adf5a15908194ee1e8e12b73a5) |
| The market is cut to B | [`58490d5a9b36`](https://stellar.expert/explorer/testnet/tx/58490d5a9b361fc40d3f1e4317dc6ab0e7f67738b7c3269d5b6e10f20568ed8d) |
| Anyone pulls the vault out of it | [`c018f7a12253`](https://stellar.expert/explorer/testnet/tx/c018f7a12253d7d300c855194c107f287b95282e86fc56670c8c3df1f3536271) |
| User posts 1,000 tUSDY | [`6f7e92557e07`](https://stellar.expert/explorer/testnet/tx/6f7e92557e0753f0e157dfc2aef135c799a05f3954446bc542868ede42206780) |
| User borrows 800 USDC at the AA limit | [`764c3b067152`](https://stellar.expert/explorer/testnet/tx/764c3b06715251276cbf24ca12492326c66fc0c1d871a845a818e24ef3b2a488) |
| tUSDY is cut to BBB | [`727613e20050`](https://stellar.expert/explorer/testnet/tx/727613e20050eb5abf79a65a1cd94eaf4591f64c5c3e6b01a4e0783a2ff2bf22) |
| Anyone liquidates part of the loan | [`9aa709346dc5`](https://stellar.expert/explorer/testnet/tx/9aa709346dc558de001db11e55582b399a4b18ec4de811f9f6cb28dd591b9c6c) |

## Tests

```bash
pnpm --filter web test                   # methodology, oracles, replay, allocation
cd contracts && cargo test               # 53 contract tests, including a real Blend pool round trip
cd examples/grade_gate && cargo test     # the integration example
pnpm --filter web exec playwright install chromium
pnpm --filter web exec playwright test   # builds this checkout, then pages, APIs and testnet money flows
```

The browser suite opens a demo account and a passkey account on testnet. Each one posts collateral, borrows, repays, takes collateral back, deposits into a vault and withdraws.

## Layout

```
apps/web                     Next.js app, rater, keeper and APIs
  lib/rater/score.ts         the methodology, pure functions
  lib/rater/read.ts          mainnet and testnet reads
  lib/rater/oracles.ts       identifies price sources and admin control
  lib/rater/replay.ts        the YieldBlox reconstruction
  lib/routes.ts              which markets take a deposit now, by simulation
  lib/execute.ts             builds and forwards mainnet deposits and withdrawals
  lib/keeper/round.ts        one keeper round
  scripts/judge.ts           pnpm judge
  scripts/deploy-testnet.ts  deploys the testnet stack and runs the story above
contracts/
  mercury_ratings            grades, with instant cuts and delayed raises
  mercury_vault              grade floor, caps and public exit
  mercury_desk               loans sized by grade
  price_guard                median of feeds, refuses stale or split prices
  blend_adapter              supplies vault USDC to Blend v2 pools
  mock_feed, test_usdc       testnet only
examples/grade_gate          read a grade from your own contract
```

## Unfinished

- No audit, no multisig, no timelock on vault and desk settings. One key holds every role.
- Grades cannot be disputed onchain. Inputs are public and hashed, so a wrong grade can be shown to be wrong, not overturned.
- Peridot, Alula, Slender and BLNT oracles are not read yet. Their markets are held at BB or lower.
- None of Mercury's contracts are deployed on mainnet.

## License

MIT
