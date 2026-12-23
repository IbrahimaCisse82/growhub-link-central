// ══════════════════════════════════════════════════════════════════════════════
// Funnels de candidature : schéma de formulaire (sections, champs, logique
// conditionnelle), validation, correspondance avec la fiche candidature.
// Fonctions pures, partagées par le constructeur, le formulaire public et les tests.
// ══════════════════════════════════════════════════════════════════════════════

import { SECTORS, STARTUP_STAGES } from "./sectors";
import { tr, trf } from "./phrases";

export type FieldType =
  | "short_text" | "long_text" | "email" | "phone" | "url" | "number" | "date"
  | "single_choice" | "multiple_choice" | "dropdown" | "checkbox" | "file_link" | "file_upload";

export const FIELD_TYPES: { type: FieldType; label: string }[] = [
  { type: "short_text", label: "Texte court" },
  { type: "long_text", label: "Texte long" },
  { type: "email", label: "E-mail" },
  { type: "phone", label: "Téléphone" },
  { type: "url", label: "Lien (site web)" },
  { type: "number", label: "Nombre" },
  { type: "date", label: "Date" },
  { type: "single_choice", label: "Choix unique" },
  { type: "multiple_choice", label: "Choix multiples" },
  { type: "dropdown", label: "Liste déroulante" },
  { type: "checkbox", label: "Case à cocher (accord, attestation)" },
  { type: "file_link", label: "Document (lien de partage)" },
  { type: "file_upload", label: "Fichier déposé (PDF, Word, Excel, image — 10 Mo)" },
];

/** Fichier déposé dans le compartiment privé « application-files » : réponse « fichier:<chemin>|<nom d'origine> ». */
export const PREFIXE_FICHIER = "fichier:";
export const TAILLE_MAX_FICHIER = 10 * 1024 * 1024;
export const TYPES_FICHIER = [
  "application/pdf", "image/png", "image/jpeg", "image/webp",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
];
export const estFichier = (v: unknown): v is string => typeof v === "string" && v.startsWith(PREFIXE_FICHIER);
export function lireFichier(v: string): { chemin: string; nom: string } {
  const [chemin, nom] = v.slice(PREFIXE_FICHIER.length).split("|");
  return { chemin, nom: nom || chemin.split("/").pop() || "fichier" };
}
/** Chemin de dépôt sûr : « <préfixe>/<horodatage>-<aléa>-<nom nettoyé> » (3 segments exactement). */
export function cheminDepot(prefixe: string, nomBrut: string, maintenant = Date.now(), alea = Math.random().toString(36).slice(2, 8)): string {
  const nomFichier = nomBrut.split(/[\\/]/).pop() ?? "";
  const point = nomFichier.lastIndexOf(".");
  const ext = point > 0 ? nomFichier.slice(point + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) : "";
  const base = (point > 0 ? nomFichier.slice(0, point) : nomFichier).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "document";
  return `${prefixe}/${maintenant}-${alea}-${base}${ext ? "." + ext : ""}`;
}

export const CHOICE_TYPES: FieldType[] = ["single_choice", "multiple_choice", "dropdown"];

/** Champs de la fiche candidature alimentés par une réponse du formulaire. */
export type CoreKey = "full_name" | "email" | "phone" | "startup_name" | "sector" | "stage" | "website" | "pitch" | "motivation";
export const CORE_FIELDS: { key: CoreKey; label: string; required: boolean }[] = [
  { key: "full_name", label: "Nom du porteur", required: true },
  { key: "email", label: "E-mail du porteur", required: true },
  { key: "startup_name", label: "Nom de l'entreprise", required: true },
  { key: "phone", label: "Téléphone", required: false },
  { key: "sector", label: "Secteur", required: false },
  { key: "stage", label: "Stade", required: false },
  { key: "website", label: "Site web", required: false },
  { key: "pitch", label: "Présentation (pitch)", required: false },
  { key: "motivation", label: "Motivation", required: false },
];

export type ConditionOp = "equals" | "not_equals" | "contains" | "not_empty" | "empty";
export interface FieldCondition { field: string; op: ConditionOp; value?: string }

export interface FunnelField {
  id: string;
  type: FieldType;
  label: string;
  help?: string;
  required: boolean;
  options?: string[];
  maps_to?: CoreKey;
  max_length?: number;
  condition?: FieldCondition | null;
  /** Version anglaise facultative (les réponses gardent la valeur d'origine : options traduites à l'affichage seulement) */
  en?: { label?: string; help?: string; options?: string[] };
}
export interface FunnelSection { id: string; title: string; description?: string; condition?: FieldCondition | null; fields: FunnelField[]; en?: { title?: string; description?: string } }
export interface FunnelSchema { sections: FunnelSection[]; /** Titre et présentation de l'appel en anglais */ en?: { title?: string; description?: string } }

