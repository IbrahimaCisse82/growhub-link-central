import { describe, it, expect } from "vitest";
import { calculerPaie, DEFAULT_PAYROLL_PARAMS, parametresPaie, type HrEmployee } from "@/lib/payroll";

const emp = (o: Partial<HrEmployee>): HrEmployee => ({
  matricule: "T", prenom: "", nom: "", sexe: "M", date_naissance: "", lieu_naissance: "", nationalite: "", adresse: "",
  telephone: "", email: "", situation_famille: "Célibataire", femmes: 0, enfants: 0, fonction: "", convention: "",
  categorie: "", statut: "employés", contrat: "CDI", date_entree: "2024-01-15", salaire_base: 0, sursalaire: 0,
  heures_absence: 0, heures_abs_maladie: 0, taux_maladie: 0, nb_paniers: 0, hs_115: 0, hs_140: 0, hs_160: 0, hs_200: 0,
  avance_tabaski: 0, avance_caisse: 0, avance_financiere: 0, ret_cooperative: 0, frais_medicaux: 0, ind_kilometrique: 0,
  is_active: true, ...o,
});
const DEC = new Date(2026, 11, 31);
const r = (n: number) => Math.round(n);

describe("Adaptateur GrowHub → moteur G-SenPaie (cahier des charges §7.6)", () => {
  it("A. employé célibataire, base 150 000", () => {
    const p = calculerPaie(emp({ salaire_base: 150000 }), DEFAULT_PAYROLL_PARAMS, DEC);
    expect([r(p.primeAnc), r(p.brut), r(p.ir), r(p.trimf), r(p.totalRet), p.chargesPat, r(p.net)])
      .toEqual([3000, 153000, 10917, 400, 19885, 22482, 159115]);
  });
  it("B. cadre marié, 2 enfants, sursalaire, HS 115 %, paniers", () => {
    const p = calculerPaie(emp({ salaire_base: 600000, sursalaire: 100000, date_entree: "2015-03-01", statut: "cadres",
      situation_famille: "Marié(e)", enfants: 2, hs_115: 10, nb_paniers: 5 }), DEFAULT_PAYROLL_PARAMS, DEC);
    expect([r(p.primeAnc), r(p.totalHS), r(p.brut), p.partsIR, r(p.ir), r(p.trimf), r(p.ipresRC_s), r(p.totalRet), p.chargesPat, r(p.primePanier), r(p.net)])
      .toEqual([66000, 46442, 812442, 2.5, 175875, 1500, 19499, 221066, 94949, 15000, 632376]);
  });
  it("C. prestataire : BRS 5 % seulement", () => {
    const p = calculerPaie(emp({ salaire_base: 400000, contrat: "Prestation" }), DEFAULT_PAYROLL_PARAMS, DEC);
    expect([r(p.brs), r(p.ir), r(p.trimf), p.chargesPat, r(p.transport), r(p.net)]).toEqual([20000, 0, 0, 0, 0, 380000]);
  });
  it("maladie : heures déduites puis maintenues, sans double paiement", () => {
    const p = calculerPaie(emp({ salaire_base: 600000, heures_abs_maladie: 16, taux_maladie: 1 }), DEFAULT_PAYROLL_PARAMS, DEC);
    expect(r(p.brut)).toBe(612000);
  });
  it("marié sans enfant : 1,5 part ; non-résident plafonné à 1,5", () => {
    expect(calculerPaie(emp({ salaire_base: 300000, situation_famille: "Marié" }), DEFAULT_PAYROLL_PARAMS, DEC).partsIR).toBe(1.5);
    expect(calculerPaie(emp({ salaire_base: 300000, situation_famille: "Marié(e)", enfants: 4, non_resident: true }), DEFAULT_PAYROLL_PARAMS, DEC).partsIR).toBe(1.5);
  });
  it("gratification imposée sans annualisation", () => {
    const sans = calculerPaie(emp({ salaire_base: 300000 }), DEFAULT_PAYROLL_PARAMS, DEC);
    const avec = calculerPaie(emp({ salaire_base: 300000, gratification: 300000 }), DEFAULT_PAYROLL_PARAMS, DEC);
    expect(r(avec.brut - sans.brut)).toBe(300000);
    expect(avec.irGratification).toBeGreaterThan(0);
    expect(avec.ir - sans.ir).toBeLessThan(300000 * 0.4);
  });
  it("paramètres anciens (sans panier ni mode de transport) fusionnés avec les défauts", () => {
    const anciens = { ...DEFAULT_PAYROLL_PARAMS, transport: { label: "Ind. Transport", valeur: 26000 } } as any;
    delete anciens.panier;
    const p = parametresPaie(anciens);
    expect(p.panier?.valeur).toBe(3000);
    expect(calculerPaie(emp({ salaire_base: 150000, nb_paniers: 2 }), anciens, DEC).primePanier).toBe(6000);
  });
});
