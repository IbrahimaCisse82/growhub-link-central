import { describe, it, expect } from "vitest";
import { calculerPaie, DEFAULT_PAYROLL_PARAMS, payrollAccountingTotals, type HrEmployee } from "./payroll";

describe("payrollAccountingTotals", () => {
  it("l'écriture de paie est équilibrée : brut + indemnités = net + retenues", () => {
    const emp = { salaire_base: 450000, sursalaire: 50000, statut: "cadres", date_embauche: "2020-01-01", situation_familiale: "marie", nb_enfants: 2 } as unknown as HrEmployee;
    const p = calculerPaie(emp, DEFAULT_PAYROLL_PARAMS, new Date(2026, 10, 30));
    const t = payrollAccountingTotals([p]);
    const credits = t.net + t.impots + t.ipres_s + t.ipm_s + t.avances;
    expect(Math.abs(t.brut + t.indemnites - credits)).toBeLessThanOrEqual(2);
    expect(t.indemnites).toBeGreaterThan(0);
  });
});
