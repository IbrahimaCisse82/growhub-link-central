// Repris de G-SenPaie (IbrahimaCisse82/g-senpaie-app, commit 9dd99e2), sans modification.
/**
 * Livre de paie archivé et rapports comptables (format du classeur
 * « Ecritures salaires SYSCOHADA » et du journal Sage 100 du cabinet).
 * Les montants historiques sont conservés tels qu'ils figurent sur les bulletins
 * d'origine : ils ne sont jamais recalculés avec les barèmes actuels.
 */
import type { PayrollResult } from "./payroll";

/** Une ligne du livre de paie, dans l'ordre exact des colonnes du classeur */
export const LIVRE_COLONNES = [
  ["periode", "Période"], ["annee", "Année"], ["mois", "Mois"], ["matricule", "Matricule"],
  ["prenom", "Prénom"], ["nom", "Nom"], ["hs200", "HS200%"], ["th", "TH"],
  ["base", "SALAIRE DE BASE"], ["sursalaire", "SURSALAIRE"], ["prime", "PRIME D'ANCIENNETE"],
  ["absences", "Retenues Absences"], ["hs115m", "MT HS115%"], ["hs140m", "MT HS140%"],
  ["hs160m", "MT HS160%"], ["hs200m", "MT HS200%"], ["brut", "BRUT"], ["ir", "Impôt sur le revenu"],
  ["trimf", "Retenue T.R.I.M.F"], ["cfce", "C.F.C.E."], ["brs", "BRS(5%)"], ["totalVrs", "Total VRS"],
  ["baseIpresRg", "BASE IPRES RG"], ["ipresRgSal", "I.P.R.E.S R.G part salarié"],
  ["ipresRgPat", "I.P.R.E.S R.G. part patronale"], ["totalIpresRg", "totalIPRES RG"],
  ["baseIpresRc", "BASE IPRES RC"], ["ipresRcSal", "I.P.R.E.S R.C. part salarié"],
  ["ipresRcPat", "I.P.R.E.S R.C. part patronale"], ["totalIpresRc", "TOTALIPRES RC"],
  ["totalIpres", "Total IPRES"], ["baseCss", "BASE CSS"], ["cssAf", "CSS A.F."], ["cssAt", "CSS A.T."],
  ["totalCss", "Total CSS"], ["baseIpm", "Base IPM"], ["ipmSal", "IPM PART SALARIALE"],
  ["ipmPat", "IPM PAR PATRONALE"], ["totalIpm", "TOTAL IPM"], ["totalRetenues", "TOTAL RETENUES"],
  ["chargesPat", "CHARGES PATRONALES"], ["totalCotisation", "Total cotisation"],
  ["remNette", "Remunération nette"], ["transport", "indemnité detransport"],
  ["appointM1", "appoint m-1"], ["appointM", "appoint m"], ["net", "NET A PAYER"],
  ["source", "Fichier source"], ["statut", "Statut"],
] as const;

type Cle = (typeof LIVRE_COLONNES)[number][0];
type TexteCle = "periode" | "matricule" | "prenom" | "nom" | "source" | "statut";
export type LigneLivre = { [K in Exclude<Cle, TexteCle>]: number } & { [K in TexteCle]: string };

export const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

const finDeMois = (annee: number, mois: number) => new Date(Date.UTC(annee, mois, 0)).toISOString().slice(0, 10);

