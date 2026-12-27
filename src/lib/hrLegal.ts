// ══════════════════════════════════════════════════════════════════════════════
// Passerelle GrowHub ↔ règles légales G-SenPaie (src/lib/senpaie) :
// modèles de contrats, contrôles CDD, congés, solde de tout compte, avances, DADS.
// Aucune règle n'est réécrite ici : on convertit seulement les données.
// ══════════════════════════════════════════════════════════════════════════════
import { versEmployeSenPaie, calculerPaie, parametresPaie, type HrEmployee, type PayrollParams, type PayrollResult } from "./payroll";
import type { Contrat } from "./senpaie/contrat";
import type { Entreprise } from "./senpaie/payroll";
import { buildContratHtml, champsManquantsContrat, nomFichierContrat, type ChampManquant } from "./senpaie/contratTemplates";
import { controlerContrat, periodeEssaiMaxMois, soldeConges, calculerSTC, calculerSTCNet, dureePreavisMois, finCongeMaternite, type SoldeConges, type SoldeToutCompte, type STCNet } from "./senpaie/legal";
import { calculerDADS, type BulletinArchive, type LigneDADS } from "./senpaie/dads";
import { retenueDuMois, type Avance } from "./senpaie/avances";
import { trouverSursalaire } from "./senpaie/netInverse";
import { attestationHtml, certificatHtml, corpsAttestation, corpsCertificat, soldeToutCompteHtml, TITRES_ATTESTATION, TITRE_CERTIFICAT, type TypeAttestation, type EntrepriseDoc, type SalarieDoc, type MontantsSTC } from "./senpaie/documentsRH";
import { logoDocument } from "@/lib/logoDocuments";

export { periodeEssaiMaxMois, dureePreavisMois, finCongeMaternite, nomFichierContrat };
export type { ChampManquant, SoldeConges, SoldeToutCompte, STCNet, LigneDADS };

// ─── Contrats ────────────────────────────────────────────────────────────────
export type HrContractTypeDb = "CDI" | "CDD" | "stage" | "consultance" | "apprentissage" | "autre";

export interface HrContractDoc {
  id?: string;
  employee_id: string;
  contract_type: HrContractTypeDb;
  start_date: string;
  end_date?: string | null;
  fonction?: string | null;
  salaire_base: number;
  sursalaire: number;
  periode_essai_mois?: number | null;
  lieu_travail?: string | null;
  motif?: string | null;
  diplome?: string | null;
  mission?: string | null;
  teletravail?: boolean | null;
  horaires?: string | null;
  lieu_signature?: string | null;
  signed_at?: string | null;
  remuneration?: number | null;
  clauses_particulieres?: string | null;
}

/** Modèle de document disponible pour ce type de contrat (CDI, CDD ou convention de stage). */
export function modeleContrat(type: HrContractTypeDb | undefined): Contrat["type"] | null {
  if (type === "CDI") return "CDI";
  if (type === "CDD") return "CDD";
  if (type === "stage") return "Stage";
  return null;
}

export interface OrgPourContrat {
  company_name?: string | null; legal_form?: string | null; logo_url?: string | null; address?: string | null; city?: string | null;
  phone?: string | null; email?: string | null; ninea?: string | null; rccm?: string | null;
  signatory_name?: string | null; signatory_role?: string | null; signatory_city?: string | null;
}

export function versEntrepriseSenPaie(org: OrgPourContrat | null | undefined): Entreprise {
  const o = org ?? {};
  return {
    nom: o.company_name || "", logo: logoDocument(o.logo_url),
    adresse: [o.address, o.city].filter(Boolean).join(", "),
    telephone: o.phone || "", email: o.email || "", ninea: o.ninea || "", rccm: o.rccm || "",
    bulletinTemplate: "classique", formeJuridique: o.legal_form || undefined,
    representant: o.signatory_name || undefined, qualiteRepresentant: o.signatory_role || undefined,
  };
}

/** Fiche salarié pour le contrat : la rémunération et la fonction du contrat priment sur la fiche. */
function employePourContrat(emp: HrEmployee, c: HrContractDoc) {
  const e = versEmployeSenPaie(emp);
  return {
    ...e,
    salaireBase: Number(c.salaire_base) || e.salaireBase,
    sursalaire: Number(c.sursalaire ?? e.sursalaire) || 0,
    fonction: c.fonction?.trim() || e.fonction,
    numeroCni: emp.numero_cni || undefined,
    filiationPere: emp.filiation_pere || undefined,
    filiationMere: emp.filiation_mere || undefined,
  };
}

