/**
 * Bascule de profil — environnement de test uniquement.
 *
 * Un compte de recette qui cumule plusieurs rôles peut afficher la plateforme « comme »
 * chacun de ses profils : menus, tuiles, tableau de bord et écrans protégés suivent le
 * profil choisi. On ne peut choisir qu'un profil que le compte possède réellement, et un
 * profil simulé ne donne jamais plus de droits que le compte : les données restent
 * filtrées par les droits réels du compte (RLS côté base).
 */
import { DASHBOARD_VIEW_SWITCH_ENABLED, type DashboardView } from "./dashboardViews";

export const PERSONA_SWITCH_ENABLED = DASHBOARD_VIEW_SWITCH_ENABLED;

export type SwitchablePersona =
  | "super_admin" | "coordinator" | "project_manager" | "consultant" | "funder" | "staff" | "entrepreneur";

export const PERSONA_LABELS: Record<SwitchablePersona, string> = {
  super_admin: "Administrateur",
  coordinator: "Coordinateur",
  project_manager: "Chef de projet",
  consultant: "Mentor / consultant",
  funder: "Bailleur",
  staff: "Staff",
  entrepreneur: "Entreprise",
};

const ORDER: SwitchablePersona[] = ["super_admin", "coordinator", "project_manager", "consultant", "funder", "staff", "entrepreneur"];

export const ROLES_FOR: Record<SwitchablePersona, string[]> = {
  super_admin: ["super_admin"],
  coordinator: ["coordinator"],
  project_manager: ["project_manager"],
  consultant: ["mentor", "consultant_expert", "consultant_coach"],
  funder: ["funder", "investor"],
  staff: ["staff"],
  entrepreneur: ["entrepreneur"],
};

/** Profils que le compte possède réellement, dans l'ordre de priorité. */
export function availablePersonas(roles: readonly string[]): SwitchablePersona[] {
  return ORDER.filter((p) => ROLES_FOR[p].some((r) => roles.includes(r)));
}

/** Profil simulé valide (possédé par le compte), sinon null. */
export function resolveViewAs(requested: string | null | undefined, roles: readonly string[]): SwitchablePersona | null {
  if (!PERSONA_SWITCH_ENABLED || !requested) return null;
  return availablePersonas(roles).includes(requested as SwitchablePersona) ? (requested as SwitchablePersona) : null;
}

export const isAdminPersona = (p: string) => p === "super_admin" || p === "coordinator";

/** Tableau de bord correspondant à un profil. */
export function dashboardViewFor(p: string): DashboardView {
  switch (p) {
    case "project_manager": return "project_manager";
    case "consultant": return "mentor";
    case "funder": return "funder";
    case "staff": return "staff";
    case "entrepreneur": return "entrepreneur";
    default: return "admin";
  }
}

export const VIEW_AS_KEY = "gh_view_as";
