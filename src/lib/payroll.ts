// ══════════════════════════════════════════════════════════════════════════════
// Types & Interfaces for HR Payroll Module (adapted from G-SENPAIE)
// ══════════════════════════════════════════════════════════════════════════════

export interface HrEmployee {
  id?: string;
  user_id?: string | null;
  archived_at?: string | null;
  matricule: string;
  prenom: string;
  nom: string;
  sexe: "M" | "F";
  date_naissance: string;
  lieu_naissance: string;
  nationalite: string;
  adresse: string;
  telephone: string;
  email: string;
  situation_famille: string;
  femmes: number;
  enfants: number;
  /** Conjoint(e) sans revenus imposables : demi-part supplémentaire (CGI). Non déclaré = pas de demi-part. */
  conjoint_sans_revenu?: boolean;
  /** Non-résident fiscal au Sénégal : 1,5 part au maximum. */
  non_resident?: boolean;
  fonction: string;
  convention: string;
  categorie: string;
  statut: string;
  contrat: string;
  date_entree: string;
  salaire_base: number;
  sursalaire: number;
  heures_absence: number;
  heures_abs_maladie: number;
  taux_maladie: number;
  nb_paniers: number;
  hs_115: number;
  hs_140: number;
  hs_160: number;
  hs_200: number;
  avance_tabaski: number;
  avance_caisse: number;
  avance_financiere: number;
  ret_cooperative: number;
  frais_medicaux: number;
  ind_kilometrique: number;
  is_active: boolean;
}

export interface PayrollParams {
  CFCE: CotisationParam;
  BRS: CotisationParam;
  IPRES_RG: CotisationParam;
  IPRES_RCC: CotisationParam;
  CSS_AF: CotisationParam;
  CSS_AT: CotisationParam;
  IPM: CotisationParam;
  transport: { label: string; valeur: number };
}

export interface CotisationParam {
  label: string;
  taux: number;
  tauxSalarial: number;
  tauxPatronal: number;
  plafond: number | null;
}

export interface PayrollResult {
  salaireBase: number;
  sursalaire: number;
  primeAnc: number;
  brut: number;
  ir: number;
  trimf: number;
  brs: number;
  ipresRG_s: number;
  ipresRC_s: number;
  ipm_s: number;
  totalRet: number;
  cfce: number;
  ipresRG_p: number;
  ipresRC_p: number;
  css_af: number;
  css_at: number;
  ipm_p: number;
  chargesPat: number;
  transport: number;
  net: number;
  masse: number;
  anc: number;
  ancRate: number;
  baseCSS: number;
  partsIR: number;
  partsTRIMFCap: number;
  tauxHoraire: number;
  retAbsence: number;
  indMaladie: number;
  mtHS115: number;
  mtHS140: number;
  mtHS160: number;
  mtHS200: number;
  totalHS: number;
  primePanier: number;
  indKilometrique: number;
  totalAvances: number;
  avanceTabaski: number;
  avanceCaisse: number;
  avanceFinanciere: number;
  retCooperative: number;
  fraisMedicaux: number;
}

// ══════════════════════════════════════════════════════════════════════════════
// Default Payroll Params (Senegal)
// ══════════════════════════════════════════════════════════════════════════════

export const DEFAULT_PAYROLL_PARAMS: PayrollParams = {
  CFCE: { label: "CFCE", taux: 0.03, tauxSalarial: 0, tauxPatronal: 1, plafond: null },
  BRS: { label: "BRS", taux: 0, tauxSalarial: 1, tauxPatronal: 0, plafond: null },
  IPRES_RG: { label: "IPRES R.G.", taux: 0.14, tauxSalarial: 0.4, tauxPatronal: 0.6, plafond: 432000 },
  IPRES_RCC: { label: "IPRES R.C.C.", taux: 0.06, tauxSalarial: 0.4, tauxPatronal: 0.6, plafond: 1296000 },
  CSS_AF: { label: "CSS Alloc. Fam.", taux: 0.07, tauxSalarial: 0, tauxPatronal: 1, plafond: 63000 },
  CSS_AT: { label: "CSS Acc. Trav.", taux: 0.01, tauxSalarial: 0, tauxPatronal: 1, plafond: 63000 },
  IPM: { label: "IPM", taux: 0, tauxSalarial: 0.5, tauxPatronal: 0.5, plafond: null },
  transport: { label: "Ind. Transport", valeur: 26000 },
};

