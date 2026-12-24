# Mercury

Credit ratings for Stellar lending that move money onchain.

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
| Mercury Ratings | [`CDWGLZJSCE2C3Q5263EB44WWFQVDCIZWWGBYT2QDTFGR4PROWEADDY3D`](https://stellar.expert/explorer/testnet/contract/CDWGLZJSCE2C3Q5263EB44WWFQVDCIZWWGBYT2QDTFGR4PROWEADDY3D) |
| Borrowing desk | [`CBLYXAJYA3T6P2JAPKXSCKQEQEJHQZAOO3XVOBQFETJM4J7NF5HRTQOK`](https://stellar.expert/explorer/testnet/contract/CBLYXAJYA3T6P2JAPKXSCKQEQEJHQZAOO3XVOBQFETJM4J7NF5HRTQOK) |
| Prime vault | [`CD6IBFFA6HO2CGOP377NVAMWIBQT6SLS7F2GT45HER24SVASQGBNUNZX`](https://stellar.expert/explorer/testnet/contract/CD6IBFFA6HO2CGOP377NVAMWIBQT6SLS7F2GT45HER24SVASQGBNUNZX) |
| Core vault | [`CCBY7MUIOKOPRVN5DXC4R6G5UHJETMZLDHLZ3QQRKX3T4HP2MU6LLSAQ`](https://stellar.expert/explorer/testnet/contract/CCBY7MUIOKOPRVN5DXC4R6G5UHJETMZLDHLZ3QQRKX3T4HP2MU6LLSAQ) |
| Yield vault | [`CD4VWWK5H25PI2C2GERGFDYWEFKIJQOKNYT7PTVO44GTUTLNG2AGB4OO`](https://stellar.expert/explorer/testnet/contract/CD4VWWK5H25PI2C2GERGFDYWEFKIJQOKNYT7PTVO44GTUTLNG2AGB4OO) |
| Price Guard | [`CCVBU3UAMQPTSKTB422OBUDAB4PK2EY3TFNAV57M4SMMT7REI2QVTUTW`](https://stellar.expert/explorer/testnet/contract/CCVBU3UAMQPTSKTB422OBUDAB4PK2EY3TFNAV57M4SMMT7REI2QVTUTW) |
| Blend pool the vaults lend into | [`CD752IWT5X26XWZLQ4Q35GPUDOQJHZ4RYLVZZFV4W2NIXWK46GYGDJZW`](https://stellar.expert/explorer/testnet/contract/CD752IWT5X26XWZLQ4Q35GPUDOQJHZ4RYLVZZFV4W2NIXWK46GYGDJZW) |
| Test USDC | [`CAK2VCCS4RW2XEINB7YC3KH4TLAZWYHBLCD5RDFMWEIFVGFGGSFBCRAP`](https://stellar.expert/explorer/testnet/contract/CAK2VCCS4RW2XEINB7YC3KH4TLAZWYHBLCD5RDFMWEIFVGFGGSFBCRAP) |

All 23 addresses are in [`deployments.testnet.json`](apps/web/lib/deployments.testnet.json) with the SHA-256 of each WASM. CI rebuilds the contracts and compares, and `pnpm judge` compares them with what the chain runs.

The deploy also ran the whole story onchain:

| Step | Transaction |
| --- | --- |
| User deposits 1,000 USDC into Core | [`7762ce7c0edb`](https://stellar.expert/explorer/testnet/tx/7762ce7c0edb81005a4421a1be742e4021619115caed31401d0e6b18631e6519) |
| Keeper moves 400 USDC into the pool | [`3951e2b9a843`](https://stellar.expert/explorer/testnet/tx/3951e2b9a843927e5cc0a6fe2389af5792fc32b1043c295f195d5e8ddc17064b) |
| The market is cut to B | [`461485b08089`](https://stellar.expert/explorer/testnet/tx/461485b08089669d892e08ab112f37f4212e8caed01bea387df6bdbd06335a2b) |
| Anyone pulls the vault out of it | [`2ad0d2efd90a`](https://stellar.expert/explorer/testnet/tx/2ad0d2efd90ad20bb661487dbf9ed24f462ac3534eebbe3effbb4b94155f11f1) |
| User posts 1,000 tUSDY | [`5b257a9e2a09`](https://stellar.expert/explorer/testnet/tx/5b257a9e2a093d9521dd6b654030ff7493aea03a66edba3f5c39afce21643824) |
| User borrows 800 USDC at the AA limit | [`e526171aa394`](https://stellar.expert/explorer/testnet/tx/e526171aa39402c1886c23d8f7496fcc285707fe7de9ab3d428d516001892ff2) |
| tUSDY is cut to BBB | [`9d1a6d72fd7e`](https://stellar.expert/explorer/testnet/tx/9d1a6d72fd7e1eb6c2c9ad6ca56e9a7db8ea803ad631e54d0f2d0fe7582629f7) |
| Anyone liquidates part of the loan | [`55deb147f349`](https://stellar.expert/explorer/testnet/tx/55deb147f349f8c57843a0cd3cfb7cbe227df9c6233e7051e9c5aff315cfcb4e) |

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
