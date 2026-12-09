/**
 * Un seul statut lisible pour un projet, à partir de ses deux champs :
 * - validation_status : où en est le document de projet (brouillon → en attente → validé / rejeté) ;
 * - status : où en est l'exécution (draft = pas encore démarré, active, paused…).
 * Afficher les deux côte à côte donnait « Brouillon » et « Validé » en même temps.
 */
export type PillColor = "green" | "blue" | "amber" | "gray";

const EXECUTION: Record<string, { label: string; color: PillColor }> = {
  active: { label: "En cours", color: "green" },
  paused: { label: "En pause", color: "amber" },
  completed: { label: "Terminé", color: "blue" },
  cancelled: { label: "Annulé", color: "gray" },
};

export function projectStatusLabel(status: string | null | undefined, validationStatus: string | null | undefined): { label: string; color: PillColor } {
  switch (validationStatus ?? "draft") {
    case "pending_review": return { label: "En attente de validation", color: "amber" };
    case "rejected": return { label: "Rejeté", color: "gray" };
    case "validated": return EXECUTION[status ?? ""] ?? { label: "Validé · à démarrer", color: "blue" };
    default: return { label: "Brouillon", color: "gray" };
  }
}

/** Budget d'un projet : lignes (hors imprévus) et total avec imprévus. */
export function projectBudget(linesTotal: number, contingencyPct: number) {
  const contingency = Math.round(linesTotal * (contingencyPct / 100));
  return { horsImprevus: linesTotal, imprevus: contingency, total: linesTotal + contingency };
}