/** Ligne du livre à partir d'un bulletin calculé par l'application (mois 1-12) */
export function ligneDepuisPaie(p: PayrollResult, o: { annee: number; mois: number; matricule: string; prenom: string; nom: string }): LigneLivre {
  const r = Math.round;
  const totalIpresRg = r(p.ipresRG_s) + r(p.ipresRG_p);
  const totalIpresRc = r(p.ipresRC_s) + r(p.ipresRC_p);
  const brut = r(p.brut), net = r(p.net), transport = r(p.transport);
  // Total patronal = somme des lignes arrondies, comme sur le bulletin
  const chargesPat = [p.cfce, p.ipresRG_p, p.ipresRC_p, p.css_af, p.css_at, p.ipm_p].reduce((a, v) => a + r(v), 0);
  return {
    periode: finDeMois(o.annee, o.mois), annee: o.annee, mois: o.mois, matricule: o.matricule, prenom: o.prenom, nom: o.nom,
    hs200: 0, th: r(p.tauxHoraire), base: r(p.salaireBase), sursalaire: r(p.sursalaire), prime: r(p.primeAnc), absences: r(p.retAbsence),
    hs115m: r(p.mtHS115), hs140m: r(p.mtHS140), hs160m: r(p.mtHS160), hs200m: r(p.mtHS200), brut,
    ir: r(p.ir), trimf: r(p.trimf), cfce: r(p.cfce), brs: r(p.brs), totalVrs: r(p.ir) + r(p.trimf) + r(p.cfce) + r(p.brs),
    baseIpresRg: r(p.baseIPRES_RG), ipresRgSal: r(p.ipresRG_s), ipresRgPat: r(p.ipresRG_p), totalIpresRg,
    baseIpresRc: r(p.baseIPRES_RC), ipresRcSal: r(p.ipresRC_s), ipresRcPat: r(p.ipresRC_p), totalIpresRc,
    totalIpres: totalIpresRg + totalIpresRc, baseCss: r(p.baseCSS), cssAf: r(p.css_af), cssAt: r(p.css_at),
    totalCss: r(p.css_af) + r(p.css_at), baseIpm: r(p.ipm_s) + r(p.ipm_p) ? r(p.baseIPM) : 0, ipmSal: r(p.ipm_s), ipmPat: r(p.ipm_p),
    totalIpm: r(p.ipm_s) + r(p.ipm_p), totalRetenues: r(p.totalRet), chargesPat,
    totalCotisation: r(p.totalRet) + chargesPat, remNette: brut - r(p.totalRet), transport,
    appointM1: 0, appointM: 0, net, source: "G-SENPAIE", statut: "OK",
  };
}

const n = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
/** Normalise une ligne enregistrée (valeurs manquantes → 0) */
export function normaliserLigne(d: Record<string, unknown>): LigneLivre {
  const out: Record<string, unknown> = {};
  for (const [k] of LIVRE_COLONNES) {
    out[k] = ["periode", "matricule", "prenom", "nom", "source", "statut"].includes(k) ? String(d[k] ?? "") : n(d[k]);
  }
  return out as LigneLivre;
}

export const trierLignes = (l: LigneLivre[]) =>
  [...l].sort((a, b) => a.annee - b.annee || a.mois - b.mois || a.matricule.localeCompare(b.matricule));

/* ---------------- Récap mensuel ---------------- */
export const RECAP_ENTETES = ["Période", "Année", "Mois", "Salaire de base", "Sursalaire", "Heures sup. (montants)", "Retenues absences", "Prime d'ancienneté", "Brut", "Indemnité de transport", "IR", "TRIMF", "CFCE", "BRS", "IPRES RG salarié", "IPRES RG patronal", "IPRES RC salarié", "IPRES RC patronal", "CSS AF", "CSS AT", "IPM salarié", "IPM patronal", "Appoint m-1", "Appoint m", "Total retenues", "Charges patronales", "Rémunération nette", "Net à payer", "Total débit (hors arrondi)", "Total crédit (hors arrondi)", "Écart débit − crédit", "Statut"];

export interface RecapMois {
  periode: string; annee: number; mois: number; base: number; sursalaire: number; hs: number; absences: number; prime: number;
  brut: number; transport: number; ir: number; trimf: number; cfce: number; brs: number; ipresRgSal: number; ipresRgPat: number;
  ipresRcSal: number; ipresRcPat: number; cssAf: number; cssAt: number; ipmSal: number; ipmPat: number; appointM1: number;
  appointM: number; totalRetenues: number; chargesPat: number; remNette: number; net: number; debit: number; credit: number; ecart: number; statut: string;
}