/** Texte affiché selon la langue : version anglaise si demandée et renseignée, sinon le texte d'origine. */
export function libelle(locale: string, fr: string | undefined, en: string | undefined): string {
  return locale === "en" && en && en.trim() ? en : (fr ?? "");
}
/** Libellé affiché d'une option (même position dans la liste anglaise), la valeur enregistrée restant l'originale. */
export function libelleOption(locale: string, f: FunnelField, option: string): string {
  if (locale !== "en" || !f.en?.options?.length) return option;
  const i = (f.options ?? []).indexOf(option);
  const t = i >= 0 ? f.en.options[i] : undefined;
  return t && t.trim() ? t : option;
}
export type Answers = Record<string, string | string[] | boolean | number | null | undefined>;

export const uid = (p = "f") => `${p}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

/** Identifiant d'URL : minuscules, sans accents, tirets. */
export function slugify(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "appel";
}

export function isEmpty(v: Answers[string]): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "boolean") return v === false;
  return false;
}

/** Une condition est vraie si la réponse du champ cible la satisfait (champ masqué = réponse vide). */
export function conditionMet(c: FieldCondition | null | undefined, answers: Answers): boolean {
  if (!c || !c.field) return true;
  const v = answers[c.field];
  const val = (c.value ?? "").trim().toLowerCase();
  const asList = Array.isArray(v) ? v.map(x => String(x).toLowerCase()) : v === undefined || v === null ? [] : [String(v).toLowerCase()];
  switch (c.op) {
    case "empty": return isEmpty(v);
    case "not_empty": return !isEmpty(v);
    case "equals": return asList.includes(val);
    case "not_equals": return !asList.includes(val);
    case "contains": return asList.some(x => x.includes(val));
    default: return true;
  }
}

/** Champs effectivement affichés (section et champ visibles), dans l'ordre. Les conditions en chaîne sont respectées. */
export function visibleFields(schema: FunnelSchema, answers: Answers): FunnelField[] {
  const out: FunnelField[] = [];
  const effectives: Answers = {};
  for (const s of schema.sections ?? []) {
    if (!conditionMet(s.condition, effectives)) continue;
    for (const f of s.fields ?? []) {
      if (!conditionMet(f.condition, effectives)) continue;
      out.push(f);
      effectives[f.id] = answers[f.id];
    }
  }
  return out;
}

export function visibleSections(schema: FunnelSchema, answers: Answers): FunnelSection[] {
  const ids = new Set(visibleFields(schema, answers).map(f => f.id));
  return (schema.sections ?? []).filter(s => s.fields.some(f => ids.has(f.id)));
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const URL_RE = /^https?:\/\/[^\s.]+\.[^\s]{2,}$/i;
const PHONE = /^[+0-9 ().-]{6,20}$/;

/** Erreurs par champ visible (les champs masqués ne sont jamais exigés). */
export function validateAnswers(schema: FunnelSchema, answers: Answers): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of visibleFields(schema, answers)) {
    const v = answers[f.id];
    if (f.required && isEmpty(v)) { errors[f.id] = f.type === "checkbox" ? tr("Cette case doit être cochée.") : tr("Réponse obligatoire."); continue; }
    if (isEmpty(v)) continue;
    const s = typeof v === "string" ? v.trim() : "";
    if (f.type === "email" && !EMAIL.test(s)) errors[f.id] = tr("Adresse e-mail invalide.");
    else if ((f.type === "url" || f.type === "file_link") && !URL_RE.test(s)) errors[f.id] = tr("Lien invalide (commencez par https://).");
    else if (f.type === "file_upload" && !estFichier(v)) errors[f.id] = tr("Déposez un fichier.");
    else if (f.type === "phone" && !PHONE.test(s)) errors[f.id] = tr("Numéro de téléphone invalide.");
    else if (f.type === "number" && (typeof v === "string" ? isNaN(Number(s)) : typeof v !== "number")) errors[f.id] = tr("Nombre attendu.");
    else if (CHOICE_TYPES.includes(f.type) && f.options?.length) {
      const list = Array.isArray(v) ? v : [String(v)];
      if (list.some(x => !f.options!.includes(String(x)))) errors[f.id] = tr("Choix invalide.");
    }
    if (!errors[f.id] && f.max_length && typeof v === "string" && v.length > f.max_length) errors[f.id] = trf("{n} caractères au maximum.", { n: f.max_length });
  }
  return errors;
}

/** Réponses nettoyées : seuls les champs visibles sont conservés (une réponse masquée ensuite n'est pas transmise). */
export function cleanAnswers(schema: FunnelSchema, answers: Answers): Answers {
  const out: Answers = {};
  for (const f of visibleFields(schema, answers)) if (!isEmpty(answers[f.id])) out[f.id] = answers[f.id];
  return out;
}

const asText = (v: Answers[string]) => Array.isArray(v) ? v.join(", ") : v === undefined || v === null ? "" : String(v);

/** Colonnes de la fiche candidature alimentées par les champs « maps_to ». */
export function coreValues(schema: FunnelSchema, answers: Answers): Partial<Record<CoreKey, string>> {
  const out: Partial<Record<CoreKey, string>> = {};
  for (const f of visibleFields(schema, answers)) if (f.maps_to && !isEmpty(answers[f.id])) out[f.maps_to] = asText(answers[f.id]).trim();
  // Le stade est enregistré sous le code de la plateforme (« Croissance » → « croissance »)
  if (out.stage) out.stage = STARTUP_STAGES.find(st => st.label.toLowerCase() === out.stage!.toLowerCase() || st.value === out.stage)?.value ?? out.stage;
  return out;
}

/** Problèmes de conception qui empêchent la publication. */
export function schemaProblems(schema: FunnelSchema): string[] {
  const p: string[] = [];
  const fields = (schema.sections ?? []).flatMap(s => s.fields);
  if (!fields.length) p.push("Le formulaire ne contient aucune question.");
  for (const c of CORE_FIELDS.filter(c => c.required)) {
    const f = fields.find(x => x.maps_to === c.key);
    if (!f) p.push(`Aucune question ne renseigne « ${c.label} ».`);
    else if (!f.required || f.condition) p.push(`La question « ${f.label} » (${c.label}) doit être obligatoire et toujours affichée.`);
  }
  const mapped = fields.filter(f => f.maps_to).map(f => f.maps_to);
  const dup = mapped.filter((k, i) => mapped.indexOf(k) !== i);
  if (dup.length) p.push(`Plusieurs questions renseignent « ${CORE_FIELDS.find(c => c.key === dup[0])?.label} ».`);
  for (const f of fields) {
    if (!f.label.trim()) p.push("Une question n'a pas d'intitulé.");
    if (CHOICE_TYPES.includes(f.type) && !(f.options ?? []).filter(o => o.trim()).length) p.push(`La question « ${f.label} » n'a aucun choix.`);
  }
  // Une condition ne peut viser qu'une question placée avant
  const ordre = fields.map(f => f.id);
  for (const s of schema.sections ?? []) {
    const premier = s.fields[0] ? ordre.indexOf(s.fields[0].id) : 0;
    if (s.condition?.field && !(ordre.indexOf(s.condition.field) >= 0 && ordre.indexOf(s.condition.field) < premier)) p.push(`La condition de la section « ${s.title} » doit porter sur une question précédente.`);
    for (const f of s.fields) {
      if (f.condition?.field && !(ordre.indexOf(f.condition.field) >= 0 && ordre.indexOf(f.condition.field) < ordre.indexOf(f.id))) p.push(`La condition de « ${f.label} » doit porter sur une question précédente.`);
    }
  }
  return [...new Set(p)];
}