export function versContratSenPaie(emp: HrEmployee, c: HrContractDoc, org?: OrgPourContrat | null): Contrat {
  const type = modeleContrat(c.contract_type) ?? "CDI";
  const base = (Number(c.salaire_base) || 0) + (Number(c.sursalaire) || 0);
  return {
    id: c.id || "nouveau", matricule: emp.matricule, type,
    dateDebut: c.start_date, dateFin: c.end_date || null,
    periodeEssaiMois: Number(c.periode_essai_mois) || 0,
    lieuTravail: c.lieu_travail || "",
    // Stage : indemnité forfaitaire ; CDI/CDD : salaire contractuel (base + sursalaire) au minimum
    remuneration: type === "Stage" ? Number(c.remuneration) || 0 : Math.max(Number(c.remuneration) || 0, base),
    clausesParticulieres: c.clauses_particulieres || "",
    motif: c.motif || undefined, diplome: c.diplome || undefined, mission: c.mission || undefined,
    teletravail: !!c.teletravail, horaires: c.horaires || undefined,
    lieuSignature: c.lieu_signature || org?.signatory_city || "Dakar",
    dateSignature: c.signed_at || c.start_date || null,
  };
}

export function contratHtml(emp: HrEmployee, c: HrContractDoc, org: OrgPourContrat | null | undefined): string {
  return buildContratHtml(employePourContrat(emp, c), versContratSenPaie(emp, c, org), versEntrepriseSenPaie(org));
}

export function champsManquants(emp: HrEmployee, c: HrContractDoc, org: OrgPourContrat | null | undefined): ChampManquant[] {
  return champsManquantsContrat(employePourContrat(emp, c), versContratSenPaie(emp, c, org), versEntrepriseSenPaie(org));
}

/** Contrôles légaux avant enregistrement : erreurs bloquantes et alertes (art. 100, 101, 103 ; CCNI art. 23). */
export function controlerContratGrowHub(c: HrContractDoc, emp: HrEmployee | undefined, autres: HrContractDoc[]) {
  const mat = emp?.matricule ?? c.employee_id;
  const conv = (x: HrContractDoc) => ({
    id: x.id, matricule: mat, type: modeleContrat(x.contract_type) ?? x.contract_type,
    dateDebut: x.start_date, dateFin: x.end_date || null, periodeEssaiMois: Number(x.periode_essai_mois) || 0,
  });
  return controlerContrat(conv(c), emp?.statut, autres.filter(a => a.employee_id === c.employee_id).map(conv));
}

/** Date de fin de période d'essai (jour précédant la même date n mois plus tard). */
export function finPeriodeEssai(debut: string, mois: number): string | null {
  if (!debut || !(mois > 0)) return null;
  const d = new Date(debut + "T00:00:00");
  const entier = Math.floor(mois);
  const f = new Date(d.getFullYear(), d.getMonth() + entier, d.getDate() + Math.round((mois - entier) * 30) - 1);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
}

// ─── Congés ──────────────────────────────────────────────────────────────────
export interface CongePourSolde { employee_id: string; leave_type: string; status: string; start_date: string; days_count: number }

/** Solde légal (2 j ouvrables/mois, majoration d'ancienneté, cumul 36 mois, reprise de solde). */
export function soldeCongesGrowHub(emp: HrEmployee, conges: CongePourSolde[], refDate?: Date): SoldeConges {
  const legers = conges.filter(c => c.employee_id === emp.id).map(c => ({
    matricule: emp.matricule,
    type: c.leave_type === "annuel" ? "paye" : c.leave_type,
    statut: c.status === "approved" ? "valide" : c.status,
    dateDebut: c.start_date, jours: Number(c.days_count) || 0,
  }));
  if (emp.conges_reprise_date && emp.conges_reprise_jours != null) {
    legers.push({ matricule: emp.matricule, type: "reprise_solde", statut: "valide", dateDebut: emp.conges_reprise_date, jours: Number(emp.conges_reprise_jours) || 0 });
  }
  return soldeConges({ matricule: emp.matricule, dateEntree: emp.date_entree }, legers, refDate);
}

