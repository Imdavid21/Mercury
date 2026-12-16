# Mercury

Credit ratings for Stellar lending, used in two places: USDC vaults that only lend to markets that hold their grade, and a collateral desk that lends USDC against tokenized treasuries up to a limit their grade sets.

Mercury reads every USDC supply market in Blend's v2 and v2.1 reward zones on mainnet, plus the pools in Blend's official deployment list and the Templar Precept registry, scores each one from onchain data, and publishes a letter grade. Three vaults (Prime, Core, Yield) lend USDC through those markets. Each vault has a grade floor that its contract enforces: the keeper proposes allocations, and the vault rejects any market below the floor. When a held market is downgraded, anyone can pull the vault out of it.

Built for Stellar Hacks: Full Orbit.

## The collateral desk

Stellar holds over $3B of tokenized funds and bonds, and about $2M of it is used as lending collateral (RedStone, July 2026). The desk grades each asset (USDY, deJAAA, CETES, BENJI) with methodology v0.2: underlying credit, price integrity, redemption, and wrapper. `mercury_desk` lends USDC against posted collateral up to its guarded price times a loan-to-value read from the asset's onchain grade (AAA 90%, AA 85%, A 75%, BBB 60%, below BBB nothing). A downgrade lowers every limit at once, and anyone can liquidate a loan above its line at a 3% discount, half the debt per call. On testnet, faucet tokens stand in for the real assets and carry their grades. BENJI only moves between issuer-approved wallets, so it is graded but not accepted.

## What is finished and what is not

| Part | State |
| --- | --- |
| Ratings of live mainnet markets | Working. Read over public Soroban RPC every 10 minutes and served by the app and `/api/markets`. |
| Methodology v0.1 | Five of six factors scored. Concentration needs an event indexer and is not scored yet. Price Guard deviation is not yet part of the oracle factor on mainnet. |
| `mercury_vault`, `mercury_ratings`, `price_guard`, `blend_adapter`, `mock_feed`, `test_usdc` contracts | Written and tested, including a full round trip through a real Blend v2 pool in tests. |
| Testnet deployment | Run by the `Deploy testnet` workflow. Contract IDs and transaction hashes land in `apps/web/lib/deployments.testnet.json` and on the Vaults page. |
| Keeper and onchain rating publication | Built. `/api/keeper/run` refreshes the testnet feeds, publishes every grade to `mercury_ratings` in one `publish_batch`, rebalances each vault within its caps and exits markets below the floor. A GitHub Actions schedule calls it every 30 minutes. It runs once `KEEPER_SECRET` is set in the Vercel project and the contracts are handed to that key (see below). |
| Collateral desk | Working on testnet. Contract with 9 tests, deployed by the workflow with three graded test assets and a full borrow, downgrade and liquidation run. `/desk` lets anyone claim test assets, post, borrow, repay and lend. |
| Wallet and passkey sign-in | Working on testnet. Passkeys create a smart account through the Stellar smart account kit; Freighter, xBull, Lobstr and others connect through Stellar Wallets Kit. The Vaults page lets a signed-in account claim test USDC, deposit and withdraw. |

Testnet uses `test_usdc`, a faucet token that pays any address 1,000 test USDC once an hour, a Blend pool deployed by the workflow from Blend's published WASMs, and `mock_feed` contracts as price feeds. None of that touches mainnet.

## Turning on the keeper

1. Make a testnet keypair (Stellar Lab or `stellar keys generate`). It never needs real funds.
2. Add its secret to the Vercel project as `KEEPER_SECRET`, marked sensitive, for Production, and redeploy.
3. `GET /api/keeper` now shows the public key. Put it in `apps/web/lib/keeper.json` as `"public"` and push. The `Deploy testnet` workflow redeploys and hands the rater, keeper and admin roles to that key.

The secret lives only in Vercel. The repo holds only the public key.

## How to run

Requirements: Node 22, pnpm 10, Rust stable.

```bash
pnpm demo
```

That installs dependencies and starts the app at http://localhost:3000 with live mainnet ratings. No environment variables are required. `STELLAR_MAINNET_RPC` optionally sets the RPC endpoint; otherwise the app tries several public endpoints in order.

Tests:

```bash
pnpm test            # rater and allocation tests, then all contract tests
cd contracts && cargo test
```

## Layout

```
apps/web                 Next.js app, rater and API
  lib/rater/score.ts     the methodology, as pure functions
  lib/rater/blend.ts     reads Blend pools, oracles and backstops from mainnet
  lib/allocate.ts        the keeper's allocation rule
  lib/keeper/run.ts      one keeper round: feeds, grades, rebalances, exits
contracts/
  mercury_vault          vault, SEP-41 shares, grade-enforced rebalancing
  mercury_ratings        onchain grade registry
  price_guard            median of SEP-40 feeds with freshness and spread checks
  blend_adapter          supplies vault USDC to Blend v2 pools and forks
  mock_feed              admin-set SEP-40 feed for tests and testnet only
  test_usdc              testnet faucet token, also used for test asset stand-ins
  mercury_desk           USDC loans against tokenized assets, sized by grade
apps/web/scripts/deploy-testnet.ts  deploys the full testnet stack and runs the demo flow
```

## Contracts

| Contract | Key functions |
| --- | --- |
| `mercury_vault` | `deposit`, `withdraw`, `rebalance(targets)`, `exit_market(market)`, `total_assets`, `allocations`, SEP-41 token functions |
| `mercury_ratings` | `publish`, `publish_batch`, `get`, `grade_of(market, max_age)`, `markets` |
| `price_guard` | `price(token)`, `feeds(token)`, `set_config(token, config)` |
| `mercury_desk` | `lend`, `redeem`, `post`, `unpost`, `borrow`, `repay`, `liquidate`, `position`, `ltv_of` |
| `blend_adapter` | `supply`, `withdraw`, `balance`, `market_supply` |

Grades are stored as numbers: 0 D, 1 CCC, 2 B, 3 BB, 4 BBB, 5 A, 6 AA, 7 AAA.

## Trust model

| Role | Can | Cannot |
| --- | --- | --- |
| Admin | Register adapters, set the rater, pause deposits | Send vault funds anywhere except a registered market |
| Rater | Publish grades | Touch vault funds |
| Keeper | Propose allocations | Pick a market below the floor, break caps, or withdraw for itself |
| Anyone | Call `exit_market` on a downgraded or stale market | Change targets or settings |

There is one rater key today, held by the keeper. That is a known centralisation point.

## License

MIT
