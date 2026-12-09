/**
 * Report des risques saisis dans l'assistant « Document de projet » vers le registre des
 * risques (table risks), pour qu'ils apparaissent dans le suivi et les tableaux de bord.
 *
 * L'assistant note probabilité et impact sur 3 niveaux ; le registre sur 1 à 5.
 */

export type WizardLevel = "faible" | "moyen" | "eleve" | string;
export type RiskLevel = "low" | "medium" | "high" | "critical";

const SCALE: Record<string, number> = { faible: 1, moyen: 3, eleve: 5 };

export function toScale(v: WizardLevel): number {
  return SCALE[v] ?? 3;
}

/** Criticité à partir du score probabilité × impact (1 à 25), mêmes seuils que la matrice du registre. */
export function riskLevel(probability: number, impact: number): RiskLevel {
  const score = probability * impact;
  if (score >= 16) return "critical";
  if (score >= 9) return "high";
  if (score >= 4) return "medium";
  return "low";
}

export interface WizardRisk { category: string; description: string; probability: string; impact: string; mitigation: string }

export interface RiskRow {
  project_id: string; title: string; description: string | null; mitigation: string | null;
  probability: number; impact: number; level: RiskLevel; status: "open"; owner_id: string | null;
}

/**
 * Lignes à insérer : uniquement les risques qui ne sont pas déjà au registre du projet
 * (comparaison sur l'intitulé, sans casse). Rejouer la sauvegarde ne crée donc pas de doublon,
 * et rien n'est supprimé du registre, qui peut être enrichi ailleurs.
 */
export function risksToInsert(
  projectId: string, ownerId: string | null, wizard: WizardRisk[], existingTitles: string[],
): RiskRow[] {
  const seen = new Set(existingTitles.map((t) => t.trim().toLowerCase()));
  const rows: RiskRow[] = [];
  for (const r of wizard) {
    const title = r.description.trim();
    if (!title || seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    const probability = toScale(r.probability);
    const impact = toScale(r.impact);
    rows.push({
      project_id: projectId, title, owner_id: ownerId, status: "open",
      description: r.category ? `Catégorie : ${r.category}` : null,
      mitigation: r.mitigation.trim() || null,
      probability, impact, level: riskLevel(probability, impact),
    });
  }
  return rows;
}