export function recapMensuel(lignes: LigneLivre[]): RecapMois[] {
  const groupes = new Map<string, LigneLivre[]>();
  for (const l of trierLignes(lignes)) {
    const k = `${l.annee}-${l.mois}`;
    groupes.set(k, [...(groupes.get(k) ?? []), l]);
  }
  return [...groupes.values()].map((g) => {
    const s = (f: (l: LigneLivre) => number) => g.reduce((a, l) => a + f(l), 0);
    const r = {
      periode: g[0].periode, annee: g[0].annee, mois: g[0].mois,
      base: s((l) => l.base), sursalaire: s((l) => l.sursalaire), hs: s((l) => l.hs115m + l.hs140m + l.hs160m + l.hs200m),
      absences: s((l) => l.absences), prime: s((l) => l.prime), brut: s((l) => l.brut), transport: s((l) => l.transport),
      ir: s((l) => l.ir), trimf: s((l) => l.trimf), cfce: s((l) => l.cfce), brs: s((l) => l.brs),
      ipresRgSal: s((l) => l.ipresRgSal), ipresRgPat: s((l) => l.ipresRgPat), ipresRcSal: s((l) => l.ipresRcSal), ipresRcPat: s((l) => l.ipresRcPat),
      cssAf: s((l) => l.cssAf), cssAt: s((l) => l.cssAt), ipmSal: s((l) => l.ipmSal), ipmPat: s((l) => l.ipmPat),
      appointM1: s((l) => l.appointM1), appointM: s((l) => l.appointM), totalRetenues: s((l) => l.totalRetenues),
      chargesPat: s((l) => l.chargesPat), remNette: s((l) => l.remNette), net: s((l) => l.net),
      debit: 0, credit: 0, ecart: 0, statut: "",
    };
    r.debit = r.base + r.sursalaire + r.hs + r.prime + r.transport + r.ipresRgPat + r.ipresRcPat + r.cssAf + r.cssAt + r.ipmPat + r.cfce + r.appointM - r.absences;
    r.credit = r.ir + r.trimf + r.cfce + r.brs + r.ipresRgSal + r.ipresRgPat + r.ipresRcSal + r.ipresRcPat + r.cssAf + r.cssAt + r.ipmSal + r.ipmPat + r.appointM1 + r.net;
    r.ecart = r.debit - r.credit;
    r.statut = g.some((l) => l.statut !== "OK") ? "INCOMPLET (PDF illisible)" : Math.abs(r.ecart) <= 5 ? "OK" : "ÉCART À ANALYSER";
    return r;
  });
}

/* ---------------- Plan de comptes ---------------- */
export const COMPTES_PAIE: [string, string, "D" | "C", string, string][] = [
  ["SAL", "Salaires : base + sursalaire + heures sup. − absences", "D", "6611", "Appointements, salaires et commissions"],
  ["PRIME", "Prime d'ancienneté", "D", "6612", "Primes et gratifications"],
  ["TRANSP", "Indemnité de transport", "D", "6634", "Indemnités de transport"],
  ["CS_IPRES", "Charges patronales IPRES (RG + RC)", "D", "6641", "Charges sociales sur rémunération du personnel national"],
  ["CS_CSS", "Charges patronales CSS (AF + AT)", "D", "6641", "Charges sociales sur rémunération du personnel national"],
  ["CS_IPM", "Charges patronales IPM", "D", "6641", "Charges sociales sur rémunération du personnel national"],
  ["CFCE_CH", "CFCE (charge employeur)", "D", "6413", "Taxes sur appointements et salaires"],
  ["APP_M", "Appoint du mois", "D", "4211", "Personnel, avances"],
  ["ARR_D", "Écart d'arrondi (débit)", "D", "6588", "Autres charges diverses"],
  ["IR", "Impôt sur le revenu retenu", "C", "4472", "Impôts sur salaires"],
  ["TRIMF", "TRIMF retenue", "C", "4472", "Impôts sur salaires"],
  ["CFCE_D", "CFCE à payer", "C", "4478", "Autres impôts et contributions"],
  ["BRS", "BRS (5 %)", "C", "4478", "Autres impôts et contributions"],
  ["IPRES_RG", "IPRES régime général (part salariale + patronale)", "C", "4313", "Caisse de retraite obligatoire"],
  ["IPRES_RC", "IPRES régime cadres (part salariale + patronale)", "C", "432", "Caisses de retraite complémentaire"],
  ["CSS_AF", "CSS prestations familiales", "C", "4311", "Prestations familiales"],
  ["CSS_AT", "CSS accidents du travail", "C", "4312", "Accidents de travail"],
  ["IPM", "IPM (part salariale + patronale)", "C", "4333", "Assurances et organismes de santé"],
  ["APP_M1", "Appoint du mois précédent", "C", "4211", "Personnel, avances"],
  ["NET", "Net à payer", "C", "422", "Personnel, rémunérations dues"],
  ["ARR_C", "Écart d'arrondi (crédit)", "C", "7588", "Autres produits divers"],
];

