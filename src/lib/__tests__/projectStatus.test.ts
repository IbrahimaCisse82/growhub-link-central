import { describe, expect, it } from "vitest";
import { projectBudget, projectStatusLabel } from "@/lib/projectStatus";

describe("projectStatusLabel", () => {
  it("n'affiche jamais « Brouillon » pour un projet validé", () => {
    expect(projectStatusLabel("draft", "validated").label).toBe("Validé · à démarrer");
    expect(projectStatusLabel("active", "validated").label).toBe("En cours");
  });
  it("suit la validation tant que le document n'est pas validé", () => {
    expect(projectStatusLabel("active", "draft").label).toBe("Brouillon");
    expect(projectStatusLabel("draft", "pending_review").label).toBe("En attente de validation");
    expect(projectStatusLabel(null, null).label).toBe("Brouillon");
  });
});

describe("projectBudget", () => {
  it("sépare le budget hors imprévus et le total avec imprévus", () => {
    // Cas PAERID : 2 262 M hors imprévus + 7 % = 2 420,34 M
    expect(projectBudget(2_262_000_000, 7)).toEqual({ horsImprevus: 2_262_000_000, imprevus: 158_340_000, total: 2_420_340_000 });
  });
});
