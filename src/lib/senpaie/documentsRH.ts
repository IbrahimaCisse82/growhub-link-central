// Documents RH G-SenPaie (src/components/senpaie/SortiesPage.tsx, commit 9dd99e2) : attestations de travail,
// de salaire et de présence, reçu pour solde de tout compte. Texte repris sans modification, sauf ajouts marqués [GrowHub] ;
// seule la mise en forme est extraite dans des fonctions pures, testables, sans dépendance à l'écran.
// Toutes les valeurs saisies sont échappées avant insertion dans le HTML.
import { escapeHtml as e, dateFr } from "./utils";

const fmt = (n: number): string => new Intl.NumberFormat("fr-FR").format(Math.round(n || 0));

export type TypeAttestation = "travail" | "salaire" | "presence";
export const TITRES_ATTESTATION: Record<TypeAttestation, string> = {
  travail: "ATTESTATION DE TRAVAIL",
  salaire: "ATTESTATION DE SALAIRE",
  presence: "ATTESTATION DE PRÉSENCE",
};
/** [GrowHub] Document remis à la sortie (salarié qui a quitté l'entreprise). */
export const TITRE_CERTIFICAT = "CERTIFICAT DE TRAVAIL";

export interface EntrepriseDoc { nom: string; adresse: string; telephone?: string; ninea?: string; lieu?: string; signataire?: string; qualite?: string }

// [GrowHub] Le signataire saisi dans Paramètres › Entreprise remplace « responsable » ; sans lui, texte G-SenPaie d'origine.
function intro(ent: EntrepriseDoc, soc: string): string {
  return ent.signataire ? `Je soussigné(e), <b>${e(ent.signataire)}</b>, ${e(ent.qualite || "représentant(e)")} de la société ${soc}` : `Je soussigné(e), responsable de la société ${soc}`;
}
// [GrowHub] Naissance inconnue : la mention est omise plutôt qu'imprimée « né(e) le — à — ».
function naissance(s: SalarieDoc): string {
  if (!s.dateNaissance) return "";
  return `, né(e) le ${dateFr(s.dateNaissance)}${s.lieuNaissance ? ` à ${e(s.lieuNaissance)}` : ""}`;
}
export interface SalarieDoc {
  prenom: string; nom: string; matricule: string; fonction: string; statut?: string; contrat?: string;
  dateNaissance?: string; lieuNaissance?: string; dateEntree: string; dateSortie?: string;
}

