// Modèles de contrats G-SenPaie (CDI, CDD, convention de stage avec annexe de confidentialité), repris sans modification du texte.
import type { Employee, Entreprise } from "./payroll";
import type { Contrat } from "./contrat";
import { fmt } from "./payroll";
import { escapeHtml, safeImageUrl, dateFr } from "./utils";

/**
 * Modèles de contrats : CDI, CDD (même base que le CDI) et Stage (avec annexe de confidentialité).
 * Chaque bloc de texte porte la classe « blk » : la génération PDF ne coupe jamais un bloc entre deux pages.
 * Toutes les valeurs saisies sont échappées avant insertion dans le HTML.
 */
export interface ContratOptions {
  /** Représentant légal de l'employeur */
  representant?: string;
  qualiteRepresentant?: string;
  /** CDD : motif du recours (obligatoire pour un CDD) */
  motifCdd?: string;
  /** Stage : diplôme préparé ou obtenu, mission confiée, télétravail */
  diplome?: string;
  missionStage?: string;
  teletravail?: boolean;
  /** Lieu de signature, par défaut Dakar */
  lieuSignature?: string;
  /** Date de signature (AAAA-MM-JJ), par défaut la date de début */
  dateSignature?: string;
  /** Horaires de travail ou de stage */
  horaires?: string;
}

const PT = "...............................";
const e = escapeHtml;
const v = (s: unknown, vide = PT) => { const t = String(s ?? "").trim(); return t ? `<b>${e(t)}</b>` : vide; };

const STYLE = {
  page: "font-family:'Times New Roman',Georgia,serif;padding:0 55px;color:#000;background:#fff;width:684px;font-size:12px;line-height:1.55;",
  h1: "text-align:center;font-size:17px;font-weight:bold;margin:0 0 2px;",
  h2: "text-align:center;font-size:13px;font-weight:bold;margin:2px 0 14px;",
  p: "margin:0 0 9px;text-align:justify;",
};

function entete(ent: Entreprise): string {
  const logo = safeImageUrl(ent.logo);
  const coord = [ent.adresse, ent.telephone && `Tél : ${ent.telephone}`, ent.email, ent.ninea && `NINEA : ${ent.ninea}`, ent.rccm && `RCCM : ${ent.rccm}`].filter(Boolean).map(e).join(" · ");
  return `<div class="blk" style="text-align:center;margin-bottom:14px;">
    ${logo ? `<img src="${logo}" style="max-height:50px;max-width:160px;margin-bottom:4px;" crossorigin="anonymous"/><br/>` : ""}
    <b style="font-size:13px;">${e(ent.nom || "")}</b><br/><span style="font-size:10px;color:#444;">${coord}</span>
  </div>`;
}

function blk(html: string): string { return `<div class="blk" style="${STYLE.p}">${html}</div>`; }
function art(n: number, titre: string, corps: string): string {
  return `<div class="blk" style="${STYLE.p}"><b><u>Article ${n}</u> : ${titre}</b><br/>${corps}</div>`;
}

function signatures(colonnes: { titre: string; note?: string }[]): string {
  return `<div class="blk" style="margin-top:14px;">
    <table style="width:100%;font-size:11px;text-align:center;border-collapse:collapse;"><tr>
      ${colonnes.map((c) => `<td style="width:${Math.floor(100 / colonnes.length)}%;vertical-align:top;"><b>${c.titre}</b><div style="min-height:74px;font-size:10px;font-style:italic;margin-top:2px;">${c.note || ""}</div><div style="height:46px;"></div><div style="border-top:1px solid #000;margin:0 14px;"></div></td>`).join("")}
    </tr></table></div>`;
}

function representant(ent: Entreprise, o: ContratOptions) {
  return { rep: (o.representant || "").trim(), qualite: (o.qualiteRepresentant || "").trim() || "Directeur Général" };
}