/** Formulaire de départ : les questions indispensables, déjà reliées à la fiche candidature. */
// Versions anglaises des listes standard (même ordre que SECTORS et STARTUP_STAGES)
export const SECTORS_EN: string[] = ["Agriculture", "Agritech", "Agri-food", "Crafts", "Cleantech", "Trade", "Construction", "Consulting",
  "Publishing / Media", "Education / EdTech", "Energy", "Environment", "Finance / Fintech", "Industry", "Logistics / Transport",
  "Fashion / Textile", "Digital / IT", "Food service", "Health / HealthTech", "Business services", "Tourism", "Water & Sanitation", "Other"];
export const STAGES_EN: string[] = ["Ideation", "Prototype", "MVP", "Incubation", "Acceleration", "Growth", "Scale-up"];

/** Formulaire proposé à la création d'un appel : questions standard, déjà bilingues (français / anglais). */
export function schemaParDefaut(): FunnelSchema {
  return {
    sections: [
      { id: uid("s"), title: "Le porteur de projet", en: { title: "The project lead" }, fields: [
        { id: uid(), type: "short_text", label: "Nom et prénom", en: { label: "Full name" }, required: true, maps_to: "full_name" },
        { id: uid(), type: "email", label: "Adresse e-mail", en: { label: "E-mail address" }, required: true, maps_to: "email" },
        { id: uid(), type: "phone", label: "Téléphone", en: { label: "Phone" }, required: false, maps_to: "phone" },
      ] },
      { id: uid("s"), title: "L'entreprise", en: { title: "The company" }, fields: [
        { id: uid(), type: "short_text", label: "Nom de l'entreprise ou du projet", en: { label: "Company or project name" }, required: true, maps_to: "startup_name" },
        { id: uid(), type: "dropdown", label: "Secteur", en: { label: "Sector", options: [...SECTORS_EN] }, required: false, maps_to: "sector", options: [...SECTORS] },
        { id: uid(), type: "single_choice", label: "Stade", en: { label: "Stage", options: [...STAGES_EN] }, required: false, maps_to: "stage", options: STARTUP_STAGES.map(st => st.label) },
        { id: uid(), type: "url", label: "Site web", en: { label: "Website" }, required: false, maps_to: "website" },
        { id: uid(), type: "long_text", label: "Présentez votre projet en quelques lignes", en: { label: "Describe your project in a few lines" }, required: true, maps_to: "pitch", max_length: 2000 },
      ] },
      { id: uid("s"), title: "Votre candidature", en: { title: "Your application" }, fields: [
        { id: uid(), type: "long_text", label: "Pourquoi candidatez-vous à cet appel ?", en: { label: "Why are you applying to this call?" }, required: false, maps_to: "motivation", max_length: 2000 },
        { id: uid(), type: "checkbox", label: "J'atteste l'exactitude des informations fournies", en: { label: "I certify that the information provided is accurate" }, required: true },
      ] },
    ],
  };
}

