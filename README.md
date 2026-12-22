# Mercury

Credit ratings for Stellar lending, and two products that act on them.

Live: https://mercury-ten-brown.vercel.app

Mercury reads every USDC lending market it can find on Stellar mainnet, scores each one from onchain data, and publishes a letter grade to a contract. The grades are then used in two places:

- **Earn.** Three USDC vaults (Prime, Core, Yield) that only lend to markets at or above a grade floor. The vault contract enforces the floor, so the keeper cannot place funds below it.
- **Borrow.** A lending desk that lends USDC against tokenized treasuries, up to a limit set by each asset's grade. A downgrade lowers the limit at once.

Ratings are read from mainnet. Deposits, loans and vaults run on testnet with free test tokens.

Built for Stellar Hacks: Full Orbit.

## Try it in two minutes

1. Open the [ratings board](https://mercury-ten-brown.vercel.app). Each row is a live mainnet market with its grade, score and published history. Open one to see the six factors, the caps that applied and the raw inputs.
2. Open [Borrow](https://mercury-ten-brown.vercel.app/borrow) and sign in. A passkey creates a Stellar smart account, with no seed phrase. A Stellar wallet works too.
3. Press **Get test funds**. This needs no signature.
4. Post tUSDY as collateral, then borrow USDC. The panel shows the fixed rate, your limit and how far the collateral can fall before liquidation.
5. Open [Earn](https://mercury-ten-brown.vercel.app/earn), pick a vault and deposit. Each card shows what that grade floor admits on mainnet today.

## What it rates

Seven protocols on Stellar mainnet: Blend v2 and v2.1, Templar Precept, BLNT V3, Peridot, Alula and Slender. Markets and inputs are public at [`/api/markets`](https://mercury-ten-brown.vercel.app/api/markets).

Methodology v0.3 scores each market 0 to 100 on six weighted factors:

| Factor | Weight | Measures |
| --- | --- | --- |
| Oracle integrity | 20% | Price freshness per collateral asset, weighted by borrowing power |
| Security and track record | 20% | Audits, formal verification, months in production, incidents in the last year |
| Collateral quality | 15% | Asset class of each collateral, and how aggressive its collateral factor is |
| Backstop coverage | 15% | First-loss capital against everything borrowed |
| Liquidity | 15% | Utilization and withdrawable balance |
| Size | 15% | USDC supplied, on a log scale |

Hard caps then apply, so one serious flaw cannot be averaged away. A frozen pool is D. Stale or unpriced collateral caps at B. No backstop, no audit of its own, or a recent protocol incident caps at BB. A thin backstop or a recent exploit of the pool caps at BBB. The full table is on the [methodology page](https://mercury-ten-brown.vercel.app/methodology), and the code is `apps/web/lib/rater/score.ts`.

Collateral assets (USDY, deJAAA, CETES, BENJI) are graded by a separate methodology, v0.2: underlying credit, price integrity, redemption, and wrapper and issuer. Loan-to-value follows the grade: AAA 90%, AA 85%, A 75%, BBB 60%, nothing below BBB. BENJI only moves between issuer-approved wallets, so it is graded but not accepted.

## Deployed contracts (Stellar testnet)

| Contract | Address |
| --- | --- |
| Mercury Ratings | [`CBUYFSDY2L2BOGEIAZK242V5UCI6VWBL7IQ5Q2RXDSUNHDGDYCLDGF7P`](https://stellar.expert/explorer/testnet/contract/CBUYFSDY2L2BOGEIAZK242V5UCI6VWBL7IQ5Q2RXDSUNHDGDYCLDGF7P) |
| Borrowing desk | [`CA2FAAXPW6HSFGICQRQNA77DYSTZ423W4DHDWE5I55XGUACPUDGOXHY3`](https://stellar.expert/explorer/testnet/contract/CA2FAAXPW6HSFGICQRQNA77DYSTZ423W4DHDWE5I55XGUACPUDGOXHY3) |
| Prime vault | [`CDOLGBJK63ERWBARMX4T5USSJYM3XQICXL5VDENWQLSKNY6PIINPWLGI`](https://stellar.expert/explorer/testnet/contract/CDOLGBJK63ERWBARMX4T5USSJYM3XQICXL5VDENWQLSKNY6PIINPWLGI) |
| Core vault | [`CATBBGUNZAUQ7MA7ICUQSWG22RNFTI2X6NQTVC3IIDZW34CT6D2N2UIC`](https://stellar.expert/explorer/testnet/contract/CATBBGUNZAUQ7MA7ICUQSWG22RNFTI2X6NQTVC3IIDZW34CT6D2N2UIC) |
| Yield vault | [`CCXCMREMWXT4HFA3KWJ6AF6FZQXHEF2G7O26SXVHTN5MLLXJNI44LYAR`](https://stellar.expert/explorer/testnet/contract/CCXCMREMWXT4HFA3KWJ6AF6FZQXHEF2G7O26SXVHTN5MLLXJNI44LYAR) |
| Price Guard | [`CAHBOB4IMJCSP6U3ZJ7F53DP7FOACVRHAVRJABW6ESPQLKIRYRODJ6YC`](https://stellar.expert/explorer/testnet/contract/CAHBOB4IMJCSP6U3ZJ7F53DP7FOACVRHAVRJABW6ESPQLKIRYRODJ6YC) |
| Blend pool the vaults lend into | [`CBJGOPS5UVEH66VBH2BKRLVV3P4KFHS23DKQ3UP62YEKAKV7SPVQ7PRN`](https://stellar.expert/explorer/testnet/contract/CBJGOPS5UVEH66VBH2BKRLVV3P4KFHS23DKQ3UP62YEKAKV7SPVQ7PRN) |
| Test USDC | [`CCHPCFJGVST7BBQA4O22W5Q4IHP3BVVL7URBMT2MC2T2Y7ZSQDXGOTL2`](https://stellar.expert/explorer/testnet/contract/CCHPCFJGVST7BBQA4O22W5Q4IHP3BVVL7URBMT2MC2T2Y7ZSQDXGOTL2) |

All 22 addresses, with the Blend stack and the vault adapters, are in `apps/web/lib/deployments.testnet.json` and listed on the Earn page.

The deploy workflow also runs the whole story onchain, and records each transaction:

| Step | Transaction |
| --- | --- |
| User deposits 1,000 USDC into Core | [`dcf3842c18f9`](https://stellar.expert/explorer/testnet/tx/dcf3842c18f9a203019dc8cc19b520e5948fcb865cd7e9ba50c336cc2af7ea4b) |
| Keeper moves 400 USDC into the pool | [`bb8bc5675696`](https://stellar.expert/explorer/testnet/tx/bb8bc5675696c970ff4c3f25268c8c3687a6c705a4b02b558d30a9658aebf28c) |
| The market is downgraded to B | [`6fd730288876`](https://stellar.expert/explorer/testnet/tx/6fd7302888767a1e02b3b89d6fbdf9b615828c0ba4c873a3597c583145ce8eb0) |
| Anyone exits the downgraded market | [`f4dbf6ff69a5`](https://stellar.expert/explorer/testnet/tx/f4dbf6ff69a5b490ab613b7f69267bbf4f747257d2d0fb7a17b54880f778bfd4) |
| User posts 1,000 tUSDY | [`278b75ae4c5b`](https://stellar.expert/explorer/testnet/tx/278b75ae4c5beb58135678d6b1e8bc0bf56b7cf150deb3d4693037f76b4ed526) |
| User borrows 800 USDC at the AA limit | [`86b32674883a`](https://stellar.expert/explorer/testnet/tx/86b32674883aecefcff0bcc66fd153199b06657a4d8bee321f1ca76d7d76184b) |
| tUSDY is downgraded to BBB | [`b80294ae123a`](https://stellar.expert/explorer/testnet/tx/b80294ae123a4499c716f90ae8ee890957b143f1e7aebfd97b2a5d86974e5b60) |
| Anyone liquidates part of the loan above the new line | [`d6c3239b294d`](https://stellar.expert/explorer/testnet/tx/d6c3239b294d9ead937ffdae2c078978629ab981290292d12276e786aab046fe) |

Full hashes for all 20 steps are in the same JSON file. Every grade the keeper publishes afterwards is an event on the ratings contract, shown on the board and each report.

## How to run

Requirements: Node 22, pnpm 10, Rust stable.

```bash
pnpm demo
```

That installs dependencies and starts the app at http://localhost:3000 with live mainnet ratings. No environment variables are needed. `STELLAR_MAINNET_RPC` optionally sets the RPC endpoint; otherwise the app tries several public endpoints in order.

## Tests

```bash
pnpm --filter web test        # 32 unit tests: methodology and allocation
pnpm --filter web typecheck
pnpm --filter web lint
cd contracts && cargo test    # 37 contract tests, including a round trip through a real Blend pool
pnpm --filter web exec playwright test   # end-to-end, against the live site
```

The end-to-end suite runs in GitHub Actions after every deploy and once a day. It checks the board, reports, Earn, Borrow, sign-in, redirects and the APIs on desktop and mobile, then runs the money flow with a virtual passkey: create an account, get test funds, post collateral, borrow and deposit.

## How it stays running

- **Keeper.** One round refreshes the test price feeds, publishes every grade in one `publish_batch`, rebalances each vault within its caps and exits any market below the floor. A GitHub Actions schedule calls `/api/keeper/run` every 30 minutes, and site traffic starts a round when the last one is over 35 minutes old.
- **No shared secret.** The run endpoint only starts a round when one is due, judged from the ratings contract, so a caller cannot add rounds. Every move a round makes is checked by the vault contracts.
- **Alerts.** If a round fails or the last one is over 75 minutes old, the workflow fails and opens a GitHub issue, then closes it when rounds recover.
- **Errors.** Browser and server errors are written to the Vercel log, tagged `[mercury]`.
- **Stale data.** If a protocol's reader fails, its markets keep their last good rating for up to 24 hours, marked Stale.

To run your own keeper: make a testnet keypair, set its secret as `KEEPER_SECRET` in Vercel, put its public key in `apps/web/lib/keeper.json`, and push. The deploy workflow hands the rater, keeper and admin roles to that key. The secret lives only in Vercel.

## Layout

```
apps/web                    Next.js 16 app, rater and APIs
  lib/rater/score.ts        the methodology, as pure functions
  lib/rater/blend.ts        reads Blend-family pools, oracles and backstops from mainnet
  lib/rater/others.ts       reads Peridot, Alula, Slender and BLNT V3
  lib/rater/protocols.ts    audits, incidents and age of each protocol, with sources
  lib/assets/               collateral asset profiles and their methodology
  lib/allocate.ts           the keeper's allocation rule
  lib/keeper/run.ts         one keeper round
  lib/history.ts            grade history, read from the ratings contract's events
  e2e/                      Playwright tests
contracts/
  mercury_ratings           onchain grade registry
  mercury_vault             vault with SEP-41 shares and grade-enforced rebalancing
  mercury_desk              USDC loans against tokenized assets, sized by grade
  price_guard               median of SEP-40 feeds with freshness and spread checks
  blend_adapter             supplies vault USDC to Blend v2 pools and forks
  mock_feed, test_usdc      testnet only
apps/web/scripts/deploy-testnet.ts   deploys the testnet stack and runs the demo flow
```

## Contracts

| Contract | Key functions |
| --- | --- |
| `mercury_ratings` | `publish`, `publish_batch`, `get`, `grade_of(market, max_age)`, `markets` |
| `mercury_vault` | `deposit`, `withdraw`, `rebalance(targets)`, `exit_market(market)`, `total_assets`, `allocations`, SEP-41 token functions |
| `mercury_desk` | `lend`, `redeem`, `post`, `unpost`, `borrow`, `repay`, `liquidate`, `position`, `ltv_of` |
| `price_guard` | `price(token)`, `feeds(token)`, `set_config(token, config)` |
| `blend_adapter` | `supply`, `withdraw`, `balance`, `market_supply` |

Amounts are i128 with 7 decimals. Grades are stored as numbers: 0 D, 1 CCC, 2 B, 3 BB, 4 BBB, 5 A, 6 AA, 7 AAA.

## Trust model

| Role | Can | Cannot |
| --- | --- | --- |
| Admin | Register adapters, set the rater, pause deposits | Send vault funds anywhere except a registered market |
| Rater | Publish grades | Touch vault or desk funds |
| Keeper | Propose allocations | Pick a market below the floor, break caps, or withdraw for itself |
| Anyone | Exit a downgraded or stale market, liquidate a loan above its line | Change targets or settings |

## Known limits

- There is one rater key, held by the keeper. That is a centralisation point; a production version would use several raters or a committee.
- Protocol records (audits, incidents) are reviewed by hand and versioned with the methodology, because onchain data cannot show them.
- Collateral concentration by depositor is not scored yet; it needs an event indexer.
- Vaults and the desk run on testnet, where the pool has little borrowing, so testnet vault yield is near zero. Each vault card shows what its floor pays on mainnet today.

## License

MIT
