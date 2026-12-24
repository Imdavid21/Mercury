# AGENTS.md

## How to run

```bash
pnpm demo     # http://localhost:3000, no environment variables
pnpm judge    # checks every claim in the README against testnet; --offline for the part that needs no network
```

`MERCURY_OFFLINE=1` makes the app use the committed mainnet read. `STELLAR_MAINNET_RPC` sets the RPC endpoint.

## How to test

```bash
pnpm --filter web test
pnpm --filter web typecheck && pnpm --filter web lint
cd contracts && cargo test
cd examples/grade_gate && cargo test
pnpm --filter web exec playwright test   # builds this checkout first; E2E_BASE_URL tests a deployed site instead
```

## Where things are

- Methodology: `apps/web/lib/rater/score.ts`. Change weights or caps there and update `METHODOLOGY_VERSION` in `types.ts`.
- Mainnet and testnet reads: `apps/web/lib/rater/read.ts` (Blend family) and `others.ts`. `enrich.ts` reads oracles, admins and DEX depth; `oracles.ts` interprets them with no network. `blend.ts` is only the cache.
- `apps/web/lib/snapshot.mainnet.json` is written by `.github/workflows/snapshot.yml`. Do not edit it.
- Live routes: `apps/web/lib/routes.ts` simulates a deposit into each open mainnet market. `lib/execute.ts` builds, simulates and forwards the visitor's signed call. The server holds no mainnet key; keep it that way.
- Keeper allocation rule: `apps/web/lib/allocate.ts`. Tier settings must match the vault contract configs in `apps/web/scripts/deploy-testnet.ts`.
- Contracts: `contracts/*/src/lib.rs`, each with a `test.rs`.
- Testnet addresses: `apps/web/lib/deployments.testnet.json`, written by `.github/workflows/deploy-testnet.yml`.

## Conventions

- Amounts in contracts are i128 with 7 decimals.
- Grades are u32: 0 D up to 7 AAA.
- No secrets in the repo. The testnet deploy creates fresh, faucet-funded keys on every run. The keeper secret lives only in Vercel as `KEEPER_SECRET`; the repo holds its public key in `apps/web/lib/keeper.json`.
- Keeper round: `apps/web/lib/keeper/round.ts`, run by `/api/keeper/run` or `pnpm --filter web keeper`. Both only start a round when one is due.
- Changing a contract redeploys testnet on push. README and JUDGE.md quote addresses and hashes, so update them after a redeploy.
- Numbers and grades are rendered on the server. Do not animate a figure up from zero; a rating must be right before any script runs.
- No small labels above headings (eyebrows) anywhere in the UI.
- Token logos that an issuer does not publish in a stellar.toml live in `apps/web/public/tokens` and are listed in `lib/token-icons.ts`.
