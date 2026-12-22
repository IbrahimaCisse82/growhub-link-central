import { describe, it, expect } from "vitest";
import { regionKey, regionColumns, readTargets } from "./regionalTargets";

describe("regionalTargets", () => {
  it("normalise les noms de zones (compatible anciennes clés)", () => {
    expect(regionKey("Kédougou")).toBe("kedougou");
    expect(regionKey(" Saint Louis ")).toBe("saint_louis");
  });
  it("colonnes = zones du projet, sans doublon", () => {
    expect(regionColumns(["Kédougou", "kedougou", "Tambacounda"]).map((c) => c.label)).toEqual(["Kédougou", "Tambacounda"]);
  });
  it("à défaut de zones, reprend les clés existantes", () => {
    expect(regionColumns([], [{ kolda: 3 }]).map((c) => c.key)).toEqual(["kolda"]);
  });
  it("lit des cibles hétérogènes", () => {
    expect(readTargets({ Kédougou: "120", x: "abc" })).toEqual({ kedougou: 120 });
  });
});
