# Mercury

Credit ratings for Stellar lending that move money onchain.

Today you pick a lending pool on Stellar by what it pays, and working out how safe it is falls to you. With a score on every pool, you know what you are lending to before you lend. Mercury is that score.

Mercury reads every USDC lending market it can find on Stellar mainnet, grades each one from AAA to D, and publishes the grade to a contract. The site lists only markets that take a deposit right now, and you can lend in them from your own wallet. Two testnet products then obey the grades:

- **Earn.** Three USDC vaults with a grade floor. The contract refuses to lend below it, and when a market is cut under the floor anyone can pull the vault's funds out.
- **Borrow.** A desk that lends USDC against tokenized treasuries. The asset's grade sets the borrowing limit, and a cut lowers it in the same ledger.

Any contract can do the same with one call: `grade_of(market, max_age)`.

## Who it is for

- **People lending USDC on Stellar**, who today compare markets by yield and cannot see what stands behind it.
- **Vaults, wallets and treasuries** that choose markets for others and need a rule they can point to.
- **Contract developers** who want a risk check without running their own.

Built for Stellar Hacks: Full Orbit, on what Stellar shipped in 2026: Blend v2.1 and Templar markets, tokenized treasuries, smart accounts with passkeys, and OpenZeppelin's Stellar contracts. Live site: https://mercury-ten-brown.vercel.app. If it does not answer, `pnpm demo` runs the same app locally.

## How to run

Needs Node 22 and pnpm 10. No environment variables, no keys, no wallet.

```bash
pnpm demo     # installs, then starts the app at http://localhost:3000
pnpm judge    # checks the claims in this file against Stellar testnet
```

