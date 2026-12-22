import { describe, expect, it } from "vitest";
import { DEFAULT_EMPLOYEES, DEFAULT_PARAMS } from "@/lib/senpaie/constants";
import { calculerPaie, getAnciennete, getTauxAnciennete } from "@/lib/senpaie/payroll";

describe("Ancienneté révolue — correction décembre 2026", () => {
  it.each([
    ["2009-01-01", 2026, 11, 17, 0.17],
    ["2009-01-01", 2027, 0, 18, 0.18],
    ["2009-06-01", 2026, 4, 16, 0.16],
    ["2009-06-01", 2026, 5, 17, 0.17],
    ["2025-03-01", 2026, 11, 1, 0],
  ])("entrée %s, période %i/%i : %i ans, taux %s", (entree, annee, mois, ans, taux) => {
    const anc = getAnciennete(entree, new Date(annee, mois + 1, 0));
    expect(anc).toBe(ans);
    expect(getTauxAnciennete(anc)).toBe(taux);
  });

  it("applique exactement 2 % à deux ans et aucun taux avant", () => {
    expect(getTauxAnciennete(0)).toBe(0);
    expect(getTauxAnciennete(1)).toBe(0);
    expect(getTauxAnciennete(2)).toBe(0.02);
  });

  it("KAMANO001 : prime arrondie avant brut et montants attendus de décembre", () => {
    const r = calculerPaie(DEFAULT_EMPLOYEES[0], DEFAULT_PARAMS, new Date(2026, 11, 31));
    expect(r.anc).toBe(17);
    expect(r.ancRate).toBe(0.17);
    expect(r.primeAnc).toBe(13233);
    expect(r.brut).toBe(111177);
    expect(Math.round(r.ipresRG_s)).toBe(6226);
    expect(Math.round(r.totalRet)).toBe(7026);
    expect(Math.round(r.net)).toBe(130151);
    expect(Math.round(r.cfce)).toBe(3335);
    expect(Math.round(r.ipresRG_p)).toBe(9339);
    expect(r.chargesPat).toBe(17714);
  });

  it("KAMANO002 : total patronal = 5851 + 16382 + 4410 + 630", () => {
    const r = calculerPaie(DEFAULT_EMPLOYEES[1], DEFAULT_PARAMS, new Date(2026, 11, 31));
    expect(r.anc).toBe(17);
    expect(r.primeAnc).toBe(19377);
    expect([r.cfce, r.ipresRG_p, r.css_af, r.css_at].map(Math.round)).toEqual([5851, 16382, 4410, 630]);
    expect(r.chargesPat).toBe(27273);
    expect(r.chargesPat).toBe([r.cfce, r.ipresRG_p, r.ipresRC_p, r.css_af, r.css_at, r.ipm_p].reduce((s, v) => s + Math.round(v), 0));
  });
});
describe("Prime d'ancienneté sans plafond (règle client)", () => {
  it("2 ans → 2 %, 10 ans → 10 %, 25 ans → 25 %, 35 ans → 35 %", async () => {
    const { getTauxAnciennete } = await import("@/lib/senpaie/payroll");
    expect(getTauxAnciennete(1)).toBe(0);
    expect(getTauxAnciennete(2)).toBe(0.02);
    expect(getTauxAnciennete(10)).toBe(0.1);
    expect(getTauxAnciennete(25)).toBe(0.25);
    expect(getTauxAnciennete(35)).toBe(0.35);
  });
});