function employeurPhrase(ent: Entreprise, o: ContratOptions): string {
  const { rep, qualite } = representant(ent, o);
  return `L'entreprise <b>${e(ent.nom || PT)}</b>${ent.formeJuridique ? `, ${e(ent.formeJuridique)}${ent.capital ? ` au capital de ${e(ent.capital)}` : ""}` : ""}${ent.ninea ? `, NINEA ${e(ent.ninea)}` : ""}${ent.rccm ? `, RCCM ${e(ent.rccm)}` : ""}, dont le siège se trouve à ${v(ent.adresse)}, représentée aux fins des présentes par ${rep ? `M. <b>${e(rep)}</b>` : PT}, en sa qualité de <b>${e(qualite)}</b>`;
}

function remunerationLignes(emp: Employee, c: Contrat) {
  const base = emp.salaireBase || 0;
  const sur = emp.sursalaire || 0;
  const transport = 26000;
  const autres = Math.max(0, (c.remuneration || 0) - base - sur);
  return { base, sur, transport, autres, total: base + sur + transport + autres };
}

const REF_CODE = "de la législation sociale sénégalaise (loi n° 2026-18 portant Code du travail), de la Convention collective applicable et des règlements qui en découlent";

// ─────────────────────────── CDI / CDD ───────────────────────────
function contratTravail(emp: Employee, c: Contrat, ent: Entreprise, o: ContratOptions): string {
  const cdd = c.type === "CDD";
  const r = remunerationLignes(emp, c);
  const lieu = o.lieuSignature || "Dakar";
  let n = 0;
  const A = (titre: string, corps: string) => art(++n, titre, corps);
  const duree = cdd
    ? `Le présent contrat est conclu pour une <b>durée déterminée</b>, du <b>${dateFr(c.dateDebut)}</b> au <b>${dateFr(c.dateFin)}</b>. Il prend fin de plein droit à l'échéance du terme, sans préavis, sous réserve des indemnités éventuellement prévues par la loi. Conformément à l'article 100 du Code du travail, sa durée ne peut excéder deux (2) ans ; il n'est renouvelable qu'une seule fois, par accord écrit des parties déposé à l'inspection du travail avant son exécution (art. 103), et la durée cumulée des contrats à durée déterminée ne peut excéder quatre (4) ans, au-delà de quoi le contrat est réputé à durée indéterminée (art. 101).`
    : `Le présent contrat est conclu pour une <b>durée indéterminée</b>. Il prend effet à compter du <b>${dateFr(c.dateDebut)}</b>.`;

  const parts: string[] = [
    entete(ent),
    `<div class="blk"><h1 style="${STYLE.h1}">CONTRAT DE TRAVAIL</h1><h2 style="${STYLE.h2}">À DURÉE ${cdd ? "DÉTERMINÉE" : "INDÉTERMINÉE"}</h2></div>`,
    blk(`<p style="text-align:center;margin:0;"><b>ENTRE LES SOUSSIGNÉS</b></p>`),
    blk(`${employeurPhrase(ent, o)}.<br/>Ci-après désigné « <b>L'Employeur</b> », <b>D'UNE PART,</b>`),
    blk(`<p style="text-align:center;margin:0;"><b>ET</b></p>`),
    blk(`Nom et prénoms du travailleur : ${v(`${emp.nom} ${emp.prenom}`)}<br/>
      Date et lieu de naissance : ${v(`${dateFr(emp.dateNaissance)}${emp.lieuNaissance ? " à " + emp.lieuNaissance : ""}`)}<br/>
      Fils/Fille de : ${v(emp.filiationPere)} et de ${v(emp.filiationMere)}<br/>
      Carte nationale d'identité n° : ${v(emp.numeroCni)}<br/>
      Nationalité : ${v(emp.nationalite)}<br/>
      Situation de famille : ${v(emp.situationFamille)}${emp.enfants ? `, ${e(emp.enfants)} enfant(s)` : ""}<br/>
      Adresse complète : ${v(emp.residence || emp.adresse)}<br/>
      Profession : ${v(emp.fonction)}<br/>
      Date de l'engagement : <b>${dateFr(c.dateDebut)}</b><br/>
      Classification professionnelle : ${v(emp.categorie)}<br/>
      Convention collective : ${v(emp.convention)}<br/>
      Durée de travail : <b>${cdd ? `déterminée (jusqu'au ${dateFr(c.dateFin)})` : "indéterminée"}</b> — ${o.horaires?.trim() ? e(o.horaires.trim()) : "40 heures par semaine (173,33 heures par mois)"}<br/>
      Ci-après dénommé(e) « <b>Le Travailleur</b> », <b>D'AUTRE PART,</b>`),
    blk(`<b>Il a été convenu et arrêté ce qui suit :</b>`),
    A("OBJET DU CONTRAT", `Le présent contrat a pour objet de définir les droits et les obligations des contractants pendant la durée des fonctions que le travailleur exercera au service de l'entreprise au regard ${REF_CODE}.`),
    A("DURÉE DU CONTRAT", `${duree}${c.periodeEssaiMois ? `<br/>Le contrat est assorti d'une <b>période d'essai de ${e(c.periodeEssaiMois)} mois</b>, dans les limites fixées par la Convention collective.` : ""}`),
  ];
  if (cdd) {
    parts.push(A("MOTIF DU CONTRAT À DURÉE DÉTERMINÉE", `Le présent contrat est conclu pour le motif suivant : ${o.motifCdd?.trim() ? `<b>${e(o.motifCdd.trim())}</b>` : PT + PT}.`));
  }
  parts.push(
    A("DESCRIPTION DU POSTE ET LIEU D'EMPLOI", `Le travailleur ${v(`${emp.prenom} ${emp.nom}`)}, qui accepte, exercera les fonctions de ${v(emp.fonction)}. ${cdd ? "" : "Celles-ci sont susceptibles d'évolution eu égard au développement du service et concerneront tous les aspects s'attachant directement ou indirectement aux spécifications du poste et correspondant aux capacités du travailleur. "}Le lieu d'emploi est ${v(c.lieuTravail)}.`),
    A("CONDITIONS DE SERVICE", `Pendant la durée de validité du présent contrat, le travailleur s'engage à consacrer toute son activité professionnelle à son employeur, selon les directives qui lui seront données par écrit ou verbalement. Il respectera scrupuleusement les obligations relatives au secret professionnel. Le travailleur déclare n'être lié à aucun autre employeur et être libre de tout engagement pouvant porter préjudice à la bonne marche du service.`),
    A("RÉMUNÉRATION", `Le salaire brut mensuel est ainsi décomposé :<ul style="margin:4px 0 4px 22px;padding:0;list-style:disc;">
      <li>Salaire de base : <b>${fmt(r.base)} FCFA</b></li>
      <li>Sursalaire : <b>${fmt(r.sur)} FCFA</b></li>
      <li>Indemnité de transport : <b>${fmt(r.transport)} FCFA</b></li>
      ${r.autres > 0 ? `<li>Autres éléments : <b>${fmt(r.autres)} FCFA</b></li>` : ""}</ul>
      Soit un total de <b>${fmt(r.total)} FCFA</b>, payable mensuellement à terme échu, sous déduction des cotisations et impôts légaux.`),
    A("CONGÉS ET RUPTURE", cdd
      ? `Le travailleur bénéficie des congés payés dans les conditions prévues par le Code du travail et la Convention collective. En cas de rupture anticipée, les dispositions légales et conventionnelles applicables au contrat à durée déterminée s'appliquent.`
      : `Le travailleur bénéficie des congés payés dans les conditions prévues par le Code du travail et la Convention collective. Chacune des parties peut mettre fin au contrat dans le respect du préavis et des formalités prévus par la loi et la Convention collective.`),
  );
  if (c.clausesParticulieres?.trim()) {
    parts.push(A("CLAUSES PARTICULIÈRES", e(c.clausesParticulieres.trim()).replace(/\n/g, "<br/>")));
  }
  parts.push(
    A("LITIGES – CONTESTATIONS", `Toutes contestations, tous litiges relatifs à l'interprétation ou à l'exécution du présent contrat doivent faire l'objet d'un règlement amiable. Au cas où un tel règlement ne peut être obtenu à propos du différend, compétence est donnée aux juridictions sociales de Dakar.`),
    blk(`<div style="text-align:right;">Fait en <b>quatre (4) exemplaires</b> à ${e(lieu)}, le ${dateFr(o.dateSignature || c.dateDebut)}.</div>`),
    signatures([
      { titre: "Le Travailleur", note: "(Signature précédée de la mention manuscrite « Lu et approuvé »)" },
      { titre: "L'Inspecteur du Travail" },
      { titre: "L'Employeur", note: "(Signature &amp; cachet)" },
    ]),
  );
  return `<div class="page" style="${STYLE.page}">${parts.join("")}</div>`;
}

// ─────────────────────────── Stage ───────────────────────────
function contratStage(emp: Employee, c: Contrat, ent: Entreprise, o: ContratOptions): string {
  const f = emp.sexe === "F";
  const civ = f ? "Madame" : "Monsieur";
  const stag = f ? "la Stagiaire" : "le Stagiaire";
  const Stag = f ? "La Stagiaire" : "Le Stagiaire";
  const lieu = o.lieuSignature || "Dakar";
  const { rep, qualite } = representant(ent, o);
  const nomEmployeur = e(ent.nom || PT);
  const repLigne = rep ? `<b>${e(rep)}</b>` : PT;
  const mission = o.missionStage?.trim() || emp.fonction;
  let n = 0;
  const A = (titre: string, corps: string) => art(++n, titre, corps);
  const mode = o.teletravail
    ? `Le stage s'effectuera exclusivement en <b>télétravail</b>. ${Stag} réalisera ses missions depuis son lieu de résidence ou tout autre lieu approprié garantissant des conditions optimales de confidentialité, de sécurité et de productivité. ${Stag} demeure tenu${f ? "e" : ""} de se rendre disponible à distance durant les plages horaires suivantes : ${v(o.horaires)}, et de répondre promptement aux sollicitations de l'Employeur. ${f ? "Elle" : "Il"} pourra être exceptionnellement convoqué${f ? "e" : ""} à participer, en présentiel, à des réunions, entretiens professionnels ou activités liées au projet, sur demande préalable de l'Employeur.`
    : `Le stage s'effectuera en <b>présentiel</b> à ${v(c.lieuTravail)}, selon les horaires suivants : ${v(o.horaires)}. ${Stag} respectera le règlement intérieur et les consignes de sécurité de l'Employeur.`;

  const signatureBloc = signatures([
    { titre: "Pour l'Employeur", note: `${nomEmployeur}<br/>Nom : ${rep ? e(rep) : PT}<br/>Fonction : ${e(qualite)}<br/>Signature &amp; cachet` },
    { titre: Stag, note: `Nom : ${e(`${emp.nom} ${emp.prenom}`)}<br/>Signature précédée de « Lu et approuvé »` },
  ]);

  const principal = [
    entete(ent),
    `<div class="blk"><h1 style="${STYLE.h1}">CONTRAT DE STAGE</h1></div>`,
    blk(`<b>ENTRE :</b>`),
    blk(`<b>${nomEmployeur}</b>${ent.ninea ? `, NINEA ${e(ent.ninea)}` : ""}${ent.rccm ? `, RCCM ${e(ent.rccm)}` : ""}, sise à ${v(ent.adresse)}, représentée par son ${e(qualite)}, ${rep ? `Monsieur ${repLigne}` : repLigne}, ci-après dénommée l'<b>Employeur</b>.<br/><i>D'une part,</i>`),
    blk(`<b>ET</b>`),
    blk(`${civ} : ${v(`${emp.nom} ${emp.prenom}`)}<br/>
      Né${f ? "e" : ""} le : ${v(dateFr(emp.dateNaissance) === "—" ? "" : dateFr(emp.dateNaissance))}${emp.lieuNaissance ? ` à <b>${e(emp.lieuNaissance)}</b>` : ""}<br/>
      Demeurant : ${v(emp.residence || emp.adresse)}<br/>
      Téléphone : ${v(emp.telephone)}<br/>
      Carte d'identité n° : ${v(emp.numeroCni)}<br/>
      <i>D'autre part,</i>`),
    A("Objet", `Le présent contrat a pour objet de définir les conditions selon lesquelles ${stag} effectuera un stage en entreprise au sein de ${nomEmployeur} en qualité de ${v(mission)}, en vue de sa montée en compétence professionnelle.`),
    A("Durée", `DURÉE : du <b>${dateFr(c.dateDebut)}</b> au <b>${dateFr(c.dateFin)}</b>.<br/>DIPLÔME PRÉPARÉ OU OBTENU : ${v(o.diplome)}.`),
    A("Rémunération", `${Stag} percevra une indemnité forfaitaire de : <b>${fmt(c.remuneration || 0)} FCFA</b>.`),
    A("Conditions de travail et disponibilité", mode),
    A("Livrables et suivi des missions", `${Stag} s'engage à :<ul style="margin:4px 0 0 22px;padding:0;list-style:disc;"><li>transmettre un rapport hebdomadaire de ses activités ;</li><li>respecter les délais de livraison des tâches confiées ;</li><li>participer aux réunions d'équipe, en ligne ou en présentiel.</li></ul>`),
    A("Propriété intellectuelle", `Tous travaux, créations, documents, données, codes informatiques et livrables produits dans le cadre du stage restent la propriété exclusive de ${nomEmployeur}. Aucun droit d'exploitation n'est transféré à ${stag}.`),
    A("Restitution des accès et supports", `À la fin du stage ou à la demande de l'Employeur, ${stag} devra :<ul style="margin:4px 0 0 22px;padding:0;list-style:disc;"><li>restituer les comptes et accès mis à disposition ;</li><li>supprimer toutes données de l'Employeur de ses équipements.</li></ul>Une attestation de restitution pourra être exigée.`),
    A("Discipline et attitude professionnelle", `${Stag} s'engage à :<ul style="margin:4px 0 0 22px;padding:0;list-style:disc;"><li>respecter les valeurs et l'éthique de ${nomEmployeur} ;</li><li>adopter un comportement professionnel, y compris à distance ;</li><li>préserver l'image et la réputation de l'entreprise.</li></ul>`),
    A("Clause particulière", `Le présent contrat ne constitue pas une garantie d'embauche permanente. Toutefois, en cas de performance jugée satisfaisante et selon les besoins de l'entreprise, une proposition de contrat permanent pourra être envisagée. À défaut, ${stag} devra cesser ses fonctions à l'issue du présent contrat de stage.${c.clausesParticulieres?.trim() ? `<br/>${e(c.clausesParticulieres.trim()).replace(/\n/g, "<br/>")}` : ""}`),
    A("Clause de confidentialité", `Le présent contrat de stage est assorti d'un Accord de Confidentialité (Annexe 1). Cet accord entre en vigueur automatiquement et immédiatement à la date de signature du présent contrat, et s'applique pendant toute la durée du stage ainsi qu'après sa cessation, conformément aux dispositions dudit accord. La signature du présent contrat vaut acceptation intégrale des obligations de confidentialité par ${stag}.`),
    A("Droit applicable", `Le présent contrat est régi par le droit sénégalais. Tout litige sera soumis aux juridictions compétentes de Dakar.`),
    blk(`<b>SIGNATURES</b><br/>Fait à ${e(lieu)}, le ${dateFr(o.dateSignature || c.dateDebut)}<br/>En deux (2) exemplaires originaux`),
    signatureBloc,
  ].join("");

  const annexe = [
    entete(ent),
    `<div class="blk"><h1 style="${STYLE.h1}">ANNEXE 1 — ACCORD DE CONFIDENTIALITÉ</h1><h2 style="${STYLE.h2}">Contrat de stage – ${nomEmployeur}</h2></div>`,
    blk(`<b>ENTRE :</b><br/>${nomEmployeur}, sise à ${v(ent.adresse)}, représentée par ${rep ? `Monsieur ${repLigne}` : repLigne}, ${e(qualite)}, ci-après dénommée « l'Employeur »,`),
    blk(`<b>ET</b><br/>${civ} ${v(`${emp.nom} ${emp.prenom}`)}, ${f ? "Stagiaire" : "Stagiaire"} en qualité de ${v(mission)}, ci-après dénommé${f ? "e" : ""} « ${stag} ».<br/>Ensemble désignées « les Parties ».`),
    (() => { n = 0; return ""; })(),
    A("Objet", `Le présent accord vise à encadrer la protection et l'utilisation des informations auxquelles ${stag} aura accès dans l'exercice de ses fonctions au sein de ${nomEmployeur}.`),
    A("Informations confidentielles", `Sont considérées comme Informations Confidentielles, sans que cette liste soit exhaustive :<ul style="margin:4px 0 0 22px;padding:0;list-style:disc;"><li>documents internes, méthodes de travail, résultats, analyses, codes sources et développements informatiques ;</li><li>informations commerciales, stratégiques, financières, techniques ou organisationnelles ;</li><li>données relatives aux clients, bénéficiaires, partenaires, prestataires et projets en cours ;</li><li>accès aux plateformes, aux outils et à la communication interne ;</li><li>toutes informations non publiques appartenant à l'Employeur.</li></ul>`),
    A(`Obligations ${f ? "de la Stagiaire" : "du Stagiaire"}`, `${Stag} s'engage à :<ol style="margin:4px 0 0 22px;padding:0;list-style:decimal;"><li>ne divulguer aucune Information Confidentielle à un tiers sans autorisation écrite de l'Employeur ;</li><li>ne pas exploiter les données à des fins personnelles ou dans un autre cadre que le stage ;</li><li>utiliser des moyens sécurisés pour conserver les documents et données ;</li><li>signaler immédiatement tout incident de divulgation ou tentative d'accès non autorisée.</li></ol>Ces obligations s'appliquent y compris en télétravail.`),
    A("Propriété intellectuelle", `Tous résultats, productions ou créations (logiciels, fonctionnalités, supports, livrables) réalisés dans le cadre du stage sont la propriété exclusive de l'Employeur, sans contrepartie autre que l'indemnité de stage prévue au contrat. Aucun droit d'exploitation n'est cédé à ${stag}.`),
    A("Exceptions", `Les obligations ne s'appliquent pas aux informations :<ul style="margin:4px 0 0 22px;padding:0;list-style:disc;"><li>préalablement connues ${f ? "de la Stagiaire" : "du Stagiaire"} (preuve écrite requise) ;</li><li>devenues publiques sans faute de sa part ;</li><li>exigées par une autorité compétente, sous réserve de notification préalable à l'Employeur.</li></ul>`),
    A("Restitution et suppression des ressources", `À la fin du stage ou sur demande, ${stag} devra restituer tous accès, données, fichiers, documents fournis et supprimer toutes copies conservées sur ses appareils personnels.`),
    A("Durée et maintien de l'obligation", `L'obligation de confidentialité demeure en vigueur durant le stage et pendant trois (3) ans après sa cessation, quelle qu'en soit la cause.`),
    A("Sanctions en cas de violation", `Toute divulgation non autorisée pourra entraîner : la rupture immédiate du stage, sans préavis ; des poursuites civiles et/ou pénales ; la réparation financière du préjudice subi.`),
    A("Loi applicable et juridiction", `Le présent Accord est régi par le droit sénégalais. Les Parties s'efforceront de résoudre à l'amiable tout différend avant recours aux juridictions compétentes de Dakar.`),
    blk(`<b>SIGNATURES</b><br/>Fait à ${e(lieu)}, le ${dateFr(o.dateSignature || c.dateDebut)}<br/>En deux (2) exemplaires originaux`),
    signatureBloc,
  ].join("");

  return `<div class="page" style="${STYLE.page}">${principal}</div><div class="page" style="${STYLE.page}">${annexe}</div>`;
}

/** Toutes les données du contrat viennent de l'application (fiches entreprise, salarié et contrat) ; `options` peut les remplacer. */
function optionsDepuisDonnees(c: Contrat, ent: Entreprise, options: ContratOptions): ContratOptions {
  return {
    representant: ent.representant, qualiteRepresentant: ent.qualiteRepresentant,
    motifCdd: c.motif, diplome: c.diplome, missionStage: c.mission, teletravail: c.teletravail,
    lieuSignature: c.lieuSignature, horaires: c.horaires, dateSignature: c.dateSignature || undefined,
    ...Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)),
  };
}