export const MOIS = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];

// ══════════════════════════════════════════════════════════════════════════════
// Payroll Calculation Engine
// ══════════════════════════════════════════════════════════════════════════════

export function getAnciennete(dateEntree: string, refDate?: Date): number {
  if (!dateEntree) return 0;
  const ref = refDate || new Date();
  return Math.max(0, Math.floor((ref.getTime() - new Date(dateEntree).getTime()) / (365.25 * 86400000)));
}

export function getTauxAnciennete(anc: number): number {
  if (anc < 2) return 0;
  return anc / 100;
}

function calculerTRIMF(brut: number, part: number): number {
  const ba = brut * 12;
  let t = 900;
  if (ba >= 12000000) t = part * 36000;
  else if (ba >= 7000000) t = part * 18000;
  else if (ba >= 2000000) t = part * 12000;
  else if (ba >= 1000000) t = part * 4800;
  else if (ba >= 600000) t = part * 3600;
  return t / 12;
}

// ══════════════════════════════════════════════════════════════════════════════
// Impôt sur le revenu — CGI du Sénégal (art. 173 barème, art. 174 réduction pour
// charges de famille). Depuis la réforme de 2012, le revenu n'est PLUS divisé par
// le nombre de parts : le barème s'applique au revenu imposable entier, puis une
// réduction (taux borné par un minimum et un maximum) est déduite selon les parts.
// ══════════════════════════════════════════════════════════════════════════════

/** Situation de famille normalisée (« Marié », « mariée », « Marié(e) »… → « Marié(e) »). */
export function normaliserSituation(v: string | null | undefined): string {
  const t = (v || "").trim().toLowerCase();
  if (t.startsWith("mari")) return "Marié(e)";
  if (t.startsWith("veu")) return "Veuf(ve)";
  if (t.startsWith("div")) return "Divorcé(e)";
  return "Célibataire";
}

/** Barème progressif annuel (art. 173). */
export const BAREME_IR: Array<{ de: number; a: number; taux: number }> = [
  { de: 0, a: 630_000, taux: 0 },
  { de: 630_000, a: 1_500_000, taux: 0.2 },
  { de: 1_500_000, a: 4_000_000, taux: 0.3 },
  { de: 4_000_000, a: 8_000_000, taux: 0.35 },
  { de: 8_000_000, a: 13_500_000, taux: 0.37 },
  { de: 13_500_000, a: 50_000_000, taux: 0.4 },
  { de: 50_000_000, a: Infinity, taux: 0.43 },
];

/** Réduction pour charges de famille (art. 174) : taux, minimum et maximum annuels. */
export const REDUCTION_CHARGES_FAMILLE: Record<string, { taux: number; min: number; max: number }> = {
  "1": { taux: 0, min: 0, max: 0 },
  "1.5": { taux: 0.10, min: 100_000, max: 300_000 },
  "2": { taux: 0.15, min: 200_000, max: 650_000 },
  "2.5": { taux: 0.20, min: 300_000, max: 1_100_000 },
  "3": { taux: 0.25, min: 400_000, max: 1_650_000 },
  "3.5": { taux: 0.30, min: 500_000, max: 2_030_000 },
  "4": { taux: 0.35, min: 600_000, max: 2_490_000 },
  "4.5": { taux: 0.40, min: 700_000, max: 2_755_000 },
  "5": { taux: 0.45, min: 800_000, max: 3_180_000 },
};

/** Abattement forfaitaire pour frais professionnels : 30 % du brut, plafonné à 900 000 FCFA par an. */
export const ABATTEMENT_TAUX = 0.3;
export const ABATTEMENT_PLAFOND = 900_000;

/**
 * Nombre de parts fiscales (CGI) :
 * célibataire, divorcé ou veuf sans enfant à charge : 1 ; marié sans enfant : 1,5 ;
 * célibataire ou divorcé avec 1 enfant : 1,5 ; marié ou veuf avec 1 enfant : 2 ;
 * + 0,5 par enfant supplémentaire ; + 0,5 si le conjoint n'a pas de revenus imposables ;
 * 5 parts au maximum, 1,5 pour un non-résident.
 */
