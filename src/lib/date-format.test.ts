import { afterEach, describe, expect, it } from "vitest";
import { formatDateEn, formatDateJa } from "./date-format";

const originalTz = process.env.TZ;

afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe("date-format", () => {
  const date = new Date("2018-03-22");
  for (const tz of ["UTC", "America/Los_Angeles", "Asia/Tokyo"]) {
    it(`TZ=${tz} でも同じ暦日を表示する`, () => {
      process.env.TZ = tz;
      expect(formatDateEn(date)).toBe("Mar 22, 2018");
      expect(formatDateJa(date)).toBe("2018/3/22");
      expect(
        formatDateJa(date, { year: "numeric", month: "short", day: "numeric" })
      ).toBe("2018年3月22日");
    });
  }
});
