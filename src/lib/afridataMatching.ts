/**
 * AfriDataHub — rapprochement réel entre la description d'un projet et le jeu de données de
 * référence (accords, programmes, projets, financeurs, appels d'offres). Remplace l'ancienne
 * « analyse » qui tirait ses chiffres au hasard. Aucun appel externe : ce qui est affiché est
 * exactement ce qui est trouvé dans les données.
 */
import type { AfriData, AppelOffre } from "@/lib/afridata";

/** Mots de la description qui renvoient à un secteur du jeu de données. */
const SECTOR_HINTS: Record<string, string[]> = {
  Agriculture: ["agri", "agro", "rural", "élevage", "elevage", "fonio", "lait", "semence", "irrigation", "cajou", "anacarde", "mangue", "riz"],
  "Énergie": ["énergie", "energie", "solaire", "électri", "electri", "hydrogène", "hydrogene", "éolien", "eolien", "renouvelable"],
  "Eau & Assainissement": ["eau", "assainissement", "forage", "pompage", "dessalement"],
  "Numérique": ["numérique", "numerique", "digital", "internet", "télécom", "telecom", "tech"],
  "Santé": ["santé", "sante", "médical", "medical", "hôpital", "hopital", "clinique"],
  "Éducation": ["éducation", "education", "école", "ecole", "formation"],
  Transport: ["transport", "route", "ferroviaire", "port", "logistique"],
  Finance: ["finance", "crédit", "credit", "microfinance", "garantie", "bancaire", "inclusion financière"],
  Industrie: ["industri", "usine", "transformation"],
  Commerce: ["commerce", "export", "marché", "marche"],
  Infrastructure: ["infrastructure", "construction", "bâtiment", "batiment"],
  Tourisme: ["tourisme", "hôtel", "hotel"],
  Mines: ["mine", "minier", "or ", "phosphate"],
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function detectSectors(text: string): string[] {
  const t = norm(text);
  return Object.entries(SECTOR_HINTS).filter(([, hints]) => hints.some((h) => t.includes(norm(h)))).map(([s]) => s);
}

function countriesOf({ accords, programmes, projets, financeurs, appelsOffres }: AfriData): string[] {
  return Array.from(new Set(
    [...accords.map((a) => a.parties), ...programmes.map((p) => p.country), ...projets.map((p) => p.country),
     ...financeurs.map((f) => f.country), ...appelsOffres.map((a) => a.country)]
      .flatMap((c) => c.split(/↔|,|\(|\)/)).map((c) => c.trim()).filter((c) => c.length > 3 && !/pays|union|^ue$/i.test(c)),
  ));
}

export function detectCountries(data: AfriData, text: string): string[] {
  const t = norm(text);
  return countriesOf(data).filter((c) => t.includes(norm(c)));
}

/** Un appel d'offres dont la date limite est passée est clos, quel que soit son statut saisi. */
export function effectiveTenderStatus(a: Pick<AppelOffre, "status" | "deadline">, today = new Date().toISOString().slice(0, 10)): string {
  if (a.status === "Ouvert" && a.deadline && a.deadline < today) return "Clos";
  return a.status;
}

export interface MatchResult {
  sectors: string[];
  countries: string[];
  accords: string[];
  programmes: string[];
  projets: string[];
  financeurs: string[];
  appels: string[];
}

export function matchProject(data: AfriData, description: string, today?: string): MatchResult {
  const { accords, appelsOffres, financeurs, programmes, projets } = data;
  const sectors = detectSectors(description);
  const countries = detectCountries(data, description);
  const inCountry = (where: string) => countries.length === 0 || countries.some((c) => norm(where).includes(norm(c)));
  const inSector = (s: string | string[]) => sectors.length === 0 ? false : (Array.isArray(s) ? s : [s]).some((x) => sectors.some((y) => norm(x).includes(norm(y)) || norm(y).includes(norm(x))));
  return {
    sectors, countries,
    accords: accords.filter((a) => inSector(a.sector) && inCountry(a.parties)).map((a) => a.title),
    programmes: programmes.filter((p) => inSector(p.sector) && inCountry(p.country)).map((p) => p.title),
    projets: projets.filter((p) => inSector(p.sector) && inCountry(p.country)).map((p) => p.title),
    financeurs: financeurs.filter((f) => inSector(f.sectors)).map((f) => f.name),
    appels: appelsOffres.filter((a) => effectiveTenderStatus(a, today) === "Ouvert" && inSector(a.sector) && inCountry(a.country)).map((a) => a.title),
  };
}