// ─── Solde de tout compte ────────────────────────────────────────────────────
export type MotifSortie = "demission" | "licenciement" | "fin_cdd" | "retraite" | "autre";
export const MOTIFS_SORTIE: { id: MotifSortie; label: string }[] = [
  { id: "demission", label: "Démission" },
  { id: "licenciement", label: "Licenciement" },
  { id: "fin_cdd", label: "Fin de CDD" },
  { id: "retraite", label: "Départ à la retraite" },
  { id: "autre", label: "Autre (rupture amiable…)" },
];

export interface ResultatSTC { paieMois: PayrollResult; stc: SoldeToutCompte; net: STCNet; solde: SoldeConges }

export function calculerSoldeToutCompte(
  emp: HrEmployee, params: PayrollParams, conges: CongePourSolde[],
  dateSortie: string, motif: MotifSortie, dernierMoisPaye: boolean,
): ResultatSTC {
  const fin = new Date(dateSortie + "T00:00:00");
  const finMois = new Date(fin.getFullYear(), fin.getMonth() + 1, 0);
  // Mois de référence sans éléments variables : salaire contractuel du mois
  const neutre: HrEmployee = { ...emp, heures_absence: 0, heures_abs_maladie: 0, hs_115: 0, hs_140: 0, hs_160: 0, hs_200: 0, nb_paniers: 0, gratification: 0, regul_ir: 0, retenue_echeances: 0 };
  const p = parametresPaie(params);
  const paieMois = calculerPaie(neutre, p, finMois);
  const solde = soldeCongesGrowHub(emp, conges, fin);
  const motifLegal = motif === "autre" ? "fin_cdd" : motif; // « autre » : ni préavis forcé ni indemnité de licenciement
  const e = versEmployeSenPaie(neutre);
  const stc = calculerSTC(e, paieMois, solde.pris, motifLegal, dateSortie, solde.acquis);
  if (motif === "autre") { stc.indPreavis = 0; stc.totalBrut = stc.indCongesNonPris; }
  const net = calculerSTCNet(stc, e, paieMois, p, dateSortie, !dernierMoisPaye);
  return { paieMois, stc, net, solde };
}

// ─── Avances et prêts ────────────────────────────────────────────────────────
export interface HrAdvanceRow {
  id: string; employee_id: string; type: "avance" | "pret"; montant: number; date_octroi: string;
  nb_mensualites: number; statut: "en_cours" | "solde" | "annule"; motif?: string | null;
  hr_advance_installments?: { id: string; advance_id: string; mois: number; annee: number; montant: number; statut: "en_attente" | "paye" }[];
}

/** Échéancier : mensualités égales, première échéance le mois suivant l'octroi, reliquat sur la dernière (règle G-SenPaie). */
export function echeancier(montant: number, nb: number, dateOctroi: string): { mois: number; annee: number; montant: number }[] {
  const n = Math.max(1, Math.floor(nb));
  const base = Math.floor(montant / n);
  const reste = Math.round(montant - base * n);
  const d = new Date(dateOctroi + "T00:00:00");
  return Array.from({ length: n }, (_, i) => {
    const m = new Date(d.getFullYear(), d.getMonth() + 1 + i, 1);
    return { mois: m.getMonth(), annee: m.getFullYear(), montant: base + (i === n - 1 ? reste : 0) };
  });
}

export function versAvancesSenPaie(rows: HrAdvanceRow[]): Avance[] {
  return rows.map(r => ({
    id: r.id, employeeId: r.employee_id, type: r.type, montant: Number(r.montant), dateOctroi: r.date_octroi,
    nbMensualites: r.nb_mensualites, statut: r.statut, motif: r.motif || "",
    echeances: (r.hr_advance_installments ?? []).map(e => ({ id: e.id, avanceId: e.advance_id, mois: e.mois, annee: e.annee, montant: Number(e.montant), statut: e.statut })),
  }));
}

/** Échéance d'avance ou de prêt à retenir sur le net du mois (0 = janvier). */
export function retenueAvancesDuMois(rows: HrAdvanceRow[], employeeId: string, mois: number, annee: number): number {
  return retenueDuMois(versAvancesSenPaie(rows), employeeId, mois, annee);
}

export function capitalRestant(r: HrAdvanceRow): number {
  if (r.statut === "annule") return 0;
  const paye = (r.hr_advance_installments ?? []).filter(e => e.statut === "paye").reduce((s, e) => s + Number(e.montant), 0);
  return Math.max(0, Number(r.montant) - paye);
}