export function partsFiscales(emp: Pick<HrEmployee, "situation_famille" | "enfants" | "conjoint_sans_revenu" | "non_resident">): number {
  const enfants = Math.max(0, Math.floor(emp.enfants || 0));
  const sit = (emp.situation_famille || "").toLowerCase();
  const marie = sit.startsWith("mari");
  const veuf = sit.startsWith("veu");
  let parts: number;
  if (marie) parts = 1.5 + 0.5 * enfants + (emp.conjoint_sans_revenu ? 0.5 : 0);
  else if (veuf) parts = enfants > 0 ? 1.5 + 0.5 * enfants : 1;
  else parts = 1 + 0.5 * enfants; // célibataire / divorcé
  parts = Math.min(parts, 5);
  if (emp.non_resident) parts = Math.min(parts, 1.5);
  return parts;
}

/** Impôt brut annuel selon le barème (art. 173). */
export function baremeIR(revenuImposableAnnuel: number): number {
  return BAREME_IR.reduce((t, b) => t + Math.max(0, Math.min(revenuImposableAnnuel, b.a) - b.de) * b.taux, 0);
}

/**
 * Impôt sur le revenu annuel d'un salarié : brut annuel − abattement 30 % (≤ 900 000),
 * arrondi au millier inférieur, barème, puis réduction pour charges de famille ;
 * l'impôt ne peut excéder 43 % du revenu imposable.
 */
export function impotSurRevenuAnnuel(brutAnnuel: number, parts: number): number {
  const abattement = Math.min(brutAnnuel * ABATTEMENT_TAUX, ABATTEMENT_PLAFOND);
  const revenuImposable = Math.max(0, Math.floor((brutAnnuel - abattement) / 1000) * 1000);
  const impotBrut = baremeIR(revenuImposable);
  const cle = String(Math.min(5, Math.max(1, Math.round(parts * 2) / 2)));
  const r = REDUCTION_CHARGES_FAMILLE[cle] ?? REDUCTION_CHARGES_FAMILLE["1"];
  const reduction = r.taux === 0 ? 0 : Math.min(Math.max(impotBrut * r.taux, r.min), r.max);
  const impot = Math.max(0, impotBrut - reduction);
  return Math.min(impot, revenuImposable * 0.43);
}

