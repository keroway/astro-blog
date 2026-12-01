// 日付のみの frontmatter は UTC 0 時の Date になる。表示側でタイムゾーンを
// UTC に固定し、ビルド環境の TZ に依らず暦日を保持する (issue #1096)。
export function formatDateEn(date: Date): string {
  return date.toLocaleDateString("en-us", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatDateJa(
  date: Date,
  options: Intl.DateTimeFormatOptions = {}
): string {
  return date.toLocaleDateString("ja-JP", { ...options, timeZone: "UTC" });
}
