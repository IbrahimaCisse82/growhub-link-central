import { describe, it, expect } from "vitest";
import { calculerPaie } from "@/lib/senpaie/payroll";
import { trouverSursalaire } from "@/lib/senpaie/netInverse";
import { DEFAULT_PARAMS, EMPTY_EMPLOYEE } from "@/lib/senpaie/constants";

const ref = new Date("2026-12-31");
const base = { ...EMPTY_EMPLOYEE, salaireBase: 105342, enfants: 1, femmes: 1, conjointSansRevenu: true, situationFamille: "Marié(e)", statut: "employés", dateEntree: "2022-12-30" };

describe("Calcul inverse net → sursalaire", () => {
  it("retrouve le sursalaire de départ (aller-retour) pour plusieurs profils", () => {
    const profils = [
      base,
      { ...base, situationFamille: "Célibataire", enfants: 0, femmes: 0, conjointSansRevenu: false },
      { ...base, salaireBase: 800000, statut: "cadres", enfants: 3 },
      { ...base, salaireBase: 2500000, statut: "cadres", enfants: 0 },
    ];
    for (const p of profils) for (const s0 of [0, 50000, 240444, 600000, 3000000]) {
      const net0 = calculerPaie({ ...p, sursalaire: s0 }, DEFAULT_PARAMS, ref).net;
      const r = trouverSursalaire(p, DEFAULT_PARAMS, net0, ref);
      expect(r.ok).toBe(true);
      if (r.ok) {
        const netR = calculerPaie({ ...p, sursalaire: r.sursalaire }, DEFAULT_PARAMS, ref).net;
        expect(Math.abs(netR - net0)).toBeLessThan(1);
      }
    }
  });

  it("net 400 000 : proche de la valeur de Weplanify (366 232)", () => {
    const r = trouverSursalaire(base, DEFAULT_PARAMS, 400000, ref);
    expect(r.ok && Math.abs(r.sursalaire - 366232) < 60).toBe(true);
    expect(r.ok && Math.abs(r.ecart) <= 1).toBe(true);
  });

  it("net inférieur au minimum : plancher à 0", () => {
    const r = trouverSursalaire(base, DEFAULT_PARAMS, 10000, ref);
    expect(r.ok && r.sursalaire === 0 && r.plancher).toBe(true);
  });

  it("net invalide refusé", () => {
    expect(trouverSursalaire(base, DEFAULT_PARAMS, 0, ref).ok).toBe(false);
    expect(trouverSursalaire(base, DEFAULT_PARAMS, NaN, ref).ok).toBe(false);
  });
});