/** HTML du contrat (CDI, CDD ou Stage) prêt à être converti en PDF ou en document Word */
export function buildContratHtml(emp: Employee, c: Contrat, ent: Entreprise, options: ContratOptions = {}): string {
  const o = optionsDepuisDonnees(c, ent, options);
  return c.type === "Stage" ? contratStage(emp, c, ent, o) : contratTravail(emp, c, ent, o);
}

export type OuSaisir = "entreprise" | "salarie" | "contrat";
export interface ChampManquant { libelle: string; ou: OuSaisir }

/** Informations indispensables pour que le contrat soit complet et prêt à signer (aucun pointillé). */
export function champsManquantsContrat(emp: Employee, c: Contrat, ent: Entreprise): ChampManquant[] {
  const m: ChampManquant[] = [];
  const vide = (x: unknown) => !String(x ?? "").trim();
  const cdd = c.type === "CDD", stage = c.type === "Stage";
  const E = (libelle: string, x: unknown) => { if (vide(x)) m.push({ libelle, ou: "entreprise" }); };
  const S = (libelle: string, x: unknown) => { if (vide(x)) m.push({ libelle, ou: "salarie" }); };
  const C = (libelle: string, x: unknown) => { if (vide(x)) m.push({ libelle, ou: "contrat" }); };
  E("Nom de l'entreprise", ent.nom); E("Adresse du siège", ent.adresse); E("NINEA", ent.ninea); E("RCCM", ent.rccm);
  E("Représentant légal", ent.representant); E("Qualité du représentant", ent.qualiteRepresentant);
  S("Date de naissance", emp.dateNaissance); S("Lieu de naissance", emp.lieuNaissance); S("Nationalité", emp.nationalite);
  S("Adresse", emp.adresse); S("Numéro de carte d'identité", emp.numeroCni); S("Poste / fonction", emp.fonction);
  if (stage) S("Téléphone", emp.telephone); else { S("Classification professionnelle (catégorie)", emp.categorie); S("Filiation : nom du père", emp.filiationPere); S("Filiation : nom de la mère", emp.filiationMere); }
  C("Date de début", c.dateDebut); C("Lieu de travail", c.lieuTravail);
  if (!(c.remuneration > 0)) m.push({ libelle: "Rémunération", ou: "contrat" });
  if (cdd || stage) C("Date de fin", c.dateFin);
  if (cdd) C("Motif du CDD", c.motif);
  if (stage) { C("Diplôme préparé ou obtenu", c.diplome); C("Mission du stagiaire", c.mission); C("Horaires du stage", c.horaires); }
  C("Lieu de signature", c.lieuSignature); C("Date de signature", c.dateSignature);
  return m;
}

/** Nom de fichier : contrat_CDI_MATRICULE (sans caractères spéciaux) */
export function nomFichierContrat(c: Pick<Contrat, "type" | "matricule">, ext: "pdf" | "doc"): string {
  return `contrat_${c.type}_${String(c.matricule).replace(/[^A-Za-z0-9_-]/g, "")}.${ext}`;
}

/** Télécharge le contrat au format Word (HTML ouvert par Word, modifiable) */
export function telechargerContratWord(html: string, filename: string): void {
  const doc = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Contrat</title>
<style>@page{size:A4;margin:2cm} body{font-family:'Times New Roman',serif;font-size:12pt} .page{width:auto !important;padding:0 !important} .page + .page{page-break-before:always}</style></head><body>${html}</body></html>`;
  const blob = new Blob(["﻿", doc], { type: "application/msword" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
