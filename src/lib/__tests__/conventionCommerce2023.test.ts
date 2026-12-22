import { describe, it, expect } from "vitest";
import { CONVENTION_COMMERCE_2023 as C } from "@/lib/conventions/commerce2023";

describe("Barème Commerce au 1er juillet 2023 (transcription contrôlée)", () => {
  it("18 catégories, de la 1ère A à la 11ème", () => {
    expect(C.categories).toHaveLength(18);
    expect(C.categories[0].code).toBe("1_er A");
    expect(C.categories[17].code).toBe("11_ème");
  });
  it("chaque minimum mensuel = taux horaire × 173,33 (au franc près)", () => {
    for (const c of C.categories) expect(Math.abs(c.tauxHoraire2023 * 173.33 - c.salaireMinima)).toBeLessThanOrEqual(1);
  });
  it("chaque taux horaire 2023 = salaire 2020 ÷ 173,33 × (1 + taux de revalorisation)", () => {
    for (const c of C.categories) expect(Math.abs((c.salaire2020 / 173.33) * (1 + c.taux) - c.tauxHoraire2023)).toBeLessThan(0.002);
  });
  it("taux de revalorisation par tranche : 10 %, 8 %, 5 %", () => {
    const t = (code: string) => C.categories.find(c => c.code === code)!.taux;
    expect([t("4_ème"), t("5_ème"), t("8_ème C"), t("9_ème A")]).toEqual([0.10, 0.08, 0.08, 0.05]);
  });
  it("minimums croissants", () => {
    for (let i = 1; i < C.categories.length; i++) expect(C.categories[i].salaireMinima).toBeGreaterThan(C.categories[i - 1].salaireMinima);
  });
});
