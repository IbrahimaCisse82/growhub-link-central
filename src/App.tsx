import { supabase } from "@/integrations/supabase/client";
import RoleRoute from "@/components/auth/RoleRoute";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { appBasename } from "@/lib/appUrl";
import { AuthProvider } from "@/hooks/useAuth";
import { I18nProvider } from "@/lib/i18n";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AdminRoute from "@/components/auth/AdminRoute";
import FeatureRoute from "@/components/auth/FeatureRoute";
import AppLayout from "@/components/layout/AppLayout";
import PWAInstallPrompt from "@/components/shared/PWAInstallPrompt";
import KeyboardShortcutsProvider from "@/components/shared/KeyboardShortcutsProvider";
import { CookieConsentProvider } from "@/hooks/useCookieConsent";
import CookieConsentBanner from "@/components/security/CookieConsentBanner";
import { Suspense } from "react";
import { lazyWithReload } from "@/lib/lazyWithReload";

// Auth pages (small, loaded eagerly)
import LoginPage from "@/pages/auth/LoginPage";
// SignupPage removed — access by invitation only
import ForgotPasswordPage from "@/pages/auth/ForgotPasswordPage";
import ResetPasswordPage from "@/pages/auth/ResetPasswordPage";

// App pages (lazy loaded for performance)
const ModulesHomePage = lazyWithReload(() => import("@/pages/app/ModulesHomePage"));
const DashboardPage = lazyWithReload(() => import("@/pages/app/DashboardPage"));
const PortfoliosPage = lazyWithReload(() => import("@/pages/app/PortfoliosPage"));
const PortfolioDetailPage = lazyWithReload(() => import("@/pages/app/PortfolioDetailPage"));
const ProgrammesPage = lazyWithReload(() => import("@/pages/app/ProgrammesPage"));
const ProgramDetailPage = lazyWithReload(() => import("@/pages/app/ProgramDetailPage"));
const CohortesPage = lazyWithReload(() => import("@/pages/app/CohortesPage"));
const CohortDetailPage = lazyWithReload(() => import("@/pages/app/CohortDetailPage"));
const StartupsPage = lazyWithReload(() => import("@/pages/app/StartupsPage"));
const StartupDetailPage = lazyWithReload(() => import("@/pages/app/StartupDetailPage"));
const CandidaturesPage = lazyWithReload(() => import("@/pages/app/CandidaturesPage"));
const MentorsPage = lazyWithReload(() => import("@/pages/app/MentorsPage"));
const CoachingPage = lazyWithReload(() => import("@/pages/app/CoachingPage"));
const LmsPage = lazyWithReload(() => import("@/pages/app/LmsPage"));
const ProjetsPage = lazyWithReload(() => import("@/pages/app/ProjetsPage"));
const ProjetDetailPage = lazyWithReload(() => import("@/pages/app/ProjetDetailPage"));
const JalonsPage = lazyWithReload(() => import("@/pages/app/JalonsPage"));
const TachesPage = lazyWithReload(() => import("@/pages/app/TachesPage"));
const ProjectWizardPage = lazyWithReload(() => import("@/pages/app/ProjectWizardPage"));
const GanttPage = lazyWithReload(() => import("@/pages/app/GanttPage"));
const RisquesPage = lazyWithReload(() => import("@/pages/app/RisquesPage"));
const GrantsPage = lazyWithReload(() => import("@/pages/app/GrantsPage"));
const GrantDetailPage = lazyWithReload(() => import("@/pages/app/GrantDetailPage"));
const GrantsAnalyticsPage = lazyWithReload(() => import("@/pages/app/GrantsAnalyticsPage"));
const BudgetsPage = lazyWithReload(() => import("@/pages/app/BudgetsPage"));
const EvenementsPage = lazyWithReload(() => import("@/pages/app/EvenementsPage"));
const MessagingPage = lazyWithReload(() => import("@/pages/app/MessagingPage"));
const ResourcesPage = lazyWithReload(() => import("@/pages/app/ResourcesPage"));
const AnalyticsPage = lazyWithReload(() => import("@/pages/app/AnalyticsPage"));
const ImpactPage = lazyWithReload(() => import("@/pages/app/ImpactPage"));
const AfriDataHubPage = lazyWithReload(() => import("@/pages/app/AfriDataHubPage"));
const RapportsPage = lazyWithReload(() => import("@/pages/app/RapportsPage"));
const UsersPage = lazyWithReload(() => import("@/pages/app/UsersPage"));
const ProfilePage = lazyWithReload(() => import("@/pages/app/ProfilePage"));
const ActivitesPage = lazyWithReload(() => import("@/pages/app/ActivitesPage"));
const PartnersPage = lazyWithReload(() => import("@/pages/app/PartnersPage"));
const SurveysPage = lazyWithReload(() => import("@/pages/app/SurveysPage"));
const AppelsCandidaturesPage = lazyWithReload(() => import("@/pages/app/AppelsCandidaturesPage"));
const AlumniPage = lazyWithReload(() => import("@/pages/app/AlumniPage"));
const DataCollectionPage = lazyWithReload(() => import("@/pages/app/DataCollectionPage"));
const WebhooksPage = lazyWithReload(() => import("@/pages/app/WebhooksPage"));
const MarketplacePage = lazyWithReload(() => import("@/pages/app/MarketplacePage"));
const SchedulingPage = lazyWithReload(() => import("@/pages/app/SchedulingPage"));
const SettingsPage = lazyWithReload(() => import("@/pages/app/SettingsPage"));
const ImportPage = lazyWithReload(() => import("@/pages/app/ImportPage"));
const SecurityPage = lazyWithReload(() => import("@/pages/app/SecurityPage"));
const TreasuryPage = lazyWithReload(() => import("@/pages/app/TreasuryPage"));
const CapTablePage = lazyWithReload(() => import("@/pages/app/CapTablePage"));
const CompliancePage = lazyWithReload(() => import("@/pages/app/CompliancePage"));
const PiiAuditPage = lazyWithReload(() => import("@/pages/app/PiiAuditPage"));
const MePage = lazyWithReload(() => import("@/pages/app/MePage"));
const DonorReportsPage = lazyWithReload(() => import("@/pages/app/DonorReportsPage"));
const FieldCollectionPage = lazyWithReload(() => import("@/pages/app/FieldCollectionPage"));
const SystemHealthPage = lazyWithReload(() => import("@/pages/app/SystemHealthPage"));
const MatchingPage = lazyWithReload(() => import("@/pages/app/MatchingPage"));
const ApiKeysPage = lazyWithReload(() => import("@/pages/app/ApiKeysPage"));

