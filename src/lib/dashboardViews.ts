/**
 * Vues du tableau de bord accessibles à un utilisateur, selon ses rôles.
 *
 * Un utilisateur qui cumule plusieurs profils (ex. coordinateur et bailleur, ou un compte
 * de recette qui a tous les rôles) peut basculer entre les tableaux de bord de chacun.
 * L'ordre reproduit la priorité historique des personas : la première vue est celle
 * qu'il voyait jusqu'ici, donc rien ne change pour un utilisateur à profil unique.
 *
 * Changer de vue ne change que l'affichage : les droits restent ceux du compte (RLS).
 */

/**
 * Sélecteur réservé à l'environnement de test (VITE_DASHBOARD_VIEW_SWITCH=true) :
 * en production, chaque inscrit garde le rôle entrepreneur reçu à l'inscription,
 * l'activer partout changerait l'écran de vrais utilisateurs.
 */
export const DASHBOARD_VIEW_SWITCH_ENABLED = import.meta.env.VITE_DASHBOARD_VIEW_SWITCH === "true";

export type DashboardView = "admin" | "project_manager" | "mentor" | "funder" | "staff" | "entrepreneur";

export const DASHBOARD_VIEW_LABELS: Record<DashboardView, string> = {
  admin: "Administration",
  project_manager: "Chef de projet",
  mentor: "Mentor / consultant",
  funder: "Bailleur",
  staff: "Staff",
  entrepreneur: "Entrepreneur",
};

const ORDER: DashboardView[] = ["admin", "project_manager", "mentor", "funder", "staff", "entrepreneur"];

export function availableDashboardViews(roles: readonly string[], isAdmin: boolean): DashboardView[] {
  const has = (...r: string[]) => r.some((x) => roles.includes(x));
  const available: Record<DashboardView, boolean> = {
    admin: isAdmin,
    project_manager: has("project_manager"),
    mentor: has("mentor", "consultant_expert", "consultant_coach"),
    funder: has("funder", "investor"),
    staff: has("staff"),
    entrepreneur: has("entrepreneur"),
  };
  return ORDER.filter((v) => available[v]);
}

/** Vue demandée dans l'URL si elle est permise, sinon la vue par défaut (la première). */
export function resolveDashboardView(requested: string | null, views: DashboardView[]): DashboardView | null {
  if (views.length === 0) return null;
  return views.includes(requested as DashboardView) ? (requested as DashboardView) : views[0];
}
