/** Rapports comptables : valeurs attendues = classeur « Ecritures salaires SYSCOHADA 2009-2025 » du cabinet (décembre 2025). */
import { describe, it, expect } from "vitest";
import { LIVRE_COLONNES, normaliserLigne, recapMensuel, journalPaie, journalSage, syntheseAnnuelle } from "@/lib/senpaie/livrePaie";

const brut = (v: unknown[]) => normaliserLigne(Object.fromEntries(LIVRE_COLONNES.map(([k], i) => [k, v[i]])));
const DIEGANE = brut(["2025-12-31", 2025, 12, "IF0001", "DIEGANE", "BOB", 0, 565, 77840, 20104, 12454, 0, 0, 0, 0, 0, 110398, 0, 800, 3312, 0, 4112, 110398, 6182, 9273, 15456, 0, 0, 0, 0, 15456, 63000, 4410, 630, 5040, 0, 0, 0, 0, 6982, 17625, 24608, 103416, 26000, 0, 0, 129416, "x", "OK"]);
const HELENE = brut(["2025-12-31", 2025, 12, "IF0002", "HELENE AIDA", "MALACK", 0, 1013, 113984, 61659, 18237, 0, 0, 0, 0, 0, 193880, 0, 1000, 5816, 0, 6816, 193880, 10857, 16286, 27143, 0, 0, 0, 0, 27143, 63000, 4410, 630, 5040, 0, 0, 0, 0, 11857, 27142, 39000, 182023, 26000, 0, 0, 208023, "x", "OK"]);

describe("Rapports issus de l'historique des bulletins", () => {
  it("les montants historiques sont conservés tels quels (prime 2025 = 12 454 F, pas recalculée)", () => {
    expect(DIEGANE.prime).toBe(12454);
    expect(DIEGANE.net).toBe(129416);
  });
  it("journal Sage : pièce 2512-1, 422 crédité de 136 398 F et débité de 6 982 F, charges sociales 14 313 F", () => {
    const s = journalSage([DIEGANE, HELENE]).filter((e) => e.piece === "2512-1");
    expect(s.map((e) => e.code)).toEqual(["S_SAL", "S_PRIME", "S_TRANSP", "S_422C", "S_422D", "S_IPRES_RG_S", "S_TRIMF", "S_CS", "S_IPRES_RG_P", "S_AF", "S_AT", "S_CFCE_CH", "S_CFCE_D"]);
    expect(s.find((e) => e.code === "S_SAL")?.debit).toBe(97944);
    expect(s.find((e) => e.code === "S_422C")?.credit).toBe(136398);
    expect(s.find((e) => e.code === "S_422D")?.debit).toBe(6982);
    expect(s.find((e) => e.code === "S_CS")?.debit).toBe(14313);
    expect(s[0].salarie).toBe("Diegane BOB");
  });
  it("journal de paie de décembre 2025 : salaires 273 587 F, net 337 439 F, équilibré", () => {
    const rec = recapMensuel([DIEGANE, HELENE]);
    expect(rec[0].debit).toBe(401045);
    expect(rec[0].credit).toBe(401045);
    const j = journalPaie(rec);
    expect(j.find((e) => e.code === "SAL")?.debit).toBe(273587);
    expect(j.find((e) => e.code === "NET")?.credit).toBe(337439);
    expect(j.some((e) => e.code.startsWith("ARR"))).toBe(false);
  });
  it("synthèse : coût employeur = brut + transport + charges + CFCE", () => {
    const s = syntheseAnnuelle(recapMensuel([DIEGANE, HELENE]))[0];
    expect(s.cout).toBe(304278 + 52000 + 35639 + 9128);
  });
});
