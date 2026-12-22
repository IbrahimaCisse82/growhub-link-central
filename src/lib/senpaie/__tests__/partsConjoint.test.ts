import { describe, it, expect } from "vitest";
import { calculerPaie, calculerIRAnnuel, baremeIR, getPartsIR } from "@/lib/senpaie/payroll";
import { DEFAULT_PARAMS, EMPTY_EMPLOYEE } from "@/lib/senpaie/constants";

describe("Conjoint sans revenus (CGI art. 174 §3)", () => {
  it("+0,5 part pour un(e) marié(e) seulement, plafond 5", () => {
    expect(getPartsIR("Marié(e)", 1)).toBe(2);
    expect(getPartsIR("Marié(e)", 1, true)).toBe(2.5);
    expect(getPartsIR("Marié(e)", 0, true)).toBe(2);
    expect(getPartsIR("Marié(e)", 10, true)).toBe(5);
    expect(getPartsIR("Célibataire", 1, true)).toBe(1.5);
    expect(getPartsIR("Veuf(ve)", 2, true)).toBe(2.5);
  });

  it("sans la case, le calcul existant est inchangé", () => {
    const emp = { ...EMPTY_EMPLOYEE, salaireBase: 300000, sursalaire: 50000, enfants: 2, femmes: 1, situationFamille: "Marié(e)", statut: "employés", dateEntree: "2020-01-01" };
    const a = calculerPaie(emp, DEFAULT_PARAMS, new Date("2026-12-31"));
    const b = calculerPaie({ ...emp, conjointSansRevenu: false }, DEFAULT_PARAMS, new Date("2026-12-31"));
    expect(b.net).toBe(a.net);
    expect(a.partsIR).toBe(2.5);
  });

  it("exemple Weplanify : brut 350 000, marié(e), 1 enfant, conjoint sans revenus → net 319 900", () => {
    const emp = { ...EMPTY_EMPLOYEE, salaireBase: 105342, sursalaire: 240444, enfants: 1, femmes: 1, conjointSansRevenu: true, situationFamille: "Marié(e)", statut: "employés", dateEntree: "2022-12-30" };
    const r = calculerPaie(emp, DEFAULT_PARAMS, new Date("2026-12-31"));
    expect(r.brut).toBe(350000);
    expect(r.partsIR).toBe(2.5);
    expect(Math.abs(r.net - 319900)).toBeLessThan(2);
    expect(r.chargesPat).toBe(44940);
  });
});

describe("Barème IR : tranche à 43 % (CGI art. 173)", () => {
  it("continuité en 50 M puis 43 % au-delà", () => {
    expect(baremeIR(50000000)).toBe(18959000);
    expect(baremeIR(50000000 + 1000000)).toBe(18959000 + 430000);
    expect(baremeIR(13500000)).toBe(4359000);
  });
  it("l'impôt ne dépasse jamais 43 % du revenu imposable", () => {
    for (const rev of [1e6, 5e6, 20e6, 50e6, 120e6]) expect(baremeIR(rev)).toBeLessThanOrEqual(rev * 0.43);
    expect(calculerIRAnnuel(200e6, 1).ir).toBeLessThanOrEqual(200e6 * 0.43);
  });
});
