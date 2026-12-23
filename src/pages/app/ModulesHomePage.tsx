import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Search } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useSidebarCounts } from "@/hooks/useSidebarCounts";
import { useVisibleNavGroups, type NavItem } from "@/components/layout/navConfig";
import { tr, trf } from "@/lib/phrases";

/** Une ligne d'explication par module, affichée sous le nom de la tuile. */
const DESCRIPTIONS: Record<string, string> = {
  "/app/dashboard": "Indicateurs clés et alertes de votre périmètre",
  "/app/activites": "Fil des dernières actions sur la plateforme",
  "/app/portefeuilles": "Vue d'ensemble des portefeuilles de programmes",
  "/app/programmes": "Programmes et leurs projets rattachés",
  "/app/projets": "Fiches projet, document de projet, budget",
  "/app/jalons": "Échéances clés des projets",
  "/app/taches": "Tâches de l'équipe en kanban ou en liste",
  "/app/gantt": "Calendrier des projets et jalons",
  "/app/risques": "Registre et matrice des risques",
  "/app/candidatures": "Sélection des entreprises candidates",
  "/app/funnel-builder": "Étapes et formulaires de candidature",
  "/app/entreprises": "Répertoire des entreprises accompagnées",
  "/app/cohortes": "Promotions d'entreprises accompagnées",
  "/app/alumni": "Entreprises sorties des programmes",
  "/app/mentors": "Réseau d'experts et mentors",
  "/app/matching": "Mise en relation mentors – entreprises",
  "/app/coaching": "Séances, comptes rendus et évaluations",
  "/app/rdv": "Créneaux et prises de rendez-vous",
  "/app/lms": "Formations en ligne et suivi des inscrits",
  "/app/enquetes": "Enquêtes de satisfaction et retours",
  "/app/appels": "Programmes ouverts et suivi de vos candidatures",
  "/app/collecte-donnees": "Formulaires de suivi des entreprises",
  "/app/grants": "Conventions, tranches et dépenses",
  "/app/grants-analytics": "Budget, décaissé et dépensé consolidés",
  "/app/budgets": "Budgets des projets",
  "/app/finance/tresorerie": "Comptes, mouvements et prévisionnel",
  "/app/finance/cap-table": "Répartition du capital des entreprises",
  "/app/marketplace": "Vitrine des entreprises accompagnées",
  "/app/partenaires": "Bailleurs, investisseurs et partenaires",
  "/app/evenements": "Calendrier des ateliers et comités",
  "/app/messagerie": "Canaux d'équipe et messages directs",
  "/app/ressources": "Documents et modèles partagés",
  "/app/rh": "Salariés, paie conforme au droit sénégalais",
  "/app/crm": "Clients, fournisseurs, devis et factures",
  "/app/bons-de-commande": "Commandes aux fournisseurs",
  "/app/comptabilite": "Comptabilité SYSCOHADA révisé",
  "/app/analytics": "Performances, tendances et rétention",
  "/app/analytics/impact": "Indicateurs liés aux ODD",
  "/app/me": "Mesures baseline, midline, endline",
  "/app/rapports/bailleurs": "Rapports narratifs et financiers",
  "/app/terrain": "Saisie terrain des agents",
  "/app/rapports": "Rapports consolidés",
  "/app/afridatahub": "Accords, financeurs et appels d'offres africains",
  "/app/utilisateurs": "Comptes, rôles et invitations",
  "/app/webhooks": "Notifications vers des outils externes",
  "/app/events": "Journal des événements techniques",
  "/app/parametres/import": "Import de données en masse",
  "/app/parametres/conformite": "Registre RGPD des traitements",
  "/app/parametres/audit-pii": "Accès aux données personnelles",
  "/app/admin/system-health": "État des services et des tâches",
  "/app/admin/api-keys": "Clés d'accès à l'API publique",
  "/app/corbeille": "Éléments supprimés et restauration",
  "/app/parametres/securite": "Double authentification du compte",
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Accueil après connexion : les modules accessibles à l'utilisateur, présentés en tuiles et
 * regroupés comme dans le menu (mêmes droits par rôle, mêmes modules activés).
 */
export default function ModulesHomePage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { data: counts } = useSidebarCounts();
  const groups = useVisibleNavGroups();
  const [query, setQuery] = useState("");

  const firstName = profile?.full_name?.split(" ")[0];
  // L'accueil lui-même et le groupe « Compte » ne sont pas des modules à proposer en tuile.
  const tileGroups = useMemo(() => groups
    .filter((g) => g.label !== "Compte")
    .map((g) => ({ ...g, items: g.items.filter((it) => it.path !== "/app/accueil") }))
    .filter((g) => g.items.length > 0), [groups]);
  const shown = useMemo(() => {
    const q = norm(query.trim());
    return tileGroups
      .map((g) => ({
        ...g,
        items: g.items.filter((it) => !q || norm(it.label).includes(q) || norm(tr(DESCRIPTIONS[it.path] ?? "")).includes(q) || norm(g.label).includes(q)),
      }))
      .filter((g) => g.items.length > 0);
  }, [tileGroups, query]);
  const total = tileGroups.reduce((n, g) => n + g.items.length, 0);

  const badgeOf = (item: NavItem) => {
    if (!item.badgeKey || !counts) return null;
    const v = counts[item.badgeKey as keyof typeof counts];
    return v && v > 0 ? v : null;
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">
            {firstName ? trf("Bonjour {nom}", { nom: firstName }) : tr("Bienvenue")}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{trf("Choisissez un module — {n} disponibles pour votre profil.", { n: total })}</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr("Rechercher un module…")}
            aria-label={tr("Rechercher un module")}
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      </div>

      {shown.length === 0 && (
        <p className="text-sm text-muted-foreground py-10 text-center">Aucun module ne correspond à « {query} ».</p>
      )}

      {shown.map((group) => (
        <section key={group.label} className="mb-7" aria-label={group.label}>
          <h2 className="font-mono text-[10px] tracking-[0.2em] uppercase text-muted-foreground mb-2.5">{group.label}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {group.items.map((item) => {
              const Icon = item.icon;
              const badge = badgeOf(item);
              const target = item.children?.[0]?.path ?? item.path;
              return (
                <button
                  key={item.path}
                  onClick={() => navigate(target)}
                  className="group text-left bg-card border border-border rounded-xl p-4 hover:border-primary/50 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 transition-all"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary group-hover:bg-primary/15">
                      <Icon size={18} />
                    </span>
                    {badge !== null && (
                      <span className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-full ${item.badgeType === "alert" ? "bg-destructive/15 text-destructive" : "bg-primary/15 text-primary"}`}>
                        {badge}
                      </span>
                    )}
                  </div>
                  <div className="mt-3 text-sm font-semibold text-foreground">{item.label}</div>
                  <div className="text-xs text-muted-foreground mt-0.5 leading-snug">
                    {DESCRIPTIONS[item.path] ? tr(DESCRIPTIONS[item.path]) : ""}
                    {item.children ? ` · ${item.children.length} rubriques` : ""}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </motion.div>
  );
}
