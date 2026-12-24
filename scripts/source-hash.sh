#!/usr/bin/env bash
# One hash for everything a testnet deployment is built from: the contract sources, their lockfile and
# toolchain, the deploy script and the asset profiles it grades. Tests and their snapshots are left out,
# because they do not change what is deployed.
set -euo pipefail
cd "$(dirname "$0")/.."
git ls-files -s -- \
  contracts \
  ':!contracts/*/test_snapshots' \
  ':!contracts/*/src/test.rs' \
  apps/web/scripts/deploy-testnet.ts \
  apps/web/lib/assets \
  apps/web/lib/keeper.json \
  | sha256sum | cut -c1-16