const ANGLAIS_STANDARD: Partial<Record<CoreKey, string>> = {
  full_name: "Full name", email: "E-mail address", phone: "Phone", startup_name: "Company or project name",
  sector: "Sector", stage: "Stage", website: "Website", pitch: "Describe your project in a few lines", motivation: "Why are you applying to this call?",
};
/** Complète la version anglaise des questions standard (fiche candidature) sans toucher aux traductions existantes.
 *  Renvoie le schéma et le nombre de questions complétées. */
export function completerAnglaisStandard(schema: FunnelSchema): { schema: FunnelSchema; n: number } {
  let n = 0;
  const sections = schema.sections.map(s => ({ ...s, fields: s.fields.map(f => {
    const label = f.maps_to ? ANGLAIS_STANDARD[f.maps_to] : undefined;
    if (!label || f.en?.label) return f;
    n += 1;
    const en: NonNullable<FunnelField["en"]> = { ...f.en, label };
    if (f.maps_to === "sector" && f.options) en.options = f.options.map(o => { const i = (SECTORS as readonly string[]).indexOf(o); return i >= 0 ? SECTORS_EN[i] : ""; });
    if (f.maps_to === "stage" && f.options) en.options = f.options.map(o => { const i = STARTUP_STAGES.findIndex(st => st.label === o); return i >= 0 ? STAGES_EN[i] : ""; });
    return { ...f, en };
  }) }));
  return { schema: { ...schema, sections }, n };
}

/** Ancien format du Funnel Builder (liste plate de champs) → schéma à sections. */
export function depuisAncienFormat(fields: unknown): FunnelSchema {
  if (!Array.isArray(fields) || !fields.length) return schemaParDefaut();
  const map: Record<string, FieldType> = { one_liner: "short_text", long_answer: "long_text", single_choice: "single_choice", dropdown: "dropdown", file_upload: "file_link", number: "number", date: "date", email: "email" };
  return { sections: [{ id: uid("s"), title: "Candidature", fields: fields.map((f: any) => ({
    id: f.id || uid(), type: map[f.type] ?? "short_text", label: String(f.label ?? "Question"), required: !!f.required,
    options: Array.isArray(f.options) ? f.options : undefined,
  })) }] };
}

/** Réponses lisibles pour les évaluateurs : intitulé → réponse, dans l'ordre du formulaire. */
export function reponsesLisibles(schema: FunnelSchema | null | undefined, answers: Answers | null | undefined): { label: string; value: string; section: string }[] {
  if (!answers) return [];
  const out: { label: string; value: string; section: string }[] = [];
  const vus = new Set<string>();
  for (const s of schema?.sections ?? []) for (const f of s.fields) {
    if (isEmpty(answers[f.id])) continue;
    vus.add(f.id);
    const v = answers[f.id];
    out.push({ section: s.title, label: f.label, value: typeof v === "boolean" ? (v ? "Oui" : "Non") : asText(v) });
  }
  for (const [k, v] of Object.entries(answers)) if (!vus.has(k) && !isEmpty(v)) out.push({ section: "Autres réponses", label: k, value: asText(v) });
  return out;
}

