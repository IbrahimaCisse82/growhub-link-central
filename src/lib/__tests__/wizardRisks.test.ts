import { describe, expect, it } from "vitest";
import { riskLevel, risksToInsert, toScale } from "@/lib/wizardRisks";

const r = (description: string, probability = "moyen", impact = "moyen") =>
  ({ category: "climatique", description, probability, impact, mitigation: "Plan de contingence" });

describe("wizardRisks", () => {
  it("convertit les 3 niveaux de l'assistant sur l'échelle 1-5", () => {
    expect([toScale("faible"), toScale("moyen"), toScale("eleve"), toScale("??")]).toEqual([1, 3, 5, 3]);
  });

  it("calcule la criticité", () => {
    expect(riskLevel(5, 5)).toBe("critical");
    expect(riskLevel(3, 5)).toBe("high");
    expect(riskLevel(3, 3)).toBe("high");
    expect(riskLevel(1, 5)).toBe("medium");
    expect(riskLevel(4, 4)).toBe("critical");
    expect(riskLevel(1, 1)).toBe("low");
  });

  it("prépare les risques du document pour le registre", () => {
    const rows = risksToInsert("p1", "u1", [r("Effets du changement climatique", "eleve", "eleve")], []);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ project_id: "p1", title: "Effets du changement climatique", probability: 5, impact: 5, level: "critical", status: "open", mitigation: "Plan de contingence" });
  });

  it("ne crée pas de doublon et ignore les risques vides", () => {
    const rows = risksToInsert("p1", null, [r("Risque A"), r("  "), r("risque a"), r("Risque B")], ["RISQUE B"]);
    expect(rows.map((x) => x.title)).toEqual(["Risque A"]);
  });
});