export const COMPTES_SAGE: [string, string, string][] = [
  ["S_SAL", "66110000", "Rémunération directe versée"], ["S_PRIME", "66120000", "Prime d'ancienneté"],
  ["S_TRANSP", "66340000", "Indemnités forfaitaires"], ["S_422C", "42200000", "Personnel rémunération due"],
  ["S_422D", "42200000", "Personnel rémunération due (retenues)"], ["S_IPRES_RG_S", "43130000", "IPRES RG"],
  ["S_IPRES_RC_S", "43200000", "IPRES RC"], ["S_IR", "44720000", "Impôt sur le revenu"], ["S_TRIMF", "44720000", "TRIMF"],
  ["S_IPM_S", "43330000", "IPM part salariale"], ["S_BRS", "44780000", "BRS"], ["S_CS", "66400000", "CHARGES SOCIALES"],
  ["S_IPRES_RG_P", "43130000", "IPRES RG PATRONALE"], ["S_IPRES_RC_P", "43200000", "IPRES RC PATRONALE"],
  ["S_AF", "43110000", "PRESTATION FAMILIALE"], ["S_AT", "43120000", "ACCIDENTS DE TRAVAIL"],
  ["S_IPM_P", "43330000", "IPM part patronale"], ["S_CFCE_CH", "64130000", "Taxes sur appointements et salaires"],
  ["S_CFCE_D", "44780000", "CFCE à payer"],
];

/* ---------------- Journal de paie SYSCOHADA (une pièce par mois) ---------------- */
export interface EcritureJournal { piece: string; date: string; journal: string; compte: string; intitule: string; libelle: string; debit: number | null; credit: number | null; code: string; statut: string }

export function journalPaie(recap: RecapMois[]): EcritureJournal[] {
  const out: EcritureJournal[] = [];
  for (const r of recap) {
    const montants: Record<string, number> = {
      SAL: r.base + r.sursalaire + r.hs - r.absences, PRIME: r.prime, TRANSP: r.transport,
      CS_IPRES: r.ipresRgPat + r.ipresRcPat, CS_CSS: r.cssAf + r.cssAt, CS_IPM: r.ipmPat, CFCE_CH: r.cfce, APP_M: r.appointM,
      IR: r.ir, TRIMF: r.trimf, CFCE_D: r.cfce, BRS: r.brs, IPRES_RG: r.ipresRgSal + r.ipresRgPat, IPRES_RC: r.ipresRcSal + r.ipresRcPat,
      CSS_AF: r.cssAf, CSS_AT: r.cssAt, IPM: r.ipmSal + r.ipmPat, APP_M1: r.appointM1, NET: r.net,
    };
    if (r.ecart < 0) montants.ARR_D = -r.ecart;
    if (r.ecart > 0) montants.ARR_C = r.ecart;
    const piece = `PAIE-${r.annee}-${String(r.mois).padStart(2, "0")}`;
    const ordre = ["SAL", "PRIME", "TRANSP", "CS_IPRES", "CS_CSS", "CS_IPM", "CFCE_CH", "APP_M", "ARR_D", "IR", "TRIMF", "CFCE_D", "BRS", "IPRES_RG", "IPRES_RC", "CSS_AF", "CSS_AT", "IPM", "APP_M1", "NET", "ARR_C"];
    for (const code of ordre) {
      const m = montants[code] ?? 0;
      if (!m) continue;
      const c = COMPTES_PAIE.find((x) => x[0] === code)!;
      out.push({ piece, date: r.periode, journal: "PAIE", compte: c[3], intitule: c[4], libelle: `Salaires ${MOIS_FR[r.mois - 1]} ${r.annee} – ${c[1]}`, debit: c[2] === "D" ? m : null, credit: c[2] === "C" ? m : null, code, statut: r.statut });
    }
  }
  return out;
}

/* ---------------- Journal Sage (une pièce par salarié et par mois, date au 25) ---------------- */
export interface EcritureSage { annee: number; mois: number; jour: number; date: string; piece: string; matricule: string; salarie: string; compte: string; libelle: string; debit: number | null; credit: number | null; code: string }

const titre = (s: string) => s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
export const nomSage = (l: LigneLivre) => `${titre(l.prenom)} ${l.nom.toUpperCase()}`;

