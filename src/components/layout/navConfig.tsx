import { useTranslation } from "@/lib/i18n";
import { tr } from "@/lib/phrases";
import { isPathEnabled } from "@/lib/featureFlags";
import { useAuth } from "@/hooks/useAuth";
import {
  LayoutDashboard, LayoutGrid, Activity, Briefcase, FolderKanban, ListChecks, Flag, CheckSquare, GanttChart,
  AlertTriangle, FileText, Settings as SettingsIcon, Filter, Triangle, CircleDot, GraduationCap,
  Users, Link2, Headphones, CalendarDays, BookOpen, ClipboardList, BarChart3, DollarSign,
  PieChart, Wallet, Store, Handshake, Diamond, MessageCircle, FolderOpen, LineChart,
  FileBarChart, Zap, LogOut, Globe, UserCog, Receipt, ShoppingCart, Target, Upload, ShieldCheck, FileLock2, Eye, Smartphone, HeartPulse, KeyRound, Calculator, ChevronDown, type LucideIcon, Trash2, Megaphone } from "lucide-react";

/**
 * Définition unique de la navigation : utilisée par le menu latéral et par l'accueil en tuiles,
 * pour que les deux montrent toujours les mêmes modules, avec les mêmes droits par rôle.
 */
export interface NavItem {
  label: string;
  icon: LucideIcon;
  path: string;
  badgeKey?: string;
  badgeType?: "default" | "alert" | "new";
  children?: { label: string; path: string }[];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
  adminOnly?: boolean;
}

