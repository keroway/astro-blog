/**
 * vercel.json の配信ルールを Workers Static Assets の `_redirects` / `_headers` に変換する (#1262)。
 * 正本は vercel.json のまま。変換できない記法は黙って落とさず例外にする。
 * `node --experimental-strip-types` で読み込むため、型消去できない構文を足さないこと。
 */
export type VercelRules = {
  redirects: { source: string; destination: string; permanent?: boolean }[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
};

// https://developers.cloudflare.com/workers/static-assets/redirects/
const MAX_STATIC_REDIRECTS = 2000;
const MAX_DYNAMIC_REDIRECTS = 100;
const MAX_REDIRECT_LENGTH = 1000;
// https://developers.cloudflare.com/workers/static-assets/headers/
const MAX_HEADER_RULES = 100;
const MAX_HEADER_LENGTH = 2000;

/** path-to-regexp の source を、Cloudflare のパターンに変換する。 */
function toPatterns(source: string): string[] {
  if (source === "/(.*)") return ["/*"];
  // `/admin/:path*` は 0 個以上の階層に一致するので、`/admin` 自身も要る。
  const wildcard = source.match(/^(\/[\w/-]+)\/:path\*$/);
  if (wildcard) return [wildcard[1] as string, `${wildcard[1]}/*`];

  // エスケープされた括弧は文字そのもの。それ以外の記号はパターンなので扱わない。
  const literal = source.replace(/\\([()])/g, "$1");
  if (
    /[()]/.test(source.replace(/\\[()]/g, "")) ||
    /[:*?+{}\\\s]/.test(literal)
  ) {
    throw new Error(`変換できない source: ${source}`);
  }
  return [literal];
}

/** `has` や `statusCode` のような未対応の属性を、条件を落としたまま変換しない。 */
function assertKeys(rule: object, allowed: string[]): void {
  const unknown = Object.keys(rule).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new Error(
      `変換できない属性: ${unknown.join(", ")} (${JSON.stringify(rule)})`
    );
  }
}

export function toRedirects({ redirects }: VercelRules): string {
  for (const rule of redirects) {
    assertKeys(rule, ["source", "destination", "permanent"]);
  }
  const rules = redirects.flatMap(({ source, destination, permanent }) =>
    toPatterns(source).map(
      (pattern) => `${pattern} ${destination} ${permanent ? 308 : 307}`
    )
  );
  const isDynamic = (rule: string) => rule.split(" ")[0]?.includes("*");
  const dynamic = rules.filter(isDynamic);
  const fixed = rules.filter((rule) => !isDynamic(rule));

  if (
    fixed.length > MAX_STATIC_REDIRECTS ||
    dynamic.length > MAX_DYNAMIC_REDIRECTS
  ) {
    throw new Error(
      `_redirects の上限を超えた: 固定 ${fixed.length} 件、動的 ${dynamic.length} 件`
    );
  }
  const long = rules.find((rule) => rule.length > MAX_REDIRECT_LENGTH);
  if (long) throw new Error(`_redirects の行が長すぎる: ${long}`);

  // 固定の転送を先に書く (Cloudflare の指定)。
  return `${[...fixed, ...dynamic].join("\n")}\n`;
}

/** Vercel が vercel.json の外で付けるヘッダー。同じ配信結果にするために補う。 */
const PLATFORM_HEADERS: VercelRules["headers"] = [
  {
    source: "/(.*)",
    headers: [{ key: "Strict-Transport-Security", value: "max-age=63072000" }],
  },
  {
    source: "/_astro/:path*",
    headers: [
      { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
    ],
  },
];

/**
 * @param noindex 比較環境を検索結果に載せないため、全 URL に noindex を付ける。
 */
export function toHeaders(
  { headers }: VercelRules,
  { noindex }: { noindex: boolean }
): string {
  for (const rule of headers) assertKeys(rule, ["source", "headers"]);
  const rules = new Map<string, Map<string, string>>();
  const sources = [
    ...headers,
    ...PLATFORM_HEADERS,
    ...(noindex
      ? [
          {
            source: "/(.*)",
            headers: [{ key: "X-Robots-Tag", value: "noindex" }],
          },
        ]
      : []),
  ];
  for (const { source, headers: entries } of sources) {
    for (const pattern of toPatterns(source)) {
      const rule = rules.get(pattern) ?? new Map<string, string>();
      for (const { key, value } of entries) rule.set(key, value);
      rules.set(pattern, rule);
    }
  }
  if (rules.size > MAX_HEADER_RULES) {
    throw new Error(`_headers の上限を超えた: ${rules.size} 件`);
  }

  const common = rules.get("/*");
  const lines = [...rules].flatMap(([pattern, rule]) => [
    pattern,
    // 複数のルールに一致すると値が連結される。個別の値で置き換えるため先に外す。
    ...[...rule.keys()]
      .filter((key) => pattern !== "/*" && common?.has(key))
      .map((key) => `  ! ${key}`),
    ...[...rule].map(([key, value]) => `  ${key}: ${value}`),
  ]);
  const long = lines.find((line) => line.length > MAX_HEADER_LENGTH);
  if (long) throw new Error(`_headers の行が長すぎる: ${long.slice(0, 80)}`);
  return `${lines.join("\n")}\n`;
}

/** 比較環境の CMS が使うブランチ。作らないこと。無ければ CMS は読み込みに失敗し、保存できない。 */
export const COMPARE_CMS_BRANCH = "cloudflare-compare-no-write";

/** CMS の保存先を本番の main から外す。 */
export function isolateCmsConfig(config: string): string {
  const matches = config.match(/^ {2}branch: main$/gm);
  if (matches?.length !== 1) {
    throw new Error("public/admin/config.yml の backend.branch を特定できない");
  }
  return config.replace(
    /^ {2}branch: main$/m,
    `  branch: ${COMPARE_CMS_BRANCH}`
  );
}
