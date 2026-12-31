# 配信先に依存しない HTTP の検査 (#1263)。旧記事 URL は scripts/check-redirects.ts が検査する。
# 使い方: pnpm run test:delivery <base URL>

# --- 正規ホストと HTML ---
GET {{base}}/
HTTP 200
[Asserts]
header "Content-Type" startsWith "text/html"
header "Cache-Control" == "public, max-age=0, must-revalidate"
header "X-Frame-Options" == "SAMEORIGIN"
header "X-Content-Type-Options" == "nosniff"
header "Referrer-Policy" == "strict-origin-when-cross-origin"
header "Permissions-Policy" == "camera=(), microphone=(), geolocation=()"
header "Strict-Transport-Security" contains "max-age=63072000"
header "Content-Security-Policy" contains "script-src 'self' 'wasm-unsafe-eval';"
header "Content-Security-Policy" contains "frame-ancestors 'self'"
xpath "string(//link[@rel='canonical']/@href)" == "https://www.keroway.com/"
xpath "string(//meta[@property='og:url']/@content)" == "https://www.keroway.com/"
[Captures]
stylesheet: xpath "string(//link[@rel='stylesheet'][1]/@href)"

# --- ハッシュ付き資産の長期キャッシュ ---
GET {{base}}{{stylesheet}}
HTTP 200
[Asserts]
header "Content-Type" startsWith "text/css"
header "Cache-Control" == "public, max-age=31536000, immutable"

# --- 記事と OG 画像 ---
GET {{base}}/blog/rust-on-codeanywhere/
HTTP 200
[Asserts]
xpath "string(//link[@rel='canonical']/@href)" == "https://www.keroway.com/blog/rust-on-codeanywhere/"
xpath "string(//meta[@property='og:image']/@content)" == "https://www.keroway.com/og/rust-on-codeanywhere.png"

GET {{base}}/og/rust-on-codeanywhere.png
HTTP 200
[Asserts]
header "Content-Type" == "image/png"
bytes count > 1000

# --- 日本語とスペースを含む URL ---
GET {{base}}/blog/tags/%E8%AA%AD%E6%9B%B8/
HTTP 200

GET {{base}}/blog/tags/High%20Sierra/
HTTP 200

# --- RSS 3 種。guid は、記事が正規ホストの URL、Works が slug ---
GET {{base}}/rss.xml
HTTP 200
[Asserts]
header "Content-Type" contains "xml"
xpath "string(//channel/link)" == "https://www.keroway.com/"
xpath "count(//item)" > 0
xpath "count(//item[not(starts-with(guid, 'https://www.keroway.com/blog/'))])" == 0
xpath "count(//item[guid != link])" == 0

GET {{base}}/feed.xml
HTTP 200
[Asserts]
xpath "count(//item[starts-with(guid, 'https://www.keroway.com/blog/')])" > 0
xpath "count(//item[starts-with(guid, 'works:')])" > 0
xpath "count(//item[not(starts-with(guid, 'https://www.keroway.com/blog/')) and not(starts-with(guid, 'works:'))])" == 0

GET {{base}}/works/rss.xml
HTTP 200
[Asserts]
xpath "count(//item[guid/@isPermaLink='false'])" > 0
xpath "count(//item[contains(guid, '/')])" == 0

# --- サイトマップと robots.txt ---
GET {{base}}/sitemap-index.xml
HTTP 200
[Asserts]
xpath "string(//*[local-name()='loc'])" == "https://www.keroway.com/sitemap-0.xml"

GET {{base}}/sitemap-0.xml
HTTP 200
[Asserts]
xpath "count(//*[local-name()='loc'])" > 50
xpath "count(//*[local-name()='loc'][not(starts-with(., 'https://www.keroway.com/'))])" == 0
xpath "count(//*[local-name()='loc'][contains(., '/admin')])" == 0

GET {{base}}/robots.txt
HTTP 200
[Asserts]
header "Content-Type" startsWith "text/plain"
body contains "Sitemap: https://www.keroway.com/sitemap-index.xml"

GET {{base}}/.well-known/security.txt
HTTP 200

# --- 固定の転送 ---
GET {{base}}/favicon.ico
HTTP 308
[Asserts]
header "Location" matches "^(https://[^/]+)?/favicon\\.svg$"

GET {{base}}/keystatic
HTTP 308
[Asserts]
header "Location" matches "^(https://[^/]+)?/admin$"

GET {{base}}/keystatic/collection/blog
HTTP 308
[Asserts]
header "Location" matches "^(https://[^/]+)?/admin$"

# --- 末尾スラッシュなしでも、最終的に同じページが開く ---
GET {{base}}/blog
[Options]
location: true
HTTP 200
[Asserts]
xpath "string(//link[@rel='canonical']/@href)" == "https://www.keroway.com/blog/"

# --- 404 ---
GET {{base}}/no-such-page/
HTTP 404
[Asserts]
header "Content-Type" startsWith "text/html"
body contains "道なし"

GET {{base}}/api/trigger-build
HTTP 404

# --- 管理画面。検索に載せない ---
GET {{base}}/admin
[Options]
location: true
HTTP 200
[Asserts]
header "X-Robots-Tag" == "noindex, nofollow"
xpath "string(//meta[@name='robots']/@content)" == "noindex, nofollow"

GET {{base}}/admin/config.yml
HTTP 200
[Asserts]
header "X-Robots-Tag" == "noindex, nofollow"

# --- 公開しないファイル ---
GET {{base}}/_headers
HTTP 404

GET {{base}}/_redirects
HTTP 404

GET {{base}}/vercel.json
HTTP 404
