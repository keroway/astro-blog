#!/usr/bin/env bash
# 配信済みの環境を検査する (#1263)。使い方: pnpm run test:delivery <base URL>
set -uo pipefail

base="${1:?使い方: pnpm run test:delivery <base URL>}"
base="${base%/}"
failed=0

echo "== 旧記事 URL"
node --experimental-strip-types scripts/check-redirects.ts "$base" || failed=1
echo "== HTTP"
hurl --test --continue-on-error --variable "base=$base" tests/delivery/http.hurl || failed=1
echo "== ブラウザ"
playwright install chromium firefox || failed=1
DELIVERY_BASE_URL="$base" playwright test --config playwright.delivery.config.ts || failed=1

exit "$failed"