export function journalSage(lignes: LigneLivre[]): EcritureSage[] {
  const rangs = [...new Set(lignes.map((l) => l.matricule))].sort();
  const out: EcritureSage[] = [];
  for (const l of trierLignes(lignes)) {
    const m: Record<string, [number, "D" | "C"]> = {
      S_SAL: [l.base + l.sursalaire + l.hs115m + l.hs140m + l.hs160m + l.hs200m - l.absences, "D"], S_PRIME: [l.prime, "D"],
      S_TRANSP: [l.transport, "D"], S_422C: [l.brut + l.transport, "C"], S_422D: [l.totalRetenues, "D"],
      S_IPRES_RG_S: [l.ipresRgSal, "C"], S_IPRES_RC_S: [l.ipresRcSal, "C"], S_IR: [l.ir, "C"], S_TRIMF: [l.trimf, "C"],
      S_IPM_S: [l.ipmSal, "C"], S_BRS: [l.brs, "C"], S_CS: [l.ipresRgPat + l.ipresRcPat + l.cssAf + l.cssAt + l.ipmPat, "D"],
      S_IPRES_RG_P: [l.ipresRgPat, "C"], S_IPRES_RC_P: [l.ipresRcPat, "C"], S_AF: [l.cssAf, "C"], S_AT: [l.cssAt, "C"],
      S_IPM_P: [l.ipmPat, "C"], S_CFCE_CH: [l.cfce, "D"], S_CFCE_D: [l.cfce, "C"],
    };
    const piece = `${String(l.annee).slice(2)}${String(l.mois).padStart(2, "0")}-${rangs.indexOf(l.matricule) + 1}`;
    for (const [code, compte, libelle] of COMPTES_SAGE) {
      const [v, sens] = m[code];
      if (!v) continue;
      out.push({ annee: l.annee, mois: l.mois, jour: 25, date: `${l.annee}-${String(l.mois).padStart(2, "0")}-25`, piece, matricule: l.matricule, salarie: nomSage(l), compte, libelle, debit: sens === "D" ? v : null, credit: sens === "C" ? v : null, code });
    }
  }
  return out;
}

/* ---------------- Balance ---------------- */
export const BALANCE_COMPTES: [string, string][] = [
  ["66110000", "Rémunération directe versée"], ["66120000", "Prime d'ancienneté"], ["66340000", "Indemnités forfaitaires (transport)"],
  ["66400000", "Charges sociales"], ["64130000", "Taxes sur appointements et salaires (CFCE)"], ["42200000", "Personnel, rémunérations dues"],
  ["43130000", "IPRES régime général"], ["43200000", "IPRES régime cadres"], ["43110000", "CSS prestations familiales"],
  ["43120000", "CSS accidents du travail"], ["43330000", "IPM"], ["44720000", "Impôts sur salaires (IR, TRIMF)"],
  ["44780000", "CFCE et autres impôts à payer"],
];

export function balance(ecritures: EcritureSage[]) {
  return BALANCE_COMPTES.map(([compte, intitule]) => {
    const e = ecritures.filter((x) => x.compte === compte);
    const debit = e.reduce((a, x) => a + (x.debit ?? 0), 0);
    const credit = e.reduce((a, x) => a + (x.credit ?? 0), 0);
    return { compte, intitule, debit, credit, soldeD: Math.max(debit - credit, 0), soldeC: Math.max(credit - debit, 0) };
  });
}

/* ---------------- Synthèse annuelle ---------------- */
export const SYNTHESE_ENTETES = ["Année", "Salaires (base+sursal.+HS−abs.)", "Prime d'ancienneté", "Brut", "Indemnité de transport", "Charges patronales (IPRES+CSS+IPM)", "CFCE", "TRIMF + IR", "Retenues IPRES/IPM salariales", "Net à payer", "Coût total employeur", "Mois incomplets"];

export function syntheseAnnuelle(recap: RecapMois[]) {
  const annees = [...new Set(recap.map((r) => r.annee))].sort();
  return annees.map((a) => {
    const g = recap.filter((r) => r.annee === a);
    const s = (f: (r: RecapMois) => number) => g.reduce((x, r) => x + f(r), 0);
    const sal = s((r) => r.base + r.sursalaire + r.hs - r.absences), prime = s((r) => r.prime), brut = s((r) => r.brut), transport = s((r) => r.transport);
    const charges = s((r) => r.ipresRgPat + r.ipresRcPat + r.cssAf + r.cssAt + r.ipmPat), cfce = s((r) => r.cfce);
    return { annee: String(a), sal, prime, brut, transport, charges, cfce, impots: s((r) => r.trimf + r.ir), retSal: s((r) => r.ipresRgSal + r.ipresRcSal + r.ipmSal), net: s((r) => r.net), cout: brut + transport + charges + cfce, incomplets: g.filter((r) => r.statut.startsWith("INCOMPLET")).length };
  });
}
