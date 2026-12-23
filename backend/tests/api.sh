#!/bin/sh
set -eu
# Hono's Vite runtime loads the configured Worker entry. Isolate the test entry
# from the running development app and keep all fixtures in one transaction.
cd "$(dirname "$0")/.."
work=$(mktemp -d ./api-check.XXXXXX)
trap 'rm -rf "$work"' EXIT
ln -s ../node_modules "$work/node_modules"
ln -s ../.dev.vars "$work/.dev.vars"
cp package.json vite.config.ts "$work/"
sed 's|./src/index.ts|../tests/api.ts|' cloudflare.config.ts > "$work/cloudflare.config.ts"
(cd "$work" && ../node_modules/.bin/hono request / --plain) > "$work/result" || { cat "$work/result"; exit 1; }
cat "$work/result"
grep -qF 'API checks passed and fixtures rolled back' "$work/result"
