import { describe, it, expect } from "vitest";
import { DEFAULT_PAYROLL_PARAMS, type HrEmployee } from "@/lib/payroll";
import { attestationGrowHub, calculerSoldeToutCompte, montantsDepuisResultat, montantsDepuisSortie, soldeToutCompteGrowHub } from "@/lib/hrLegal";
import { attestationHtml, certificatHtml } from "@/lib/senpaie/documentsRH";

// Données des exemples fournis (docs/modeles-documents-rh) : Awa DIOP, DEMO-001, Comptable depuis le 01/03/2018.
const awa: HrEmployee = {
  id: "e1", matricule: "DEMO-001", prenom: "Awa", nom: "DIOP", sexe: "F", date_naissance: "1990-04-12", lieu_naissance: "Dakar",
  nationalite: "Sénégalaise", adresse: "", telephone: "", email: "", situation_famille: "Célibataire", femmes: 0, enfants: 0,
  fonction: "Comptable", convention: "", categorie: "", statut: "employés", contrat: "CDI", date_entree: "2018-03-01",
  salaire_base: 300000, sursalaire: 50000, heures_absence: 0, heures_abs_maladie: 0, taux_maladie: 0, nb_paniers: 0,
  hs_115: 0, hs_140: 0, hs_160: 0, hs_200: 0, avance_tabaski: 0, avance_caisse: 0, avance_financiere: 0, ret_cooperative: 0,
  frais_medicaux: 0, ind_kilometrique: 0, is_active: true,
};
const org = { company_name: "Entreprise Démo SARL", address: "Dakar, Plateau", phone: "33 800 00 00", ninea: "0012345" };
const texte = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\u202f|\u00a0/g, " ").replace(/\s+/g, " ").trim();

describe("Attestations (exemples Exemple_attestation_*.pdf)", () => {
  it("attestation de travail", () => {
    const t = texte(attestationGrowHub("travail", awa, DEFAULT_PAYROLL_PARAMS, org, { dateDoc: "2026-12-22" }).html);
    expect(t).toContain("Entreprise Démo SARL Dakar, Plateau · Tél : 33 800 00 00 · NINEA 0012345 ATTESTATION DE TRAVAIL");
    expect(t).toContain("atteste par la présente que Awa DIOP , né(e) le 12/04/1990 à Dakar, est employé(e) au sein de notre entreprise en qualité de Comptable depuis le 01/03/2018 sous contrat CDI .");
    expect(t).toContain("La présente attestation est délivrée à l'intéressé(e) pour servir et valoir ce que de droit.");
    expect(t).toContain("Fait à Dakar, Plateau, le 22/12/2026 Signature & cachet");
  });
  it("attestation de salaire : brut 374 000 et net 311 356 FCFA", () => {
    const t = texte(attestationGrowHub("salaire", awa, DEFAULT_PAYROLL_PARAMS, org, { dateDoc: "2026-12-22" }).html);
    expect(t).toContain("ATTESTATION DE SALAIRE");
    expect(t).toContain("matricule DEMO-001, employé(e) en qualité de Comptable depuis le 01/03/2018 , perçoit un salaire brut mensuel de 374 000 FCFA et un salaire net de 311 356 FCFA .");
  });
  it("attestation de présence", () => {
    const t = texte(attestationGrowHub("presence", awa, DEFAULT_PAYROLL_PARAMS, org, { dateDoc: "2026-12-22" }).html);
    expect(t).toContain("ATTESTATION DE PRÉSENCE");
    expect(t).toContain("matricule DEMO-001, est effectivement présent(e) au sein de notre entreprise à ce jour, en qualité de Comptable depuis le 01/03/2018 .");
  });
  it("certificat de travail après une sortie : mention de la date de fin", () => {
    expect(texte(attestationGrowHub("travail", awa, DEFAULT_PAYROLL_PARAMS, org, { dateSortie: "2026-12-15" }).html)).toContain("jusqu'au 15/12/2026");
  });
  it("échappe les saisies", () => {
    expect(attestationGrowHub("presence", { ...awa, fonction: "<script>x</script>" }, DEFAULT_PAYROLL_PARAMS, org).html).not.toContain("<script>");
  });
});

