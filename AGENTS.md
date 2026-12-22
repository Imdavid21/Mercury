# AGENTS.md

## How to run

```bash
pnpm demo
```

Starts the web app at http://localhost:3000 against Stellar mainnet data. No environment variables are needed. Optional: `STELLAR_MAINNET_RPC`.

## How to test

```bash
pnpm --filter web test      # vitest: methodology and allocation
pnpm --filter web typecheck && pnpm --filter web lint
cd contracts && cargo test  # Soroban contracts, including a Blend pool round trip
pnpm --filter web exec playwright test   # end-to-end against the live site (E2E_BASE_URL to change it)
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
- Keeper round: `apps/web/lib/keeper/run.ts`, exposed at `/api/keeper/run`, which only starts a round when one is due.
- Numbers and grades are rendered on the server. Do not animate a figure up from zero; a rating must be right before any script runs.
- No small labels above headings (eyebrows) anywhere in the UI.
- `apps/web/components/reactbits` holds components copied from React Bits (LiquidChrome, Counter) with their licence. Do not restyle them in place; wrap them.
- Token logos that an issuer does not publish in a stellar.toml live in `apps/web/public/tokens` and are listed in `lib/token-icons.ts`.