export function useNavGroups() {
  const { t } = useTranslation();
  const navGroups: NavGroup[] = [
    {
      label: t("nav.overview"),
      items: [
        { label: "Accueil", icon: LayoutGrid, path: "/app/accueil" },
        { label: t("nav.dashboard"), icon: LayoutDashboard, path: "/app/dashboard" },
        { label: t("nav.activities"), icon: Activity, path: "/app/activites", badgeKey: "activities", badgeType: "new" },
      ],
    },
    {
      label: t("nav.projectMgmt"),
      items: [
        { label: t("nav.portfolios"), icon: Briefcase, path: "/app/portefeuilles" },
        { label: t("nav.programs"), icon: FolderKanban, path: "/app/programmes" },
        { label: t("nav.projects"), icon: ListChecks, path: "/app/projets" },
        { label: t("nav.milestones"), icon: Flag, path: "/app/jalons" },
        { label: t("nav.tasks"), icon: CheckSquare, path: "/app/taches" },
        { label: t("nav.gantt"), icon: GanttChart, path: "/app/gantt" },
        { label: t("nav.risks"), icon: AlertTriangle, path: "/app/risques", badgeKey: "openRisks", badgeType: "alert" },
      ],
    },
    {
      label: t("nav.acceleration"),
      items: [
        { label: t("nav.applications"), icon: FileText, path: "/app/candidatures", badgeKey: "pendingApps", badgeType: "alert" },
        { label: t("nav.openCalls"), icon: Megaphone, path: "/app/appels" },
        { label: t("nav.funnelBuilder"), icon: Filter, path: "/app/funnel-builder" },
        { label: t("nav.startups"), icon: Triangle, path: "/app/entreprises", badgeKey: "startups" },
        { label: t("nav.cohorts"), icon: CircleDot, path: "/app/cohortes", badgeKey: "activeCohorts" },
        { label: t("nav.alumni"), icon: GraduationCap, path: "/app/alumni" },
      ],
    },
    {
      label: t("nav.support"),
      items: [
        { label: t("nav.mentors"), icon: Users, path: "/app/mentors" },
        { label: t("nav.matching"), icon: Link2, path: "/app/matching" },
        { label: t("nav.coaching"), icon: Headphones, path: "/app/coaching" },
        { label: t("nav.scheduling"), icon: CalendarDays, path: "/app/rdv" },
        { label: t("nav.lms"), icon: BookOpen, path: "/app/lms" },
        { label: t("nav.surveys"), icon: ClipboardList, path: "/app/enquetes" },
        { label: t("nav.dataCollection"), icon: BarChart3, path: "/app/collecte-donnees" },
      ],
    },
    {
      label: t("nav.funding"),
      items: [
        { label: t("nav.grants"), icon: DollarSign, path: "/app/grants" },
        { label: t("nav.grantsAnalytics"), icon: PieChart, path: "/app/grants-analytics" },
        { label: t("nav.budgets"), icon: Wallet, path: "/app/budgets" },
        { label: t("nav.treasury"), icon: LineChart, path: "/app/finance/tresorerie" },
        { label: t("nav.capTable"), icon: PieChart, path: "/app/finance/cap-table" },
      ],
    },
    {
      label: t("nav.network"),
      items: [
        { label: t("nav.marketplace"), icon: Store, path: "/app/marketplace" },
        { label: t("nav.partners"), icon: Handshake, path: "/app/partenaires" },
        { label: t("nav.events"), icon: Diamond, path: "/app/evenements" },
        { label: t("nav.messaging"), icon: MessageCircle, path: "/app/messagerie", badgeKey: "unreadNotifs", badgeType: "alert" },
        { label: t("nav.resources"), icon: FolderOpen, path: "/app/ressources" },
      ],
    },
    {
      label: t("nav.management") || "Management",
      items: [
        { label: t("nav.hrPayroll"), icon: UserCog, path: "/app/rh" },
        { label: t("nav.crm"), icon: Receipt, path: "/app/crm" },
        { label: t("nav.purchaseOrders"), icon: ShoppingCart, path: "/app/bons-de-commande" },
        {
          label: t("nav.accounting"), icon: Calculator, path: "/app/comptabilite",
          children: [
            { label: t("nav.accChart"), path: "/app/comptabilite/plan" },
            { label: t("nav.accJournals"), path: "/app/comptabilite/journaux" },
            { label: t("nav.accEntries"), path: "/app/comptabilite/ecritures" },
            { label: t("nav.accLedger"), path: "/app/comptabilite/grand-livre" },
            { label: t("nav.accBalance"), path: "/app/comptabilite/balance" },
            { label: t("nav.accLettering"), path: "/app/comptabilite/lettrage" },
            { label: tr("Auxiliaires clients & fournisseurs"), path: "/app/comptabilite/auxiliaires" },
            { label: t("nav.accAssets"), path: "/app/comptabilite/immobilisations" },
            { label: t("nav.accSettlements"), path: "/app/comptabilite/reglements" },
            { label: tr("Rapprochement bancaire"), path: "/app/comptabilite/rapprochement" },
            { label: tr("Emprunts"), path: "/app/comptabilite/emprunts" },
            { label: tr("Régularisations & provisions"), path: "/app/comptabilite/regularisations" },
            { label: tr("Stocks"), path: "/app/comptabilite/stocks" },
            { label: tr("Déclaration de TVA"), path: "/app/comptabilite/tva" },
            { label: tr("Actionnaires"), path: "/app/comptabilite/actionnaires" },
            { label: tr("Assistant de clôture"), path: "/app/comptabilite/cloture" },
            { label: t("nav.accStatements"), path: "/app/comptabilite/etats" },
            { label: t("nav.accFiscalYears"), path: "/app/comptabilite/exercices" },
          ],
        },
      ],
    },
    {
      label: t("nav.insights"),
      items: [
        { label: t("nav.analytics"), icon: LineChart, path: "/app/analytics" },
        { label: t("nav.sdgImpact"), icon: Target, path: "/app/analytics/impact" },
        { label: t("nav.me"), icon: Activity, path: "/app/me" },
        { label: t("nav.donorReports"), icon: FileBarChart, path: "/app/rapports/bailleurs" },
        { label: t("nav.fieldCollection"), icon: Smartphone, path: "/app/terrain" },
      ],
    },

    {
      label: t("nav.insightsAdmin"),
      adminOnly: true,
      items: [
        { label: t("nav.reports"), icon: FileBarChart, path: "/app/rapports" },
        { label: t("nav.afridatahub"), icon: Globe, path: "/app/afridatahub" },

      ],
    },
    {
      label: t("nav.admin"),
      adminOnly: true,
      items: [
        { label: t("nav.users"), icon: Users, path: "/app/utilisateurs", badgeType: "alert" },
        { label: t("nav.webhooks"), icon: Zap, path: "/app/webhooks" },
        { label: t("nav.eventBus"), icon: Activity, path: "/app/events" },
        { label: t("nav.dataImport"), icon: Upload, path: "/app/parametres/import" },
        { label: t("nav.gdprRegister"), icon: FileLock2, path: "/app/parametres/conformite" },
        { label: t("nav.piiAudit"), icon: Eye, path: "/app/parametres/audit-pii" },
        { label: t("nav.systemHealth"), icon: HeartPulse, path: "/app/admin/system-health" },
        { label: t("nav.apiKeys"), icon: KeyRound, path: "/app/admin/api-keys" },
        { label: t("nav.trash"), icon: Trash2, path: "/app/corbeille" },

      ],
    },
    {
      label: "Compte",
      items: [
        { label: t("nav.security2fa"), icon: ShieldCheck, path: "/app/parametres/securite" },
      ],
    },
  ];
  return navGroups;
}

