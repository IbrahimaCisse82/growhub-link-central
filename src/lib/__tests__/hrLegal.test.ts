import { describe, it, expect } from "vitest";
import { DEFAULT_PAYROLL_PARAMS, type HrEmployee } from "@/lib/payroll";
import {
  contratHtml, champsManquants, controlerContratGrowHub, modeleContrat, finPeriodeEssai, soldeCongesGrowHub,
  calculerSoldeToutCompte, echeancier, retenueAvancesDuMois, capitalRestant, dadsGrowHub, sursalairePourNet,
  type HrContractDoc, type HrAdvanceRow,
} from "@/lib/hrLegal";

const emp = (o: Partial<HrEmployee> = {}): HrEmployee => ({
  id: "e1", matricule: "M001", prenom: "Awa", nom: "DIOP", sexe: "F", date_naissance: "1990-05-12", lieu_naissance: "Thiès",
  nationalite: "Sénégalaise", adresse: "Dakar, Sacré-Cœur", telephone: "770000000", email: "", situation_famille: "Célibataire",
  femmes: 0, enfants: 0, fonction: "Comptable", convention: "CCNI", categorie: "5e", statut: "employés", contrat: "CDI",
  date_entree: "2022-01-01", salaire_base: 300000, sursalaire: 50000, heures_absence: 0, heures_abs_maladie: 0, taux_maladie: 0,
  nb_paniers: 0, hs_115: 0, hs_140: 0, hs_160: 0, hs_200: 0, avance_tabaski: 0, avance_caisse: 0, avance_financiere: 0,
  ret_cooperative: 0, frais_medicaux: 0, ind_kilometrique: 0, is_active: true,
  numero_cni: "1234567890123", filiation_pere: "Moussa DIOP", filiation_mere: "Fatou SALL", ...o,
});
const org = { company_name: "GROW HUB SARL", address: "Dakar", ninea: "123456789", rccm: "SN-DKR-2020-B-1234", signatory_name: "Ibrahima CISSE", signatory_role: "Directeur Général" };
const contrat = (o: Partial<HrContractDoc> = {}): HrContractDoc => ({ employee_id: "e1", contract_type: "CDI", start_date: "2026-01-05", salaire_base: 300000, sursalaire: 50000, lieu_travail: "Dakar", lieu_signature: "Dakar", signed_at: "2026-01-05", ...o });

const texte = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("Modèles de contrats (fichiers Modele_contrat_CDI / CDD / convention de stage)", () => {
  it("CDI : articles et mentions du modèle", () => {
    const t = texte(contratHtml(emp(), contrat(), org));
    for (const m of ["CONTRAT DE TRAVAIL", "À DURÉE INDÉTERMINÉE", "ENTRE LES SOUSSIGNÉS", "OBJET DU CONTRAT", "DURÉE DU CONTRAT", "DESCRIPTION DU POSTE ET LIEU D'EMPLOI", "CONDITIONS DE SERVICE", "RÉMUNÉRATION", "CONGÉS ET RUPTURE", "LITIGES – CONTESTATIONS", "quatre (4) exemplaires", "L'Inspecteur du Travail", "loi n° 2026-18"])
      expect(t).toContain(m);
    expect(t).toContain("DIOP Awa");
    expect(t).toContain("Moussa DIOP");
    expect(t).toContain("05/01/2026");
    expect(t).toContain("GROW HUB SARL");
    expect(t).toMatch(/Soit un total de 376\s000 FCFA/);
  });
  it("CDD : durée déterminée, articles 100, 101, 103 et motif", () => {
    const t = texte(contratHtml(emp(), contrat({ contract_type: "CDD", end_date: "2026-12-31", motif: "Projet PAERID" }), org));
    for (const m of ["À DURÉE DÉTERMINÉE", "MOTIF DU CONTRAT À DURÉE DÉTERMINÉE", "Projet PAERID", "article 100", "(art. 103)", "(art. 101)", "31/12/2026"]) expect(t).toContain(m);
  });
  it("Stage : contrat et annexe de confidentialité", () => {
    const t = texte(contratHtml(emp(), contrat({ contract_type: "stage", end_date: "2026-06-30", remuneration: 75000, diplome: "Master CCA", mission: "Assistante comptable", horaires: "8h-17h" }), org));
    for (const m of ["CONTRAT DE STAGE", "Propriété intellectuelle", "Restitution des accès et supports", "ANNEXE 1 — ACCORD DE CONFIDENTIALITÉ", "trois (3) ans", "deux (2) exemplaires", "Master CCA", "Madame"]) expect(t).toContain(m);
    expect(t).toMatch(/75\s000 FCFA/);
  });
  it("échappe les saisies (pas d'injection HTML)", () => {
    const html = contratHtml(emp({ fonction: "<img src=x onerror=alert(1)>" }), contrat({ fonction: null }), org);
    expect(html).not.toContain("<img src=x");
  });
  it("liste les informations manquantes et ignore les types sans modèle", () => {
    expect(champsManquants(emp({ numero_cni: "" }), contrat(), org).map(m => m.libelle)).toContain("Numéro de carte d'identité");
    expect(modeleContrat("consultance")).toBeNull();
    expect(modeleContrat("stage")).toBe("Stage");
  });
});

