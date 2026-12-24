# For judges

Two commands. Nothing to configure.

```bash
pnpm install
pnpm judge    # about a minute: recomputes the ratings, then checks the testnet deployment
pnpm demo     # the app at http://localhost:3000
```

`pnpm judge` exits 1 if the chain contradicts anything. Without network access it still checks the ratings and says what it skipped.

## Five minutes in the app

1. **Home.** Thirteen mainnet markets rated, and the board shows the ones that take a deposit now. Press **Supply** to see the mainnet panel (it needs a wallet to go further). Open **Fixed v2.1**. The report shows what would raise the grade, the SDF standards check, where every collateral price comes from and who can change the pool.
2. **Borrow, before signing in.** In "Plan a loan", pick a lower grade. The limit and liquidation line drop under a loan that was safe.
3. **Borrow, for real.** Press **Continue with a passkey** or **Start with a demo account**, then **Get test funds**. Add 100 tUSDY, borrow 10 USDC, repay 5. Each step links to its transaction. No wallet needed.
4. **Earn.** Deposit into Core, then withdraw. The card says what the vault is doing with the money and why.
5. **Docs, Methodology.** Scroll to "YieldBlox, the day before".

## Claims and where to check them

| Claim | Check |
| --- | --- |
| A vault cannot lend below its floor | `contracts/mercury_vault/src/test.rs`; exit transaction [`c018f7a12253`](https://stellar.expert/explorer/testnet/tx/c018f7a12253d7d300c855194c107f287b95282e86fc56670c8c3df1f3536271) |
| A downgrade makes a safe loan liquidatable | liquidation transaction [`9aa709346dc5`](https://stellar.expert/explorer/testnet/tx/9aa709346dc558de001db11e55582b399a4b18ec4de811f9f6cb28dd591b9c6c) |
| A cut is instant, a raise waits | `contracts/mercury_ratings/src/test.rs`; `upgrade_delay()` read by `pnpm judge` |
| Ratings are reproducible | `pnpm judge --offline` rehashes and rescores the committed inputs |
| The thin-market rule holds YieldBlox at B | `apps/web/lib/rater/replay.test.ts`, 108 cases |
| Deployed code is this code | `scripts/verify-wasm.sh` in CI; hashes read from chain by `pnpm judge` |
| Other contracts can use a grade | `examples/grade_gate` |

## What to hold against it

It is on testnet, unaudited, and one key signs every grade. Testnet prices are mocked. The README has the full table under "What is real and what is not".
