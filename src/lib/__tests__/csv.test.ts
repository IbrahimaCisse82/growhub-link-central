import { describe, expect, it } from "vitest";
import { sansFormule } from "../csv";

describe("Export CSV", () => {
  it("neutralise les formules", () => {
    for (const v of ['=HYPERLINK("x")', "+cmd|' /C calc'!A0", "-2+3+cmd", "@SUM(1)", "  =1+1", "\t=1"]) {
      expect(sansFormule(v)).toBe(`'${v}`);
    }
  });
  it("laisse nombres, téléphones et textes intacts", () => {
    for (const v of ["-1500", "-1 000,50", "+221 77 123 45 67", "Awa Diop", "a=b", ""]) expect(sansFormule(v)).toBe(v);
  });
});