// ─── DADS ────────────────────────────────────────────────────────────────────
export interface PayslipArchive { employee_id: string; mois: number; annee: number; gross_total: number; calculation_snapshot: Partial<PayrollResult> | null; employee_snapshot?: Partial<HrEmployee> | null }

/** DADS par cumul des bulletins clôturés (jamais d'extrapolation × 12). */
export function dadsGrowHub(payslips: PayslipArchive[], employees: HrEmployee[], annee: number): LigneDADS[] {
  const parId = new Map(employees.map(e => [e.id, e]));
  const bulletins: BulletinArchive[] = payslips.map(p => {
    const emp = parId.get(p.employee_id) ?? (p.employee_snapshot as HrEmployee | undefined);
    return {
      matricule: emp?.matricule ?? p.employee_id,
      nom_complet: emp ? `${emp.prenom ?? ""} ${emp.nom ?? ""}`.trim() : "",
      mois: p.mois, annee: p.annee, brut: Number(p.gross_total) || 0, data: p.calculation_snapshot,
    };
  });
  return calculerDADS(bulletins, employees.map(versEmployeSenPaie), annee);
}

// ─── Simulateur : calcul inverse ─────────────────────────────────────────────
export function sursalairePourNet(emp: HrEmployee, params: PayrollParams, netVoulu: number, refDate?: Date) {
  return trouverSursalaire(versEmployeSenPaie(emp), parametresPaie(params), netVoulu, refDate);
}

// ─── Attestations et reçu pour solde de tout compte (documents G-SenPaie) ────
export { TITRES_ATTESTATION, type TypeAttestation };

export function entrepriseDoc(org: OrgPourContrat | null | undefined): EntrepriseDoc {
  const o = org ?? {};
  const adresse = [o.address, o.city].filter(Boolean).join(", ");
  return { nom: o.company_name || "", adresse, telephone: o.phone || undefined, ninea: o.ninea || undefined, lieu: o.signatory_city || o.city || adresse || "Dakar",
    signataire: o.signatory_name && o.signatory_name !== "La Direction" ? o.signatory_name : undefined, qualite: o.signatory_role || undefined };
}

export function salarieDoc(emp: HrEmployee, dateSortie?: string | null): SalarieDoc {
  return {
    prenom: emp.prenom, nom: emp.nom, matricule: emp.matricule, fonction: emp.fonction || "—", statut: emp.statut, contrat: emp.contrat,
    dateNaissance: emp.date_naissance, lieuNaissance: emp.lieu_naissance, dateEntree: emp.date_entree, dateSortie: dateSortie || undefined,
  };
}

const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** Salaire contractuel du mois (sans éléments variables) pour l'attestation de salaire. */
export function salaireMensuelContractuel(emp: HrEmployee, params: PayrollParams, ref = new Date()): { brut: number; net: number } {
  const finMois = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
  const neutre: HrEmployee = { ...emp, heures_absence: 0, heures_abs_maladie: 0, hs_115: 0, hs_140: 0, hs_160: 0, hs_200: 0, nb_paniers: 0, ind_kilometrique: 0,
    avance_tabaski: 0, avance_caisse: 0, avance_financiere: 0, ret_cooperative: 0, frais_medicaux: 0, gratification: 0, regul_ir: 0, retenue_echeances: 0 };
  const p = calculerPaie(neutre, params, finMois);
  return { brut: Math.round(p.brut), net: Math.round(p.net) };
}

/** Certificat de travail remis à la sortie du salarié. */
export function certificatGrowHub(emp: HrEmployee, org: OrgPourContrat | null | undefined, dateSortie: string, dateDoc?: string) {
  const ent = entrepriseDoc(org);
  const s = salarieDoc(emp, dateSortie);
  return { titre: TITRE_CERTIFICAT, corps: corpsCertificat(s, ent), html: certificatHtml(s, ent, dateDoc || aujourdhui()) };
}

export function attestationGrowHub(type: TypeAttestation, emp: HrEmployee, params: PayrollParams, org: OrgPourContrat | null | undefined, opts: { dateDoc?: string; dateSortie?: string | null } = {}) {
  const ent = entrepriseDoc(org);
  const s = salarieDoc(emp, opts.dateSortie);
  const salaire = type === "salaire" ? salaireMensuelContractuel(emp, params) : undefined;
  return { titre: TITRES_ATTESTATION[type], corps: corpsAttestation(type, s, ent, salaire), html: attestationHtml(type, s, ent, opts.dateDoc || aujourdhui(), salaire) };
}

