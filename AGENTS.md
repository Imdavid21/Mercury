# AGENTS.md

## How to run

```bash
pnpm demo
```

Starts the web app at http://localhost:3000 against Stellar mainnet data. No environment variables are needed. Optional: `STELLAR_MAINNET_RPC`.

## How to test

```bash
pnpm --filter web test      # vitest: methodology and allocation
cd contracts && cargo test  # Soroban contracts, including a Blend pool round trip
```

## Where things are

- Methodology: `apps/web/lib/rater/score.ts`. Change weights or caps there and update `METHODOLOGY_VERSION` in `types.ts`.
- Mainnet reads: `apps/web/lib/rater/blend.ts`.
- Keeper allocation rule: `apps/web/lib/allocate.ts`. Tier settings must match the vault contract configs in `apps/web/scripts/deploy-testnet.ts`.
- Contracts: `contracts/*/src/lib.rs`, each with a `test.rs`.
- Testnet addresses: `apps/web/lib/deployments.testnet.json`, written by `.github/workflows/deploy-testnet.yml`.

## Conventions

- Amounts in contracts are i128 with 7 decimals.
- Grades are u32: 0 D up to 7 AAA.
- No secrets in the repo. The testnet deploy creates fresh, faucet-funded keys on every run. The keeper secret lives only in Vercel as `KEEPER_SECRET`; the repo holds its public key in `apps/web/lib/keeper.json`.
- Keeper round: `apps/web/lib/keeper/run.ts`, exposed at `/api/keeper/run`.