export type FunnelMessageKind = "submitted" | "next_round" | "interview" | "accepted" | "rejected";
export const MESSAGES_FUNNEL: { kind: FunnelMessageKind; label: string; quand: string; defaut: { subject: string; body: string } }[] = [
  { kind: "submitted", label: "Candidature reçue", quand: "dès la soumission du formulaire public", defaut: {
    subject: "Votre candidature à {{appel}} a bien été reçue",
    body: "Bonjour {{nom}},\n\nNous avons bien reçu la candidature de {{startup}} à l'appel {{appel}}. Notre équipe l'examinera et reviendra vers vous à chaque étape.\n\nSuivez votre dossier à tout moment : {{lien}}\n\nCordialement,\nL'équipe GROW HUB" } },
  { kind: "next_round", label: "Passage au tour suivant", quand: "quand la candidature entre dans un nouveau tour", defaut: {
    subject: "{{startup}} passe à l'étape « {{tour}} »",
    body: "Bonjour {{nom}},\n\nBonne nouvelle : la candidature de {{startup}} à l'appel {{appel}} passe à l'étape « {{tour}} ». Si un complément vous est demandé, vous le trouverez dans votre espace candidat : {{lien}}\n\nCordialement,\nL'équipe GROW HUB" } },
  { kind: "interview", label: "Entretien planifié", quand: "quand un entretien est planifié ou déplacé", defaut: {
    subject: "Entretien pour {{startup}} — {{appel}}",
    body: "Bonjour {{nom}},\n\nVotre entretien dans le cadre de l'appel {{appel}} est prévu le {{entretien}}.\n\nDétails et suivi de votre dossier : {{lien}}\n\nCordialement,\nL'équipe GROW HUB" } },
  { kind: "accepted", label: "Candidature retenue", quand: "quand la candidature est acceptée", defaut: {
    subject: "Félicitations : {{startup}} est retenue pour {{appel}}",
    body: "Bonjour {{nom}},\n\nNous avons le plaisir de vous annoncer que {{startup}} est retenue pour {{appel}}. Vous recevrez prochainement les informations de démarrage.\n\nCordialement,\nL'équipe GROW HUB" } },
  { kind: "rejected", label: "Candidature non retenue", quand: "quand la candidature est refusée", defaut: {
    subject: "Votre candidature à {{appel}}",
    body: "Bonjour {{nom}},\n\nNous vous remercions pour la candidature de {{startup}} à l'appel {{appel}}. Après examen, elle n'a pas été retenue. Nous vous encourageons à suivre nos prochains appels.\n\nCordialement,\nL'équipe GROW HUB" } },
];

/** Même rendu que la fonction SQL funnel_message_render (aperçu dans le constructeur). */
export function rendreMessage(tpl: string, v: { nom?: string; startup?: string; appel?: string; tour?: string; lien?: string; entretien?: string }): string {
  return (tpl ?? "").split("{{nom}}").join(v.nom ?? "").split("{{startup}}").join(v.startup ?? "").split("{{appel}}").join(v.appel ?? "")
    .split("{{tour}}").join(v.tour ?? "").split("{{lien}}").join(v.lien ?? "").split("{{entretien}}").join(v.entretien ?? "");
}

/** Question ouverte posée aux évaluateurs d'un tour (en plus de la grille notée). */
export interface EvaluationQuestion { id: string; label: string; required: boolean }

/** Réponses obligatoires manquantes d'une évaluation. */
export function questionsManquantes(questions: EvaluationQuestion[] | null | undefined, answers: Record<string, string> | null | undefined): EvaluationQuestion[] {
  return (questions ?? []).filter(q => q.required && !(answers?.[q.id] ?? "").trim());
}

/** Adresse publique de la plateforme (pour les liens des e-mails), sans barre finale. */
export function adressePublique(origin: string, base: string | undefined): string {
  return `${origin}${(base ?? "/").replace(/\/$/, "")}`;
}

/** Taux de passage entre deux étapes du funnel (en %, arrondi). */
/** Taux d'une étape à la suivante, borné à 0-100 % : des soumissions sans visite suivie
 *  (bloqueur de traceurs, même session, données antérieures au suivi) ne doivent pas afficher 200 %. */
export const taux = (de: number, vers: number) => (de > 0 ? Math.max(0, Math.min(100, Math.round((vers / de) * 100))) : 0);
