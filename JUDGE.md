# For judges

Two commands. Nothing to configure.

```bash
pnpm install
pnpm judge    # about a minute: recomputes the ratings, then checks the testnet deployment
pnpm demo     # the app at http://localhost:3000
```

`pnpm judge` exits 1 if the chain contradicts anything. Without network access it still checks the ratings and says what it skipped.

## By judging criterion

| Criterion | What Mercury does | Where to see it |
| --- | --- | --- |
| Working product | Grades 13 mainnet USDC markets live. Testnet vaults and a borrow desk act on the grades. | [Live site](https://mercury-ten-brown.vercel.app), [`/api/markets`](https://mercury-ten-brown.vercel.app/api/markets), and the eight story transactions in the README |
| Innovation | The grade is enforced by contracts. A vault cannot lend below its floor, and a cut lowers a loan's limit in the same ledger. | `contracts/mercury_vault`, `contracts/mercury_desk`, exit [`ea5a284fed25`](https://stellar.expert/explorer/testnet/tx/ea5a284fed250ac74078b754fe02db0125403e9e51aa275d28d7863645606254) |
| Market fit | Covers 7 lending protocols on Stellar and checks each market against seven areas of SDF's DeFi security standards. Other contracts and apps can use the grade. | [Methodology](https://mercury-ten-brown.vercel.app/docs/methodology), `examples/grade_gate`, [`/api/markets`](https://mercury-ten-brown.vercel.app/api/markets) |
| Code quality | 66 contract tests, a scorer made of pure functions, browser tests that move testnet money, and CI that rebuilds each WASM and compares hashes. | `contracts/*/src/test.rs`, `apps/web/lib/rater/score.ts`, `apps/web/e2e`, `.github/workflows` |

## Five minutes in the app

1. **Home.** Thirteen mainnet markets rated, and the board shows the ones that take a deposit now. Press **Supply** to see the mainnet panel (it needs a wallet to go further). Open **Fixed v2.1**. The report shows what would raise the grade, the SDF standards check, where every collateral price comes from and who can change the pool.
2. **Borrow, before signing in.** In "Plan a loan", pick a lower grade. The limit and liquidation line drop under a loan that was safe.
3. **Borrow, for real.** Press **Continue with a passkey** or **Start with a demo account**, then **Get test funds**. Add 100 tUSDY, borrow 10 USDC, repay 5. Each step links to its transaction. No wallet needed.
4. **Earn.** Deposit into Core, then withdraw. The card says what the vault is doing with the money and why.
5. **Docs, Stats.** Use of the testnet contracts by the minute, with our own bots counted apart.
6. **Docs, Methodology.** Every factor, cap and rule behind a grade.

## Claims and where to check them

| Claim | Check |
| --- | --- |
| A vault cannot lend below its floor | `contracts/mercury_vault/src/test.rs`; exit transaction [`ea5a284fed25`](https://stellar.expert/explorer/testnet/tx/ea5a284fed250ac74078b754fe02db0125403e9e51aa275d28d7863645606254) |
| A downgrade makes a safe loan liquidatable | liquidation transaction [`392e9fb7e340`](https://stellar.expert/explorer/testnet/tx/392e9fb7e3404b30e488925b6af2e02bbfac027862b0d04177498b631715a546) |
| A cut is instant, a raise waits | `contracts/mercury_ratings/src/test.rs`; `upgrade_delay()` read by `pnpm judge` |
| Ratings are reproducible | `pnpm judge --offline` rehashes and rescores the committed inputs |
| The thin-market rule caps a market at B | `apps/web/lib/rater/replay.test.ts`, 108 cases |
| Deployed code is this code | `scripts/verify-wasm.sh` in CI; hashes read from chain by `pnpm judge` |
| Other contracts can use a grade | `examples/grade_gate` |

## What to hold against it

It is on testnet, unaudited, and one key signs every grade. Testnet prices are mocked. The README has the full table under "What is real and what is not".
