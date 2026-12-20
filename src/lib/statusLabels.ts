/** Libellés français des statuts stockés en base (codes techniques en anglais ou abrégés). */
import { STARTUP_STAGES } from "@/lib/sectors";

const LABELS: Record<string, string> = {
  // Jalons, projets, subventions
  pending: "À venir", in_progress: "En cours", completed: "Terminé", delayed: "En retard",
  draft: "Brouillon", active: "Actif", paused: "En pause", cancelled: "Annulé",
  disbursing: "En décaissement", closing: "En clôture", closed: "Clôturé",
  // Candidatures
  submitted: "Reçue", screening: "Examen", interview: "Entretien", due_diligence: "Due diligence",
  accepted: "Acceptée", rejected: "Refusée",
  // Paie
  calculated: "Calculée", validated: "Validée",
  // Événements
  demo_day: "Demo day", workshop: "Atelier", networking: "Networking", hackathon: "Hackathon",
  committee: "Comité", webinar: "Webinaire", other: "Autre",
  // Risques
  open: "Ouvert", mitigated: "Atténué", resolved: "Résolu",
  // Cap table (classes de parts)
  common: "Ordinaires", preferred: "Préférentielles",
};

const STAGES: Record<string, string> = Object.fromEntries(STARTUP_STAGES.map((s) => [s.value, s.label]));

export function statusLabel(code: string | null | undefined): string {
  if (!code) return "—";
  return LABELS[code] ?? code;
}

export function stageLabel(code: string | null | undefined): string {
  if (!code) return "—";
  return STAGES[code] ?? code;
}