export function montantsDepuisResultat(r: ResultatSTC): MontantsSTC {
  return {
    anciennete: r.stc.anciennete, salaireReference: Math.round(r.stc.salaireMoyenMensuel),
    salaireProrata: Math.round(r.net.salaireProrata), joursDernierMois: r.net.joursTravaillesDernierMois,
    preavisMois: r.stc.preavisMois, indPreavis: Math.round(r.stc.indPreavis),
    joursConges: Math.max(0, r.stc.joursCongesAcquis - r.stc.joursCongesPris), indConges: Math.round(r.stc.indCongesNonPris),
    brutSoumis: Math.round(r.net.brutSoumis), ir: Math.round(r.net.ir), trimf: Math.round(r.net.trimf), ipres: Math.round(r.net.ipres), ipm: Math.round(r.net.ipm),
    indLicenciement: Math.round(r.stc.indLicenciement), netAPayer: r.net.netAPayer,
  };
}

/** Montants figés d'une sortie enregistrée (table hr_exits) → montants du reçu. */
export function montantsDepuisSortie(x: { montants: Record<string, number>; net_a_payer: number; jours_dernier_mois: number; jours_conges_restants: number }): MontantsSTC {
  const m = x.montants ?? {};
  return {
    anciennete: m.anciennete ?? 0, salaireReference: m.salaire_reference ?? 0,
    salaireProrata: m.salaire_prorata ?? 0, joursDernierMois: Number(x.jours_dernier_mois) || 0,
    preavisMois: m.preavis_mois ?? 0, indPreavis: m.ind_preavis ?? 0,
    joursConges: m.jours_conges ?? (Number(x.jours_conges_restants) || 0), indConges: m.ind_conges ?? 0,
    brutSoumis: m.brut_soumis ?? 0, ir: m.ir ?? 0, trimf: m.trimf ?? 0, ipres: m.ipres ?? 0, ipm: m.ipm ?? 0,
    indLicenciement: m.ind_licenciement ?? 0, netAPayer: Number(x.net_a_payer) || 0,
  };
}

export function soldeToutCompteGrowHub(emp: HrEmployee, org: OrgPourContrat | null | undefined, dateSortie: string, motif: MotifSortie, montants: MontantsSTC, dateDoc?: string): string {
  return soldeToutCompteHtml(salarieDoc(emp, dateSortie), entrepriseDoc(org), dateSortie, motif, montants, dateDoc || aujourdhui());
}

// ─── Salariés à payer sur un mois (sorties enregistrées) ─────────────────────
/**
 * Un salarié dont la sortie est enregistrée ne figure plus dans la paie mensuelle :
 * - sortie avant le 1er du mois : exclu ;
 * - sortie dans le mois : inclus seulement si la paie mensuelle paie ce dernier mois
 *   (case « salaire du dernier mois déjà payé par la paie mensuelle »), sinon le solde de tout compte le couvre.
 * Indépendant de l'archivage de la fiche (une fiche non archivée ne doit pas être payée deux fois).
 */
export function salariesPayables<E extends { id?: string }>(
  employees: E[],
  exits: { employee_id: string; date_sortie: string; dernier_mois_paye: boolean }[],
  mois: number,
  annee: number,
): E[] {
  const debut = `${annee}-${String(mois + 1).padStart(2, "0")}-01`;
  const fin = `${annee}-${String(mois + 1).padStart(2, "0")}-${String(new Date(annee, mois + 1, 0).getDate()).padStart(2, "0")}`;
  const parSalarie = new Map<string, { date_sortie: string; dernier_mois_paye: boolean }>();
  for (const x of exits) {
    const prev = parSalarie.get(x.employee_id);
    if (!prev || x.date_sortie > prev.date_sortie) parSalarie.set(x.employee_id, x);
  }
  return employees.filter(e => {
    const x = e.id ? parSalarie.get(e.id) : undefined;
    if (!x) return true;
    const d = x.date_sortie.slice(0, 10);
    if (d < debut) return false;
    if (d <= fin) return !!x.dernier_mois_paye;
    return true;
  });
}
