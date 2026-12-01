import { describe, expect, it } from "vitest";
import { normalizeLlmsDescription } from "./llms-description";

describe("normalizeLlmsDescription", () => {
  it("空行を含む概要を 1 行に畳む", () => {
    expect(normalizeLlmsDescription("1行目\n\n2行目")).toBe("1行目 2行目");
  });

  it("CRLF と前後の空白を正規化する", () => {
    expect(normalizeLlmsDescription("  a\r\nb  ")).toBe("a b");
  });

  it("空・空白のみ・未定義は undefined", () => {
    expect(normalizeLlmsDescription(undefined)).toBeUndefined();
    expect(normalizeLlmsDescription(" \n\n ")).toBeUndefined();
  });
});