const EventDetailPage = lazyWithReload(() => import("@/pages/app/EventDetailPage"));
const FunnelBuilderPage = lazyWithReload(() => import("@/pages/app/FunnelBuilderPage"));
const HrPage = lazyWithReload(() => import("@/pages/app/HrPage"));
const CrmPage = lazyWithReload(() => import("@/pages/app/CrmPage"));
const PurchaseOrdersPage = lazyWithReload(() => import("@/pages/app/PurchaseOrdersPage"));
const AccountingPage = lazyWithReload(() => import("@/pages/app/AccountingPage"));
const EventsPage = lazyWithReload(() => import("@/pages/app/EventsPage"));
const TrashPage = lazyWithReload(() => import("@/pages/app/TrashPage"));
const PublicApplicationPage = lazyWithReload(() => import("@/pages/public/PublicApplicationPage"));
const PublicFunnelPage = lazyWithReload(() => import("@/pages/public/PublicFunnelPage"));
const CandidatePortalPage = lazyWithReload(() => import("@/pages/public/CandidatePortalPage"));
const UnsubscribePage = lazyWithReload(() => import("@/pages/public/UnsubscribePage"));
const PrivacyPolicyPage = lazyWithReload(() => import("@/pages/public/PrivacyPolicyPage"));
const LegalNoticePage = lazyWithReload(() => import("@/pages/public/LegalNoticePage"));
const NotFound = lazyWithReload(() => import("./pages/NotFound"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2, // 2 min — data stays fresh, no refetch on navigation
      gcTime: 1000 * 60 * 5,    // 5 min cache
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

// Session renouvelée (réveil de l'ordinateur, onglet en veille) : des requêtes ont pu partir avec un jeton expiré
// et revenir vides sans erreur (règles d'accès) → on recharge les données. Changement d'utilisateur → cache vidé.
let utilisateurCourant: string | null | undefined;
supabase.auth.onAuthStateChange((event, session) => {
  const uid = session?.user?.id ?? null;
  if (utilisateurCourant !== undefined && uid !== utilisateurCourant) queryClient.clear();
  else if (event === "TOKEN_REFRESHED") queryClient.invalidateQueries();
  utilisateurCourant = uid;
});

function PageLoader() {
  return (
    <div className="flex items-center justify-center h-40">
      <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <I18nProvider>
    <TooltipProvider>
      <Toaster />
      {/* En haut : un toast en bas à droite masquait les boutons « Suivant » / « Enregistrer ». */}
      <Sonner position="top-right" offset={72} />
      <BrowserRouter basename={appBasename()}>
        <AuthProvider>
          <CookieConsentProvider>
          <KeyboardShortcutsProvider>
            <PWAInstallPrompt />
            <CookieConsentBanner />
            <Suspense fallback={<PageLoader />}>
              <Routes>
              <Route path="/" element={<Navigate to="/app/accueil" replace />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<Navigate to="/login" replace />} />
              <Route path="/postuler" element={<PublicApplicationPage />} />
              <Route path="/postuler/:slug" element={<PublicFunnelPage />} />
              <Route path="/candidature/:token" element={<CandidatePortalPage />} />
              <Route path="/unsubscribe" element={<UnsubscribePage />} />
              <Route path="/politique-confidentialite" element={<PrivacyPolicyPage />} />
              <Route path="/mentions-legales" element={<LegalNoticePage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/app" element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
                <Route path="accueil" element={<ModulesHomePage />} />
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="activites" element={<ActivitesPage />} />
                <Route path="portefeuilles" element={<PortfoliosPage />} />
                <Route path="portefeuilles/:id" element={<PortfolioDetailPage />} />
                <Route path="programmes" element={<ProgrammesPage />} />
                <Route path="programmes/:id" element={<ProgramDetailPage />} />
                <Route path="cohortes" element={<CohortesPage />} />
                <Route path="cohortes/:id" element={<CohortDetailPage />} />
                <Route path="entreprises" element={<StartupsPage />} />
                <Route path="entreprises/:id" element={<StartupDetailPage />} />
                <Route path="candidatures" element={<CandidaturesPage />} />
                <Route path="appels" element={<AppelsCandidaturesPage />} />
                <Route path="mentors" element={<MentorsPage />} />
                <Route path="coaching" element={<CoachingPage />} />
                <Route path="rdv" element={<SchedulingPage />} />
                <Route path="matching" element={<FeatureRoute module="matching"><MatchingPage /></FeatureRoute>} />
                <Route path="lms" element={<FeatureRoute module="lms"><LmsPage /></FeatureRoute>} />
                <Route path="projets" element={<ProjetsPage />} />
                <Route path="projets/nouveau" element={<ProjectWizardPage />} />
                <Route path="projets/:id" element={<ProjetDetailPage />} />
                <Route path="jalons" element={<JalonsPage />} />
                <Route path="taches" element={<TachesPage />} />
                <Route path="gantt" element={<GanttPage />} />
                <Route path="risques" element={<RisquesPage />} />
                <Route path="grants" element={<GrantsPage />} />
                <Route path="grants/:id" element={<GrantDetailPage />} />
                <Route path="grants-analytics" element={<GrantsAnalyticsPage />} />
                <Route path="budgets" element={<BudgetsPage />} />
                <Route path="evenements" element={<EvenementsPage />} />
                <Route path="evenements/:id" element={<EventDetailPage />} />
                {/* Chefs de projet : accès limité par la base aux funnels de leurs projets (can_manage_funnel) */}
                <Route path="funnel-builder" element={<RoleRoute allow={["project_manager"]}><FunnelBuilderPage /></RoleRoute>} />
                <Route path="messagerie" element={<MessagingPage />} />
                <Route path="ressources" element={<ResourcesPage />} />
                <Route path="analytics" element={<AnalyticsPage />} />
                <Route path="analytics/impact" element={<ImpactPage />} />
                <Route path="afridatahub" element={<FeatureRoute module="afridatahub"><AdminRoute><AfriDataHubPage /></AdminRoute></FeatureRoute>} />
                <Route path="rapports" element={<AdminRoute><RapportsPage /></AdminRoute>} />
                <Route path="partenaires" element={<PartnersPage />} />
                <Route path="enquetes" element={<FeatureRoute module="surveys"><SurveysPage /></FeatureRoute>} />
                <Route path="alumni" element={<FeatureRoute module="alumni"><AlumniPage /></FeatureRoute>} />
                <Route path="collecte-donnees" element={<FeatureRoute module="dataCollection"><DataCollectionPage /></FeatureRoute>} />
                <Route path="marketplace" element={<FeatureRoute module="marketplace"><MarketplacePage /></FeatureRoute>} />
                <Route path="webhooks" element={<FeatureRoute module="webhooks"><AdminRoute><WebhooksPage /></AdminRoute></FeatureRoute>} />
                <Route path="events" element={<AdminRoute><EventsPage /></AdminRoute>} />
                <Route path="corbeille" element={<AdminRoute><TrashPage /></AdminRoute>} />
                <Route path="utilisateurs" element={<AdminRoute><UsersPage /></AdminRoute>} />
                <Route path="profil" element={<ProfilePage />} />
                <Route path="parametres" element={<SettingsPage />} />
                <Route path="parametres/import" element={<AdminRoute><ImportPage /></AdminRoute>} />
                <Route path="parametres/securite" element={<SecurityPage />} />
                <Route path="parametres/conformite" element={<AdminRoute><CompliancePage /></AdminRoute>} />
                <Route path="parametres/audit-pii" element={<AdminRoute><PiiAuditPage /></AdminRoute>} />
                <Route path="rh" element={<HrPage />} />
                <Route path="crm" element={<CrmPage />} />
                <Route path="bons-de-commande" element={<PurchaseOrdersPage />} />
                <Route path="comptabilite" element={<Navigate to="/app/comptabilite/ecritures" replace />} />
                <Route path="comptabilite/:section" element={<RoleRoute allow={["staff"]}><AccountingPage /></RoleRoute>} />
                <Route path="finance/tresorerie" element={<AdminRoute><TreasuryPage /></AdminRoute>} />
                <Route path="finance/cap-table" element={<FeatureRoute module="capTable"><CapTablePage /></FeatureRoute>} />
                <Route path="me" element={<MePage />} />
                <Route path="rapports/bailleurs" element={<DonorReportsPage />} />
                <Route path="terrain" element={<FeatureRoute module="dataCollection"><FieldCollectionPage /></FeatureRoute>} />
                <Route path="admin/system-health" element={<AdminRoute><SystemHealthPage /></AdminRoute>} />
                <Route path="admin/api-keys" element={<FeatureRoute module="apiKeys"><AdminRoute><ApiKeysPage /></AdminRoute></FeatureRoute>} />

              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
          </KeyboardShortcutsProvider>
          </CookieConsentProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
    </I18nProvider>
  </QueryClientProvider>
);

export default App;
