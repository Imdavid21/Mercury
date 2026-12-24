#!/usr/bin/env bash
# The bots' account list and the testnet totals live on the "stats" branch, one commit that is replaced each time.
#   fetch    start from the list of bot accounts published so far
#   publish  count again from the chain, and publish the list and the totals
set -euo pipefail
cd "$(dirname "$0")/.."
lib=apps/web/lib
now=$(jq -r .deployedAt $lib/deployments.testnet.json)

if [ "$1" = fetch ]; then
  git fetch -q --depth 1 origin stats 2>/dev/null || { echo "Nothing published yet."; exit 0; }
  for f in simulated stats; do
    git show "FETCH_HEAD:$f.testnet.json" > "/tmp/$f.json"
    # Files about earlier contracts are of no use.
    [ "$(jq -r .deployedAt "/tmp/$f.json")" = "$now" ] || continue
    if [ "$f" = simulated ]; then
      jq -s '.[0] + {accounts: ([.[].accounts] | add | unique)}' $lib/$f.testnet.json "/tmp/$f.json" > /tmp/both.json
      [ "$(jq -r .deployedAt $lib/$f.testnet.json)" = "$now" ] && mv /tmp/both.json $lib/$f.testnet.json || cp "/tmp/$f.json" $lib/$f.testnet.json
    else
      cp "/tmp/$f.json" $lib/$f.testnet.json
    fi
  done
  exit 0
fi

pnpm --filter web stats | tail -n 40 | head -n 12
dir=$(mktemp -d)
mkdir -p "$dir/apps/web"
cp $lib/stats.testnet.json $lib/simulated.testnet.json "$dir/"
echo '{ "git": { "deploymentEnabled": false } }' | tee "$dir/vercel.json" > "$dir/apps/web/vercel.json"
echo "Written by .github/workflows/bots.yml. Counted from the testnet contracts' own events. The accounts listed are Mercury's bots, not people." > "$dir/README.md"
export GIT_INDEX_FILE="$dir/.index"
git --work-tree="$dir" add -A -- . ':!.index' ':!.index.lock'
tree=$(git write-tree)
commit=$(git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit-tree "$tree" -m "Testnet totals $(date -u +%Y-%m-%dT%H:%MZ)")
unset GIT_INDEX_FILE
git push -q --force origin "$commit:refs/heads/stats"
rm -rf "$dir"