describe("Contrôles légaux des contrats", () => {
  it("refuse un CDD de 3 ans (art. 100) et une période d'essai trop longue", () => {
    expect(controlerContratGrowHub(contrat({ contract_type: "CDD", start_date: "2026-01-01", end_date: "2028-12-31" }), emp(), []).erreurs.join()).toMatch(/2 ans/);
    expect(controlerContratGrowHub(contrat({ periode_essai_mois: 3 }), emp(), []).erreurs.join()).toMatch(/essai/);
    expect(controlerContratGrowHub(contrat({ periode_essai_mois: 3 }), emp({ statut: "cadres" }), []).erreurs).toEqual([]);
  });
  it("alerte au renouvellement de CDD (art. 103)", () => {
    const premier = contrat({ id: "c1", contract_type: "CDD", start_date: "2025-01-01", end_date: "2025-12-31" });
    const r = controlerContratGrowHub(contrat({ contract_type: "CDD", start_date: "2026-01-01", end_date: "2026-12-31" }), emp(), [premier]);
    expect(r.erreurs).toEqual([]);
    expect(r.alertes.join()).toMatch(/art\. 103/);
  });
  it("calcule la fin de période d'essai", () => {
    expect(finPeriodeEssai("2026-01-05", 1)).toBe("2026-02-04");
    expect(finPeriodeEssai("2026-01-05", 0)).toBeNull();
  });
});

describe("Congés, solde de tout compte, avances, DADS, simulateur", () => {
  it("solde légal : 2 jours par mois, congés annuels approuvés déduits", () => {
    const s = soldeCongesGrowHub(emp({ date_entree: "2026-01-01" }), [{ employee_id: "e1", leave_type: "annuel", status: "approved", start_date: "2026-08-01", days_count: 10 }], new Date(2026, 6, 1));
    expect(s.acquis).toBe(12);
    expect(s.pris).toBe(10); // un congé approuvé à venir réduit déjà le solde (règle G-SenPaie)
    const s2 = soldeCongesGrowHub(emp({ date_entree: "2026-01-01" }), [{ employee_id: "e1", leave_type: "annuel", status: "approved", start_date: "2026-03-01", days_count: 5 }], new Date(2026, 6, 1));
    expect(s2.solde).toBe(7);
  });
  it("reprise de solde à la mise en service", () => {
    const s = soldeCongesGrowHub(emp({ conges_reprise_date: "2026-01-01", conges_reprise_jours: 20 }), [], new Date(2026, 3, 1));
    expect(s.acquis).toBe(26);
  });
  it("STC : pas de préavis ni d'indemnité de licenciement en cas de démission", () => {
    const r = calculerSoldeToutCompte(emp(), DEFAULT_PAYROLL_PARAMS, [], "2026-12-15", "demission", false);
    expect(r.stc.indPreavis).toBe(0);
    expect(r.stc.indLicenciement).toBe(0);
    expect(r.net.salaireProrata).toBeGreaterThan(0);
    const l = calculerSoldeToutCompte(emp(), DEFAULT_PAYROLL_PARAMS, [], "2026-12-15", "licenciement", true);
    expect(l.stc.preavisMois).toBe(1);
    expect(l.stc.indLicenciement).toBeGreaterThan(0);
    expect(l.net.salaireProrata).toBe(0);
  });
  it("échéancier : mensualités égales, reliquat sur la dernière, première le mois suivant", () => {
    const e = echeancier(100000, 3, "2026-11-20");
    expect(e).toEqual([{ mois: 11, annee: 2026, montant: 33333 }, { mois: 0, annee: 2027, montant: 33333 }, { mois: 1, annee: 2027, montant: 33334 }]);
  });
  it("retenue du mois et capital restant", () => {
    const a: HrAdvanceRow = { id: "a1", employee_id: "e1", type: "pret", montant: 90000, date_octroi: "2026-10-01", nb_mensualites: 3, statut: "en_cours",
      hr_advance_installments: [
        { id: "i1", advance_id: "a1", mois: 10, annee: 2026, montant: 30000, statut: "paye" },
        { id: "i2", advance_id: "a1", mois: 11, annee: 2026, montant: 30000, statut: "en_attente" },
        { id: "i3", advance_id: "a1", mois: 0, annee: 2027, montant: 30000, statut: "en_attente" },
      ] };
    expect(retenueAvancesDuMois([a], "e1", 11, 2026)).toBe(30000);
    expect(retenueAvancesDuMois([{ ...a, statut: "annule" }], "e1", 11, 2026)).toBe(0);
    expect(capitalRestant(a)).toBe(60000);
  });
  it("DADS : cumul des bulletins clôturés", () => {
    const p = (mois: number) => ({ employee_id: "e1", mois, annee: 2026, gross_total: 350000, calculation_snapshot: { brut: 350000, ir: 20000, trimf: 300, ipresRG_s: 19600, ipresRC_s: 0, net: 330000 } });
    const d = dadsGrowHub([p(0), p(1)], [emp()], 2026);
    expect(d[0].brutAnnuel).toBe(700000);
    expect(d[0].moisPayes.length).toBe(2);
  });
  it("calcul inverse : le sursalaire trouvé redonne le net voulu à 5 F près", () => {
    const r = sursalairePourNet(emp({ sursalaire: 0 }), DEFAULT_PAYROLL_PARAMS, 400000, new Date(2026, 11, 31));
    expect(r.ok).toBe(true);
    if (r.ok) expect(Math.abs(r.ecart)).toBeLessThanOrEqual(5);
  });
});
