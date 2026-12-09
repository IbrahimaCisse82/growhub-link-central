import { describe, expect, it } from "vitest";
import { availableDashboardViews, resolveDashboardView } from "@/lib/dashboardViews";

describe("availableDashboardViews", () => {
  it("donne une seule vue à un profil unique (comportement inchangé)", () => {
    expect(availableDashboardViews(["super_admin"], true)).toEqual(["admin"]);
    expect(availableDashboardViews(["funder"], false)).toEqual(["funder"]);
    expect(availableDashboardViews(["entrepreneur"], false)).toEqual(["entrepreneur"]);
    expect(availableDashboardViews([], false)).toEqual([]);
  });

  it("cumule les vues d'un compte multi-profils, administration en premier", () => {
    const all = ["super_admin", "coordinator", "project_manager", "mentor", "funder", "investor", "staff", "entrepreneur", "evaluator"];
    expect(availableDashboardViews(all, true)).toEqual(["admin", "project_manager", "mentor", "funder", "staff", "entrepreneur"]);
  });

  it("respecte l'ancienne priorité des personas pour la vue par défaut", () => {
    expect(availableDashboardViews(["staff", "project_manager"], false)[0]).toBe("project_manager");
    expect(availableDashboardViews(["funder", "consultant_coach"], false)[0]).toBe("mentor");
    expect(availableDashboardViews(["entrepreneur", "investor"], false)[0]).toBe("funder");
  });
});

describe("resolveDashboardView", () => {
  const views = availableDashboardViews(["super_admin", "funder", "entrepreneur"], true);

  it("prend la vue demandée si elle est permise", () => {
    expect(resolveDashboardView("funder", views)).toBe("funder");
  });

  it("revient à la vue par défaut pour une vue non permise ou absente", () => {
    expect(resolveDashboardView("staff", views)).toBe("admin");
    expect(resolveDashboardView(null, views)).toBe("admin");
    expect(resolveDashboardView("n'importe-quoi", views)).toBe("admin");
  });

  it("renvoie null sans aucune vue", () => {
    expect(resolveDashboardView("admin", [])).toBeNull();
  });
});
