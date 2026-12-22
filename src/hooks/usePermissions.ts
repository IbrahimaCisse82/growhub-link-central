import { useAuth } from "@/hooks/useAuth";

/**
 * Ce que le profil connecté peut faire à l'écran, module par module.
 * Miroir des règles de la base (RLS) : un bouton n'est affiché que si l'action passera.
 * La base reste la seule barrière de sécurité ; ce tableau évite seulement d'afficher
 * des boutons qui seraient refusés.
 *
 * - équipe du programme = administrateur ou coordinateur
 * - chef de projet : agit sur les projets et subventions qui lui sont affectés
 * - staff : gestion interne (CRM, achats, comptabilité, RH)
 * - bailleur : lecture seule
 */
export function usePermissions() {
  const { user, isAdmin, roles, canManageFinance } = useAuth();
  const team = isAdmin; // isAdmin couvre super administrateur et coordinateur
  const pm = roles.includes("project_manager");
  const mentor = roles.includes("mentor");
  const entrepreneur = roles.includes("entrepreneur");

  return {
    userId: user?.id ?? null,
    isProgramTeam: team,
    // Structure : portefeuilles, programmes, cohortes, événements, ressources, enquêtes,
    // formulaires de collecte, appariement mentor-entreprise, cours, partenaires
    canManageStructure: team,
    // Projets : création (chef de projet ou équipe), travail courant sur le projet
    canCreateProjects: team || pm,
    canWorkOnProjects: team || pm,
    // Subventions : convention, activités, indicateurs, avenants, approbations → équipe ;
    // demandes de tranche, dépenses, rapports, documents → aussi le chef de projet affecté
    canManageGrants: team,
    canOperateGrants: team || pm,
    // Candidatures : sélection par l'équipe et le chef de projet du projet
    canManageApplications: team || pm,
    // Coaching : planification par le mentor et l'équipe
    canPlanCoaching: team || mentor,
    // Fiches entreprise : l'entrepreneur crée la sienne
    canCreateStartup: team || entrepreneur,
    // Gestion interne
    canManageFinance,
  };
}