describe("Solde de tout compte (exemple Exemple_solde_de_tout_compte.pdf)", () => {
  // 72 jours acquis sur 36 mois, 20 jours pris → 52 jours d'indemnité compensatrice
  const conges = [{ employee_id: "e1", leave_type: "annuel", status: "approved", start_date: "2026-08-03", days_count: 20 }];
  const res = calculerSoldeToutCompte(awa, DEFAULT_PAYROLL_PARAMS, conges, "2026-12-15", "licenciement", false);
  const m = montantsDepuisResultat(res);
  it("reproduit les montants de l'exemple au franc près", () => {
    expect(m).toMatchObject({ anciennete: 8, salaireReference: 374000, salaireProrata: 187000, joursDernierMois: 15, preavisMois: 1, indPreavis: 374000,
      joursConges: 52, indConges: 810333, brutSoumis: 1371333, ir: 244567, trimf: 3667, ipres: 76795, indLicenciement: 804100, netAPayer: 1850405 });
  });
  it("reçu : mentions et lignes de l'exemple", () => {
    const t = texte(soldeToutCompteGrowHub(awa, org, "2026-12-15", "licenciement", m, "2026-12-22"));
    for (const s of ["SOLDE DE TOUT COMPTE", "Convention collective nationale interprofessionnelle de 2019 (art. 72, 75 et 80)",
      "Employeur : Entreprise Démo SARL · NINEA 0012345", "Salarié : Awa DIOP · Matricule DEMO-001", "Emploi : Comptable · Statut : employés",
      "Date d'embauche : 01/03/2018 · Date de sortie : 15/12/2026", "Motif : Licenciement · Ancienneté : 8 an(s)",
      "Salaire du mois de sortie (15 j / 30) 187 000", "Indemnité compensatrice de préavis (1 mois) 374 000",
      "Indemnité compensatrice de congés payés (52 j) 810 333", "Total soumis à l'IR et aux cotisations 1 371 333",
      "– Impôt sur le revenu (IR) – 244 567", "– TRIMF – 3 667", "– IPRES part salariale – 76 795",
      "Indemnité de licenciement (non soumise, montant légal) 804 100", "NET À PAYER 1 850 405",
      "bon pour solde de tout compte", "Fait à Dakar, Plateau, le 22/12/2026"]) expect(t).toContain(s);
  });
  it("le reçu d'une sortie enregistrée redonne les mêmes montants", () => {
    const stocke = { montants: { anciennete: 8, salaire_reference: 374000, salaire_prorata: 187000, preavis_mois: 1, ind_preavis: 374000, ind_conges: 810333, jours_conges: 52,
      ind_licenciement: 804100, brut_soumis: 1371333, ir: 244567, trimf: 3667, ipres: 76795, ipm: 0 }, net_a_payer: 1850405, jours_dernier_mois: 15, jours_conges_restants: 52 };
    expect(montantsDepuisSortie(stocke)).toEqual(m);
  });
});

describe("Documents RH — ajouts GrowHub (signataire, naissance inconnue, certificat)", () => {
  const ent = { nom: "GROWHUB SARL", adresse: "Ngor, Dakar", lieu: "Dakar", signataire: "Ibrahima CISSÉ", qualite: "Directeur Général" };
  const sal = { prenom: "Lamine", nom: "Diatta", matricule: "GH-003", fonction: "Animateur terrain", contrat: "CDD", dateEntree: "2026-03-15", dateSortie: "2027-01-31" };
  const brut = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  it("le signataire nommé remplace « responsable » et signe le document", () => {
    const t = brut(attestationHtml("presence", sal, ent, "2026-12-22"));
    expect(t).toContain("Je soussigné(e), Ibrahima CISSÉ , Directeur Général de la société GROWHUB SARL , atteste");
    expect(t).toContain("Signature & cachet Ibrahima CISSÉ Directeur Général");
    expect(t).not.toContain("responsable de la société");
  });
  it("sans date de naissance, la mention « né(e) le — à — » est omise", () => {
    expect(brut(attestationHtml("travail", sal, ent, "2026-12-22"))).not.toMatch(/né\(e\) le/);
    expect(brut(attestationHtml("travail", { ...sal, dateNaissance: "1990-04-12" }, ent, "2026-12-22"))).toContain("né(e) le 12/04/1990, est");
  });
  it("certificat de travail : passé, dates d'entrée et de sortie", () => {
    const t = brut(certificatHtml(sal, ent, "2026-12-22"));
    expect(t).toContain("CERTIFICAT DE TRAVAIL");
    expect(t).toContain("certifie que Lamine Diatta , a été employé(e) au sein de notre entreprise du 15/03/2026 au 31/01/2027 en qualité de Animateur terrain .");
  });
});