/** Corps de l'attestation (aussi affiché dans l'aperçu). */
export function corpsAttestation(type: TypeAttestation, s: SalarieDoc, ent: EntrepriseDoc, salaire?: { brut: number; net: number }): string {
  const soc = `<b>${e(ent.nom || "—")}</b>`;
  const qui = `<b>${e(s.prenom)} ${e(s.nom)}</b>`;
  if (type === "travail") {
    return `${intro(ent, soc)}, atteste par la présente que ${qui}${naissance(s)}, est employé(e) au sein de notre entreprise en qualité de <b>${e(s.fonction)}</b> depuis le <b>${dateFr(s.dateEntree)}</b>${s.dateSortie ? ` jusqu'au <b>${dateFr(s.dateSortie)}</b>` : ""} sous contrat <b>${e(s.contrat || "—")}</b>.<br/><br/>La présente attestation est délivrée à l'intéressé(e) pour servir et valoir ce que de droit.`;
  }
  if (type === "salaire") {
    return `${intro(ent, soc)}, atteste par la présente que ${qui}, matricule ${e(s.matricule)}, employé(e) en qualité de <b>${e(s.fonction)}</b> depuis le <b>${dateFr(s.dateEntree)}</b>, perçoit un salaire brut mensuel de <b>${fmt(salaire?.brut ?? 0)} FCFA</b> et un salaire net de <b>${fmt(salaire?.net ?? 0)} FCFA</b>.<br/><br/>La présente attestation est délivrée pour servir et valoir ce que de droit.`;
  }
  return `${intro(ent, soc)}, atteste par la présente que ${qui}, matricule ${e(s.matricule)}, est effectivement présent(e) au sein de notre entreprise à ce jour, en qualité de <b>${e(s.fonction)}</b> depuis le <b>${dateFr(s.dateEntree)}</b>.<br/><br/>La présente attestation est délivrée pour servir et valoir ce que de droit.`;
}

/** [GrowHub] Certificat de travail remis à la sortie : dates d'entrée et de sortie, emploi occupé. */
export function corpsCertificat(s: SalarieDoc, ent: EntrepriseDoc): string {
  const soc = `<b>${e(ent.nom || "—")}</b>`;
  const qui = `<b>${e(s.prenom)} ${e(s.nom)}</b>`;
  return `${intro(ent, soc)}, certifie que ${qui}${naissance(s)}, a été employé(e) au sein de notre entreprise du <b>${dateFr(s.dateEntree)}</b> au <b>${dateFr(s.dateSortie)}</b> en qualité de <b>${e(s.fonction)}</b>.<br/><br/>Le présent certificat est délivré à l'intéressé(e) pour servir et valoir ce que de droit.`;
}

function signature(ent: EntrepriseDoc, lieuDate: string): string {
  const nom = ent.signataire ? `<br/><b>${e(ent.signataire)}</b>${ent.qualite ? `<br/>${e(ent.qualite)}` : ""}` : "";
  return `<div class="blk" style="margin-top:80px;font-size:12px;text-align:right;">
        ${lieuDate}<br/><br/><br/>
        Signature &amp; cachet${nom}
      </div>`;
}

function page(ent: EntrepriseDoc, titre: string, corps: string, dateDoc: string): string {
  return `<div class="page" style="font-family:Georgia,serif;padding:50px 60px;color:#111;background:#fff;width:674px;min-height:1000px;">
      <div class="blk" style="text-align:center;margin-bottom:40px;">
        <div style="font-size:14px;font-weight:bold;">${e(ent.nom || "—")}</div>
        <div style="font-size:10px;color:#666;">${e(ent.adresse || "")}${ent.telephone ? " · Tél : " + e(ent.telephone) : ""}${ent.ninea ? " · NINEA " + e(ent.ninea) : ""}</div>
      </div>
      <h1 class="blk" style="text-align:center;text-decoration:underline;font-size:18px;letter-spacing:2px;margin:40px 0;">${titre}</h1>
      <div class="blk" style="font-size:13px;line-height:1.8;text-align:justify;margin-top:30px;">${corps}</div>
      ${signature(ent, `Fait à ${e(ent.lieu || ent.adresse || "Dakar")}, le ${dateFr(dateDoc)}`)}
    </div>`;
}

export function certificatHtml(s: SalarieDoc, ent: EntrepriseDoc, dateDoc: string): string {
  return page(ent, TITRE_CERTIFICAT, corpsCertificat(s, ent), dateDoc);
}

/** Attestation complète (en-tête de l'entreprise, titre, corps, lieu, date, signature). */
export function attestationHtml(type: TypeAttestation, s: SalarieDoc, ent: EntrepriseDoc, dateDoc: string, salaire?: { brut: number; net: number }): string {
  return page(ent, TITRES_ATTESTATION[type], corpsAttestation(type, s, ent, salaire), dateDoc);
}

export type MotifSTC = "demission" | "licenciement" | "fin_cdd" | "retraite" | "autre";
const MOTIFS: Record<MotifSTC, string> = { licenciement: "Licenciement", demission: "Démission", retraite: "Départ à la retraite", fin_cdd: "Fin de CDD", autre: "Autre" };

export interface MontantsSTC {
  anciennete: number; salaireReference: number;
  salaireProrata: number; joursDernierMois: number;
  preavisMois: number; indPreavis: number;
  joursConges: number; indConges: number;
  brutSoumis: number; ir: number; trimf: number; ipres: number; ipm: number;
  indLicenciement: number; netAPayer: number;
}

/** Reçu pour solde de tout compte (CCNI 2019 art. 72, 75 et 80). */
export function soldeToutCompteHtml(s: SalarieDoc, ent: EntrepriseDoc, dateSortie: string, motif: MotifSTC, m: MontantsSTC, dateDoc: string): string {
  const td = "border:1px solid #999;padding:5px;";
  const ligne = (l: string, v: string, style = "") => `<tr style="${style}"><td style="${td}">${l}</td><td style="${td}text-align:right;">${v}</td></tr>`;
  return `<div class="page" style="font-family:Arial,sans-serif;padding:30px;color:#111;background:#fff;width:734px;">
      <h1 class="blk" style="text-align:center;margin:0 0 5px;font-size:18px;">SOLDE DE TOUT COMPTE</h1>
      <div class="blk" style="text-align:center;font-size:11px;color:#555;margin-bottom:25px;">Code du travail (loi n° 2026-18) et Convention collective nationale interprofessionnelle de 2019 (art. 72, 75 et 80)</div>
      <div class="blk" style="margin-bottom:18px;font-size:12px;">
        <b>Employeur :</b> ${e(ent.nom || "—")}${ent.ninea ? " · NINEA " + e(ent.ninea) : ""}<br/>
        <b>Salarié :</b> ${e(s.prenom)} ${e(s.nom)} · Matricule ${e(s.matricule)}<br/>
        <b>Emploi :</b> ${e(s.fonction)} · <b>Statut :</b> ${e(s.statut || "—")}<br/>
        <b>Date d'embauche :</b> ${dateFr(s.dateEntree)} · <b>Date de sortie :</b> ${dateFr(dateSortie)}<br/>
        <b>Motif :</b> ${MOTIFS[motif]} · <b>Ancienneté :</b> ${m.anciennete} an(s)
      </div>
      <table class="blk" style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead><tr style="background:#f0f0f0;"><th style="border:1px solid #999;padding:6px;text-align:left;">Élément</th><th style="border:1px solid #999;padding:6px;text-align:right;">Montant (FCFA)</th></tr></thead>
        <tbody>
          ${m.salaireProrata ? ligne(`Salaire du mois de sortie (${m.joursDernierMois} j / 30)`, fmt(m.salaireProrata)) : ""}
          ${ligne(`Indemnité compensatrice de préavis (${m.preavisMois} mois)`, fmt(m.indPreavis))}
          ${ligne(`Indemnité compensatrice de congés payés (${Math.max(0, m.joursConges)} j)`, fmt(m.indConges))}
          ${ligne("Total soumis à l'IR et aux cotisations", fmt(m.brutSoumis), "background:#f7f7f7;font-weight:bold;")}
          ${ligne("– Impôt sur le revenu (IR)", `– ${fmt(m.ir)}`)}
          ${ligne("– TRIMF", `– ${fmt(m.trimf)}`)}
          ${ligne("– IPRES part salariale", `– ${fmt(m.ipres)}`)}
          ${m.ipm ? ligne("– IPM part salariale", `– ${fmt(m.ipm)}`) : ""}
          ${ligne(`${motif === "retraite" ? "Indemnité de départ à la retraite" : "Indemnité de licenciement"} (non soumise, montant légal)`, fmt(m.indLicenciement))}
          <tr style="background:#e8f5e9;font-weight:bold;"><td style="border:1px solid #999;padding:6px;">NET À PAYER</td><td style="border:1px solid #999;padding:6px;text-align:right;">${fmt(m.netAPayer)}</td></tr>
        </tbody>
      </table>
      <p class="blk" style="font-size:10px;color:#555;margin-top:6px;">Salaire de référence : ${fmt(m.salaireReference)} FCFA/mois · ancienneté ${m.anciennete} an(s). Retenues calculées comme une paie mensuelle ; la régularisation annuelle de l'IR intervient sur la déclaration annuelle des salaires.</p>
      <div class="blk" style="margin-top:30px;font-size:11px;">
        Le présent reçu est délivré pour solde de tout compte. Toute contestation devra intervenir dans les délais légaux.<br/><br/><br/>
        Fait à ${e(ent.lieu || ent.adresse || "Dakar")}, le ${dateFr(dateDoc)}<br/><br/><br/>
        <table style="width:100%;"><tr><td style="width:50%;">Signature de l'employeur${ent.signataire ? `<br/><b>${e(ent.signataire)}</b>${ent.qualite ? `, ${e(ent.qualite)}` : ""}` : ""}</td><td style="width:50%;">Signature du salarié<br/>(« Lu et approuvé, bon pour solde de tout compte »)</td></tr></table>
      </div>
    </div>`;
}