/** Chemins autorisés par persona (null = tout autorisé). */
export const PERSONA_ALLOWED_PATHS: Record<string, string[] | null> = {
  super_admin: null,
  coordinator: null,
  project_manager: [
    "/app/accueil", "/app/dashboard", "/app/activites",
    "/app/portefeuilles", "/app/programmes", "/app/projets", "/app/jalons",
    "/app/taches", "/app/gantt", "/app/risques",
    "/app/budgets", "/app/grants", "/app/grants-analytics",
    "/app/cohortes", "/app/entreprises", "/app/candidatures", "/app/funnel-builder",
    "/app/rdv", "/app/messagerie", "/app/ressources",
    "/app/analytics", "/app/analytics/impact", "/app/rapports/bailleurs", "/app/me", "/app/terrain",
    "/app/parametres/securite",
  ],
  consultant: [
    "/app/accueil", "/app/dashboard", "/app/activites",
    "/app/candidatures", "/app/coaching", "/app/rdv", "/app/mentors", "/app/matching",
    "/app/entreprises", "/app/cohortes",
    "/app/lms", "/app/ressources", "/app/messagerie",
    "/app/evenements",
    "/app/parametres/securite",
  ],
  entrepreneur: [
    "/app/accueil", "/app/dashboard", "/app/activites",
    "/app/appels", "/app/entreprises", "/app/cohortes",
    "/app/coaching", "/app/rdv", "/app/mentors",
    "/app/lms", "/app/enquetes", "/app/collecte-donnees", "/app/ressources",
    "/app/marketplace", "/app/evenements", "/app/messagerie",
    "/app/parametres/securite",
  ],
  funder: [
    "/app/accueil", "/app/dashboard",
    "/app/portefeuilles", "/app/programmes", "/app/projets",
    "/app/grants", "/app/grants-analytics", "/app/budgets",
    "/app/analytics", "/app/analytics/impact", "/app/rapports/bailleurs", "/app/me",
    "/app/messagerie", "/app/ressources",
    "/app/parametres/securite",
  ],
  staff: [
    "/app/accueil", "/app/dashboard", "/app/activites",
    "/app/rh", "/app/crm", "/app/bons-de-commande", "/app/comptabilite",
    "/app/ressources", "/app/messagerie",
    "/app/evenements", "/app/partenaires",
    "/app/parametres/securite",
  ],
  user: ["/app/accueil", "/app/dashboard", "/app/profil", "/app/parametres/securite"],
};

/** Groupes et modules visibles pour l'utilisateur connecté (rôle + modules activés). */
export function useVisibleNavGroups(): NavGroup[] {
  const { isAdmin, persona } = useAuth();
  const groups = useNavGroups();
  const allowedPaths = PERSONA_ALLOWED_PATHS[persona] ?? null;
  return groups
    .filter((g) => !g.adminOnly || isAdmin)
    .map((g) => ({
      ...g,
      items: (allowedPaths === null ? g.items : g.items.filter((it) => allowedPaths.includes(it.path)))
        .filter((it) => isPathEnabled(it.path)),
    }))
    .filter((g) => g.items.length > 0);
}

/** Profils « légers » (bailleur, mentor/consultant, entreprise, simple utilisateur) :
 *  peu de modules, navigation uniquement par les tuiles de l'accueil. */
export const LIGHT_PERSONAS = ["funder", "consultant", "entrepreneur", "user"] as const;

export function isLightPersona(persona: string | null | undefined, isAdmin: boolean): boolean {
  return !isAdmin && !!persona && (LIGHT_PERSONAS as readonly string[]).includes(persona);
}

/** Pages toujours accessibles à un utilisateur connecté, quel que soit son profil. */
const ALWAYS_ALLOWED = ["/app/accueil", "/app/profil", "/app/parametres/securite"];

/**
 * Le profil a-t-il le droit d'ouvrir cette page ? (correspondance par préfixe : un profil qui
 * a « /app/projets » peut ouvrir « /app/projets/123 »). Les administrateurs ouvrent tout ;
 * les écrans d'administration gardent en plus leur propre garde (AdminRoute, 2FA).
 */
export function isPathAllowedForPersona(pathname: string, persona: string, isAdmin: boolean): boolean {
  if (isAdmin) return true;
  const allowed = PERSONA_ALLOWED_PATHS[persona];
  if (allowed === null) return true;
  const list = [...ALWAYS_ALLOWED, ...(allowed ?? [])];
  return list.some((p) => pathname === p || pathname.startsWith(p + "/"));
}
