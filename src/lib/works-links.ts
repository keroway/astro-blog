// lpUrl と repoUrl が同じ作品は、リポジトリへのリンク 1 本として扱う (#1339)。
export function isRepoOnly(lpUrl: string, repoUrl?: string): boolean {
  return lpUrl === repoUrl;
}
