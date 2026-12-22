import { describe, it, expect } from "vitest";
import { baremeIR, impotSurRevenuAnnuel, partsFiscales, calculerPaie, DEFAULT_PAYROLL_PARAMS, type HrEmployee } from "../payroll";

const emp = (o: Partial<HrEmployee>): HrEmployee => ({
  matricule: "T1", prenom: "A", nom: "B", sexe: "M", date_naissance: "1985-01-01", lieu_naissance: "Dakar",
  nationalite: "SN", adresse: "", telephone: "", email: "", situation_famille: "Célibataire", femmes: 0, enfants: 0,
  fonction: "", convention: "", categorie: "", statut: "employes", contrat: "CDI", date_entree: "2026-01-01",
  salaire_base: 0, sursalaire: 0, heures_absence: 0, heures_abs_maladie: 0, taux_maladie: 0, nb_paniers: 0,
  hs_115: 0, hs_140: 0, hs_160: 0, hs_200: 0, avance_tabaski: 0, avance_caisse: 0, avance_financiere: 0,
  ret_cooperative: 0, frais_medicaux: 0, ind_kilometrique: 0, is_active: true, ...o,
});

describe("Barème IR (CGI art. 173)", () => {
  it("cumuls exacts aux bornes des tranches", () => {
    expect(baremeIR(630_000)).toBe(0);
    expect(baremeIR(1_500_000)).toBe(174_000);
    expect(baremeIR(4_000_000)).toBe(924_000);
    expect(baremeIR(8_000_000)).toBe(2_324_000);
    expect(baremeIR(13_500_000)).toBe(4_359_000);
    expect(baremeIR(50_000_000)).toBe(4_359_000 + 36_500_000 * 0.4);
  });
  it("tranche à 43 % au-delà de 50 000 000", () => {
    expect(baremeIR(60_000_000) - baremeIR(50_000_000)).toBeCloseTo(10_000_000 * 0.43, 0);
  });
});

describe("Parts fiscales", () => {
  it("célibataire sans enfant : 1 ; avec 1 enfant : 1,5", () => {
    expect(partsFiscales(emp({}))).toBe(1);
    expect(partsFiscales(emp({ enfants: 1 }))).toBe(1.5);
  });
  it("marié sans enfant : 1,5 ; avec 1 enfant : 2 ; + 0,5 si conjoint sans revenu", () => {
    expect(partsFiscales(emp({ situation_famille: "Marié(e)" }))).toBe(1.5);
    expect(partsFiscales(emp({ situation_famille: "Marié(e)", enfants: 1 }))).toBe(2);
    expect(partsFiscales(emp({ situation_famille: "Marié(e)", enfants: 2, conjoint_sans_revenu: true }))).toBe(3);
  });
  it("veuf : 1 sans enfant, 2 avec 1 enfant", () => {
    expect(partsFiscales(emp({ situation_famille: "Veuf(ve)" }))).toBe(1);
    expect(partsFiscales(emp({ situation_famille: "Veuf(ve)", enfants: 1 }))).toBe(2);
  });
  it("5 parts au maximum, 1,5 pour un non-résident", () => {
    expect(partsFiscales(emp({ situation_famille: "Marié(e)", enfants: 8, conjoint_sans_revenu: true }))).toBe(5);
    expect(partsFiscales(emp({ situation_famille: "Marié(e)", enfants: 3, non_resident: true }))).toBe(1.5);
  });
});

describe("Réduction pour charges de famille (art. 174)", () => {
  it("cadre 1 000 000/mois, marié, conjoint salarié, 2 enfants (2,5 parts) : 2 776 800 par an", () => {
    // Imposable 12 000 000 − 900 000 = 11 100 000 ; barème 3 471 000 ; réduction 20 % = 694 200.
    expect(impotSurRevenuAnnuel(12_000_000, 2.5)).toBe(2_776_800);
  });
  it("le minimum de réduction s'applique (1,5 part : au moins 100 000)", () => {
    // 3 600 000 brut → imposable 2 700 000 → barème 534 000 ; 10 % = 53 400 < 100 000 → réduction 100 000.
    expect(impotSurRevenuAnnuel(3_600_000, 1.5)).toBe(434_000);
  });
  it("le maximum de réduction s'applique (2 parts : au plus 650 000)", () => {
    const brut = 60_000_000; // imposable 59 100 000
    const brutImpot = baremeIR(59_100_000);
    expect(impotSurRevenuAnnuel(brut, 2)).toBeCloseTo(brutImpot - 650_000, 0);
  });
  it("le revenu n'est plus divisé par le nombre de parts (pas de quotient familial)", () => {
    // Ancienne méthode (quotient) : 3 parts sur 8 400 000 → 1 422 000 ; méthode CGI 2012 : 2 149 000 − 25 % = 1 611 750.
    expect(impotSurRevenuAnnuel(8_400_000, 3)).toBe(1_611_750);
  });
  it("salaire modeste : aucun impôt sous 630 000 imposables", () => {
    expect(impotSurRevenuAnnuel(900_000, 1)).toBe(0);
  });
});

describe("Intégration au bulletin", () => {
  it("IR mensuel = IR annuel / 12", () => {
    const r = calculerPaie(emp({ salaire_base: 700_000, statut: "cadres", situation_famille: "Marié(e)", enfants: 3, conjoint_sans_revenu: true }), DEFAULT_PAYROLL_PARAMS, new Date("2026-11-30"));
    expect(r.partsIR).toBe(3.5);
    expect(r.ir).toBeCloseTo(impotSurRevenuAnnuel(8_400_000, 3.5) / 12, 2);
  });
});

describe("Situation de famille enregistrée sans « (e) »", () => {
  it("« Marié » compte comme marié (avant : imposé comme célibataire)", () => {
    expect(partsFiscales(emp({ situation_famille: "Marié", enfants: 2 }))).toBe(2.5);
    expect(partsFiscales(emp({ situation_famille: "mariée" }))).toBe(1.5);
  });
});
