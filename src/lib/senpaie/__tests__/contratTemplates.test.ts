import { describe, it, expect } from "vitest";
import { buildContratHtml, champsManquantsContrat, nomFichierContrat } from "@/lib/senpaie/contratTemplates";
import { DEMO_EMPLOYEES } from "@/lib/senpaie/__fixtures__/demoData";
import type { Contrat } from "@/lib/senpaie/contrat";
import type { Entreprise } from "@/lib/senpaie/payroll";

const ent = { nom: "ACME SARL", adresse: "Dakar Plateau", ninea: "123", rccm: "SN-DKR", telephone: "", email: "", logo: "", bulletinTemplate: "" } as Entreprise;
const emp = { ...DEMO_EMPLOYEES[0], sexe: "F" as const };
const base = { id: "1", matricule: emp.matricule, dateDebut: "2026-01-05", dateFin: null, periodeEssaiMois: 3, lieuTravail: "Dakar", remuneration: 500000, clausesParticulieres: "" };
const c = (type: Contrat["type"], extra: Partial<Contrat> = {}): Contrat => ({ ...base, type, ...extra });

describe("modèles de contrats", () => {
  it("CDI : durée indéterminée, pas de motif", () => {
    const h = buildContratHtml(emp, c("CDI"), ent, { representant: "A. Dupont" });
    expect(h).toContain("INDÉTERMINÉE");
    expect(h).toContain("05/01/2026");
    expect(h).not.toContain("MOTIF DU CONTRAT");
    expect(h).toContain("loi n° 2026-18");
    expect(h).not.toContain("1977");
    expect(h).toContain("A. Dupont");
  });
  it("CDD : dates de début et de fin, motif, terme", () => {
    const h = buildContratHtml(emp, c("CDD", { dateFin: "2026-12-31" }), ent, { motifCdd: "Remplacement d'un salarié absent" });
    expect(h).toContain("DÉTERMINÉE");
    expect(h).toContain("31/12/2026");
    expect(h).toContain("MOTIF DU CONTRAT À DURÉE DÉTERMINÉE");
    expect(h).toContain("Remplacement d&#39;un salarié absent");
    expect(h).toContain("sans préavis");
    expect(h).toContain("article 100");
    expect(h).toContain("quatre (4) ans");
  });
  it("CDD sans motif : pointillés à compléter", () => {
    expect(buildContratHtml(emp, c("CDD", { dateFin: "2026-12-31" }), ent)).toContain("...............................");
  });
  it("Stage : contrat + annexe de confidentialité, indemnité, accord féminin", () => {
    const h = buildContratHtml(emp, c("Stage", { dateFin: "2026-06-30", remuneration: 100000 }), ent, { teletravail: true, diplome: "Licence" });
    expect(h).toContain("CONTRAT DE STAGE");
    expect(h).toContain("ANNEXE 1 — ACCORD DE CONFIDENTIALITÉ");
    expect((h.match(/class="page"/g) || []).length).toBe(2);
    expect(h).toContain("100");
    expect(h).toContain("télétravail");
    expect(h).toContain("la Stagiaire");
    expect(h).toContain("trois (3) ans");
  });
  it("Stage masculin et présentiel", () => {
    const h = buildContratHtml({ ...emp, sexe: "M" }, c("Stage", { dateFin: "2026-06-30" }), ent);
    expect(h).toContain("le Stagiaire");
    expect(h).toContain("présentiel");
  });
  it("chaque article est un bloc insécable", () => {
    expect((buildContratHtml(emp, c("CDI"), ent).match(/class="blk"/g) || []).length).toBeGreaterThan(10);
  });
  it("échappe toutes les saisies (motif, mission, diplôme, représentant)", () => {
    const x = '<script>alert(1)</script>';
    const h = buildContratHtml(emp, c("Stage", { dateFin: "2026-06-30", clausesParticulieres: x }), ent, { representant: x, diplome: x, missionStage: x });
    expect(h).not.toContain("<script>");
    const h2 = buildContratHtml(emp, c("CDD", { dateFin: "2026-12-31" }), ent, { motifCdd: x });
    expect(h2).not.toContain("<script>");
  });
  it("nom de fichier sans caractères spéciaux", () => {
    expect(nomFichierContrat({ type: "CDD", matricule: "A/01 é" }, "pdf")).toBe("contrat_CDD_A01.pdf");
  });
});

describe("contrat prêt à signer : données issues de l'application", () => {
  const entC = { ...ent, representant: "Awa Ndiaye", qualiteRepresentant: "Gérante", formeJuridique: "SARL", capital: "1 000 000 FCFA" } as Entreprise;
  const empC = { ...emp, numeroCni: "1 234 5678 91011", filiationPere: "Mamadou Diallo", filiationMere: "Fatou Sow", lieuNaissance: "Dakar", telephone: "770000001" };
  const complet = (type: Contrat["type"], extra: Partial<Contrat> = {}): Contrat => ({ ...base, type, dateFin: type === "CDI" ? null : "2026-12-31", lieuSignature: "Dakar", dateSignature: "2026-01-02", motif: "Surcroît d'activité", diplome: "Licence", mission: "Développeur", horaires: "Lundi au vendredi, 9h-17h", ...extra });

  it("CDI complet : rien ne manque, aucun pointillé dans le document", () => {
    expect(champsManquantsContrat(empC, complet("CDI"), entC)).toEqual([]);
    const h = buildContratHtml(empC, complet("CDI"), entC);
    expect(h).not.toContain("...............");
    expect(h).toContain("Awa Ndiaye");
    expect(h).toContain("Gérante");
    expect(h).toContain("SARL au capital de 1 000 000 FCFA");
    expect(h).toContain("Mamadou Diallo");
    expect(h).toContain("1 234 5678 91011");
    expect(h).toContain("02/01/2026");
  });
  it("CDD complet : le motif vient de la fiche contrat", () => {
    expect(champsManquantsContrat(empC, complet("CDD"), entC)).toEqual([]);
    const h = buildContratHtml(empC, complet("CDD"), entC);
    expect(h).toContain("Surcroît d&#39;activité");
    expect(h).not.toContain("...............");
  });
  it("Stage complet : diplôme, mission, horaires, télétravail issus de la fiche", () => {
    const c = complet("Stage", { teletravail: true });
    expect(champsManquantsContrat(empC, c, entC)).toEqual([]);
    const h = buildContratHtml(empC, c, entC);
    expect(h).not.toContain("...............");
    expect(h).toContain("Licence");
    expect(h).toContain("Lundi au vendredi, 9h-17h");
    expect(h).toContain("télétravail");
  });
  it("signale précisément ce qui manque et où le saisir", () => {
    const m = champsManquantsContrat({ ...empC, numeroCni: "", filiationMere: "" }, complet("CDD", { motif: "" }), { ...entC, representant: "" });
    expect(m).toEqual(expect.arrayContaining([
      { libelle: "Représentant légal", ou: "entreprise" },
      { libelle: "Numéro de carte d'identité", ou: "salarie" },
      { libelle: "Filiation : nom de la mère", ou: "salarie" },
      { libelle: "Motif du CDD", ou: "contrat" },
    ]));
  });
  it("Stage : la filiation n'est pas exigée, le téléphone et les horaires le sont", () => {
    const m = champsManquantsContrat({ ...empC, filiationPere: "", telephone: "" }, complet("Stage", { horaires: "" }), entC).map((x) => x.libelle);
    expect(m).toContain("Téléphone"); expect(m).toContain("Horaires du stage");
    expect(m).not.toContain("Filiation : nom du père");
  });
});