[JUDGE.md](JUDGE.md) is a five minute walkthrough with what to expect at each step. It also maps each judging criterion to the file, transaction or command that shows it.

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
| Passkey account | A real OpenZeppelin smart account. A second testnet key in the browser pays its fees, where mainnet would use a relayer. One approval opens an hour without prompts: a temporary key that the Session Guard contract holds to Mercury's own contracts. |
| Testnet activity | **Mostly our own bots.** We load tested the contracts on 24 December 2026 with accounts of our own. The test is over. [Stats](https://mercury-ten-brown.vercel.app/docs/stats) counts them apart from everyone else, and every bot address is listed on the `stats` branch. They are not users. |

The full list of privileged roles, limits and dependencies is on the app's `/docs/risk` page.

## What it found on mainnet

`pnpm judge --offline` recomputes these from the committed read:

- **No market** holds first-loss capital worth 5% of what it lent, the benchmark in [SDF's DeFi security standards](https://stellar.org/blog/ecosystem/stellar-defi-security-standards-and-best-practices).
- **Fixed v2.1**, the largest market on Blend, rates BBB. Its score is held there by a backstop under 1% of borrowing.
- **YieldBlox** is on ice and rates B. Its oracle still prices XLM from DEX trades with no limit on a price jump.
- The **USPC market on Templar Precept** can be changed by one key and has no first-loss capital. It rates B.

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

Hard caps then apply, so one serious flaw cannot be averaged away. The **thin-market rule** caps a market at B when collateral is priced from Stellar DEX trades and too little of it trades there. Each report says which caps bind and what would lift each one, and checks the market against seven areas of SDF's standards.

The keeper publishes the grade with a hash of its inputs. A **cut applies at once. A raise waits an hour**, so a wrong or stolen key cannot pull funds toward a market on the spot.

## Use a grade in your contract

```rust
match RatingsClient::new(&env, &ratings).grade_of(&market, &86_400) {
    Some(grade) if grade >= 4 => { /* BBB or better: lend */ }
    _ => return Err(Error::BelowFloor),
}
```

[`examples/grade_gate`](examples/grade_gate) is the whole integration as a contract, with six tests.

Off chain, the same grades are JSON with no key: [`/api/markets`](https://mercury-ten-brown.vercel.app/api/markets) for every market, `/api/markets/:pool` for one with its factors and raw inputs. [`/llms.txt`](https://mercury-ten-brown.vercel.app/llms.txt) describes Mercury for AI agents.

## Deployed on Stellar testnet

| Contract | Address |
| --- | --- |
| Mercury Ratings | [`CAOT4JNNZYFQVZDBFA7VGQAOQV673YWKREASVARBQTBRZUWQCO4QXLNP`](https://stellar.expert/explorer/testnet/contract/CAOT4JNNZYFQVZDBFA7VGQAOQV673YWKREASVARBQTBRZUWQCO4QXLNP) |
| Borrowing desk | [`CDOSCXIHNWMFYLXJ6EMNUGOZ2CBCYM6A6R3CS4WM5OGGN67ZRUASYUNF`](https://stellar.expert/explorer/testnet/contract/CDOSCXIHNWMFYLXJ6EMNUGOZ2CBCYM6A6R3CS4WM5OGGN67ZRUASYUNF) |
| Prime vault | [`CDHQLC7L4ZH7OX26YKWLMTOQNX2N5DUDBTACTZMABLLQOPBHHIYL2SQ5`](https://stellar.expert/explorer/testnet/contract/CDHQLC7L4ZH7OX26YKWLMTOQNX2N5DUDBTACTZMABLLQOPBHHIYL2SQ5) |
| Core vault | [`CACZM3XXAGCGZROTRRBFOFNJAZHIRIWY6BWIWUZE7LAY6JUDQ55BWKJX`](https://stellar.expert/explorer/testnet/contract/CACZM3XXAGCGZROTRRBFOFNJAZHIRIWY6BWIWUZE7LAY6JUDQ55BWKJX) |
| Yield vault | [`CB2YHVPNCQ2RR5ZGMNOKN4SBGEIRY5PO7WV66XUHASP6PRMKBFKIRTUE`](https://stellar.expert/explorer/testnet/contract/CB2YHVPNCQ2RR5ZGMNOKN4SBGEIRY5PO7WV66XUHASP6PRMKBFKIRTUE) |
| Price Guard | [`CD2QCHYN3WTN7K55KNTFYHT6HZQQRPMBK3SF4ZGIZUQ5B3D7WCGV76EQ`](https://stellar.expert/explorer/testnet/contract/CD2QCHYN3WTN7K55KNTFYHT6HZQQRPMBK3SF4ZGIZUQ5B3D7WCGV76EQ) |
| Blend pool the vaults lend into | [`CDZQOX6AGYE6NFJNAGVYOMFNT32EFUNHRLEJ74JTXS5HGJOHNDQJLMUJ`](https://stellar.expert/explorer/testnet/contract/CDZQOX6AGYE6NFJNAGVYOMFNT32EFUNHRLEJ74JTXS5HGJOHNDQJLMUJ) |
| Test USDC | [`CA3TNPQUQG2NKZDFKBHDBWUDSJURNCCHAW65WDLU3EBU6GTUDYCUE55M`](https://stellar.expert/explorer/testnet/contract/CA3TNPQUQG2NKZDFKBHDBWUDSJURNCCHAW65WDLU3EBU6GTUDYCUE55M) |

All 24 addresses are in [`deployments.testnet.json`](apps/web/lib/deployments.testnet.json) with the SHA-256 of each WASM. CI rebuilds the contracts and compares, and `pnpm judge` compares them with what the chain runs.

The deploy also ran the whole story onchain:

| Step | Transaction |
| --- | --- |
| User deposits 1,000 USDC into Core | [`e5f1b71fae68`](https://stellar.expert/explorer/testnet/tx/e5f1b71fae683a1552d1a6273f11cb8beb1dc4b6a4a10426ee353c3a70f7c09e) |
| Keeper moves 400 USDC into the pool | [`69fc4898b5d2`](https://stellar.expert/explorer/testnet/tx/69fc4898b5d2aaf770107d143402ad32d7ae32c595911888125f9d70320a2555) |
| The market is cut to B | [`002ce13bd84c`](https://stellar.expert/explorer/testnet/tx/002ce13bd84c7fc409a39bb4c146626abb183cbbc8944dae7fb15792971ad2b8) |
| Anyone pulls the vault out of it | [`ea5a284fed25`](https://stellar.expert/explorer/testnet/tx/ea5a284fed250ac74078b754fe02db0125403e9e51aa275d28d7863645606254) |
| User posts 1,000 tUSDY | [`83d430279437`](https://stellar.expert/explorer/testnet/tx/83d430279437c67def603fb2d8cdaa363dcf0a862d89b02375f3ae11224f3587) |
| User borrows 800 USDC at the AA limit | [`8d769f581417`](https://stellar.expert/explorer/testnet/tx/8d769f581417192508fc8d79c9281d02d5d8dc1656d303ab455e41025aa3f0d7) |
| tUSDY is cut to BBB | [`9c3a76c7dc3b`](https://stellar.expert/explorer/testnet/tx/9c3a76c7dc3bfcf4f9da994e9aae6a3f323de895f0b3ed44fc990826d4fa480e) |
| Anyone liquidates part of the loan | [`392e9fb7e340`](https://stellar.expert/explorer/testnet/tx/392e9fb7e3404b30e488925b6af2e02bbfac027862b0d04177498b631715a546) |

## Tests

```bash
pnpm --filter web test                   # methodology, oracles, replay, allocation
cd contracts && cargo test               # 60 contract tests, including a real Blend pool round trip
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
  lib/rater/replay.ts        a worked example of the thin-market rule
  lib/routes.ts              which markets take a deposit now, by simulation
  lib/execute.ts             builds and forwards mainnet deposits and withdrawals
  lib/keeper/round.ts        one keeper round
  scripts/judge.ts           pnpm judge
  scripts/simulate.ts        the test bots
  scripts/deploy-testnet.ts  deploys the testnet stack and runs the story above
contracts/
  mercury_ratings            grades, with instant cuts and delayed raises
  mercury_vault              grade floor, caps and public exit
  mercury_desk               loans sized by grade
  session                    limits what a passkey account's hour long key can do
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