export function calculerPaie(emp: HrEmployee, p: PayrollParams, refDate?: Date): PayrollResult {
  const anc = getAnciennete(emp.date_entree, refDate);
  const ancRate = getTauxAnciennete(anc);
  const primeAnc = (emp.salaire_base || 0) * ancRate;

  const TH = 173.33;
  const tauxHoraire = (emp.salaire_base || 0) / TH;

  const mtHS115 = (emp.hs_115 || 0) * tauxHoraire * 1.15;
  const mtHS140 = (emp.hs_140 || 0) * tauxHoraire * 1.40;
  const mtHS160 = (emp.hs_160 || 0) * tauxHoraire * 1.60;
  const mtHS200 = (emp.hs_200 || 0) * tauxHoraire * 2.00;
  const totalHS = mtHS115 + mtHS140 + mtHS160 + mtHS200;

  const retAbsence = (emp.heures_absence || 0) * tauxHoraire;
  const indMaladie = (emp.heures_abs_maladie || 0) * tauxHoraire * (emp.taux_maladie || 0);
  const primePanier = (emp.nb_paniers || 0) * 3000;
  const indKilometrique = emp.ind_kilometrique || 0;

  const brut = (emp.salaire_base || 0) + (emp.sursalaire || 0) + primeAnc + totalHS - retAbsence + indMaladie;

  const partsIR = partsFiscales(emp);
  const ir = impotSurRevenuAnnuel(brut * 12, partsIR) / 12;

  const partsTRIMFCap = Math.min(1 + (emp.femmes || 0), 5);
  const trimf = calculerTRIMF(brut, partsTRIMFCap);

  const baseRG = p.IPRES_RG.plafond ? Math.min(brut, p.IPRES_RG.plafond) : brut;
  const ipresRG_s = baseRG * p.IPRES_RG.taux * p.IPRES_RG.tauxSalarial;
  const ipresRG_p = baseRG * p.IPRES_RG.taux * p.IPRES_RG.tauxPatronal;

  const baseRC = emp.statut === "cadres"
    ? (p.IPRES_RCC.plafond ? Math.min(brut, p.IPRES_RCC.plafond) : brut)
    : 0;
  const ipresRC_s = baseRC * p.IPRES_RCC.taux * p.IPRES_RCC.tauxSalarial;
  const ipresRC_p = baseRC * p.IPRES_RCC.taux * p.IPRES_RCC.tauxPatronal;

  const baseCSS = p.CSS_AF.plafond ? Math.min(brut, p.CSS_AF.plafond) : brut;
  const css_af = baseCSS * p.CSS_AF.taux;
  const css_at = baseCSS * p.CSS_AT.taux;

  const cfce = brut * p.CFCE.taux;

  const ipm_s = brut * p.IPM.taux * p.IPM.tauxSalarial;
  const ipm_p = brut * p.IPM.taux * p.IPM.tauxPatronal;

  // BRS : retenue sur prestations de services non salariées — sans objet sur un salaire (taux 0 par défaut).
  const brs = brut * p.BRS.taux * p.BRS.tauxSalarial;

  const avanceTabaski = emp.avance_tabaski || 0;
  const avanceCaisse = emp.avance_caisse || 0;
  const avanceFinanciere = emp.avance_financiere || 0;
  const retCooperative = emp.ret_cooperative || 0;
  const fraisMedicaux = emp.frais_medicaux || 0;
  const totalAvances = avanceTabaski + avanceCaisse + avanceFinanciere + retCooperative + fraisMedicaux;

  const totalRet = ir + trimf + brs + ipresRG_s + ipresRC_s + ipm_s;
  const chargesPat = cfce + ipresRG_p + ipresRC_p + css_af + css_at + ipm_p;
  const transport = p.transport.valeur || 0;
  const net = brut - totalRet + transport + primePanier + indKilometrique - totalAvances;
  const masse = brut + chargesPat;

  return {
    salaireBase: emp.salaire_base, sursalaire: emp.sursalaire,
    primeAnc, brut, ir, trimf, brs, ipresRG_s, ipresRC_s, ipm_s, totalRet,
    cfce, ipresRG_p, ipresRC_p, css_af, css_at, ipm_p, chargesPat,
    transport, net, masse, anc, ancRate, baseCSS, partsIR, partsTRIMFCap,
    tauxHoraire, retAbsence, indMaladie, mtHS115, mtHS140, mtHS160, mtHS200, totalHS,
    primePanier, indKilometrique, totalAvances,
    avanceTabaski, avanceCaisse, avanceFinanciere, retCooperative, fraisMedicaux,
  };
}

export const fmtXOF = (n: number): string => new Intl.NumberFormat("fr-FR").format(Math.round(n || 0));

/** Totaux comptables d'une paie (ventilation SYSCOHADA de l'écriture générée à la validation). */
export interface PayrollAccountingTotals {
  brut: number;
  indemnites: number; // transport, panier, kilométrique (non imposables, hors brut)
  impots: number; // IR + TRIMF + BRS retenus à la source → 4471
  ipres_s: number; // IPRES part salariale → 432
  ipm_s: number; // IPM part salariale → 433
  avances: number; // avances et retenues diverses récupérées → 421
  ipres_p: number; // IPRES part patronale → 432
  ipm_p: number; // IPM part patronale → 433
  css: number; // CSS prestations familiales + accidents du travail → 4311
  cfce: number; // contribution forfaitaire employeur → 641 / 4472
  net: number;
}

export function payrollAccountingTotals(paies: PayrollResult[]): PayrollAccountingTotals {
  const r = (n: number) => Math.round(n);
  const sum = (f: (p: PayrollResult) => number) => r(paies.reduce((s, p) => s + (f(p) || 0), 0));
  return {
    brut: sum((p) => p.brut),
    indemnites: sum((p) => (p.transport || 0) + (p.primePanier || 0) + (p.indKilometrique || 0)),
    impots: sum((p) => p.ir + p.trimf + p.brs),
    ipres_s: sum((p) => p.ipresRG_s + p.ipresRC_s),
    ipm_s: sum((p) => p.ipm_s),
    avances: sum((p) => p.totalAvances || 0),
    ipres_p: sum((p) => p.ipresRG_p + p.ipresRC_p),
    ipm_p: sum((p) => p.ipm_p),
    css: sum((p) => p.css_af + p.css_at),
    cfce: sum((p) => p.cfce),
    net: sum((p) => p.net),
  };
}
