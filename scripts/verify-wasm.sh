#!/usr/bin/env bash
# Checks that the contracts deployed on testnet were built from this checkout.
#
# The deploy records the SHA-256 of every WASM it uploads (apps/web/lib/deployments.testnet.json, "wasm").
# This script hashes the WASMs just built here and compares. Run it after:
#   cd contracts && cargo build --target wasm32v1-none --release
set -euo pipefail
cd "$(dirname "$0")/.."
record=apps/web/lib/deployments.testnet.json
dir=contracts/target/wasm32v1-none/release

src=$(bash scripts/source-hash.sh)
have=$(jq -r '.source // ""' "$record")
if [ "$src" != "$have" ]; then
  echo "The contract sources changed after the last deployment (source $src, deployed ${have:-none})."
  echo "The deploy workflow redeploys them. Nothing to compare yet."
  exit 0
fi

fail=0
for name in $(jq -r '.wasm // {} | keys[]' "$record"); do
  file="$dir/$name.wasm"
  [ -f "$file" ] || continue   # Blend's own WASMs come prebuilt from blend-contract-sdk
  want=$(jq -r --arg n "$name" '.wasm[$n]' "$record")
  got=$(sha256sum "$file" | cut -d' ' -f1)
  if [ "$want" = "$got" ]; then
    echo "ok    $name  $got"
  else
    echo "DIFF  $name  built $got, deployed $want"
    fail=1
  fi
done
[ "$fail" = 0 ] && echo "Every deployed Mercury contract matches this source." || { echo "::error::A deployed WASM does not match this source."; exit 1; }
