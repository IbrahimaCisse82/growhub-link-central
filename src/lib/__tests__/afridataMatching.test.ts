import { describe, expect, it } from "vitest";
import { detectSectors, effectiveTenderStatus, matchProject } from "@/lib/afridataMatching";
import { afriData } from "../../../supabase/functions/afridata/data";

describe("afridataMatching", () => {
  it("détecte secteurs et pays dans une description", () => {
    expect(detectSectors("Pompage solaire pour l'irrigation au Sénégal")).toEqual(expect.arrayContaining(["Énergie", "Agriculture", "Eau & Assainissement"]));
    const r = matchProject(afriData, "Transformation agroalimentaire rurale au Sénégal");
    expect(r.countries).toContain("Sénégal");
    expect(r.sectors).toContain("Agriculture");
  });
  it("donne toujours le même résultat pour la même description (plus de hasard)", () => {
    const d = "Énergie solaire au Maroc";
    expect(matchProject(afriData, d, "2026-12-17")).toEqual(matchProject(afriData, d, "2026-12-17"));
  });
  it("ne trouve rien quand la description ne parle d'aucun secteur", () => {
    const r = matchProject(afriData, "Bonjour");
    expect(r.accords.length + r.programmes.length + r.projets.length + r.financeurs.length + r.appels.length).toBe(0);
  });
  it("clôt un appel d'offres dont la date limite est passée", () => {
    expect(effectiveTenderStatus({ status: "Ouvert", deadline: "2024-08-15" }, "2026-12-17")).toBe("Clos");
    expect(effectiveTenderStatus({ status: "Ouvert", deadline: "2027-01-31" }, "2026-12-17")).toBe("Ouvert");
    expect(effectiveTenderStatus({ status: "Attribué", deadline: "2024-04-30" }, "2026-12-17")).toBe("Attribué");
  });
});
