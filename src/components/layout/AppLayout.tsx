import { useState, useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useRealtimeNotifications } from "@/hooks/useRealtimeNotifications";
import AppSidebar from "./AppSidebar";
import AppTopbar from "./AppTopbar";
import PersonaSwitchBar from "./PersonaSwitchBar";
import PersonaGuard from "@/components/auth/PersonaGuard";
import { useIsMobile } from "@/hooks/use-mobile";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import OnboardingWizard from "@/components/onboarding/OnboardingWizard";
import { useAuth } from "@/hooks/useAuth";
import { isLightPersona } from "./navConfig";

const PIN_KEY = "gh_sidebar_pinned";
const readPinned = () => { try { return localStorage.getItem(PIN_KEY) === "1"; } catch { return false; } };

export default function AppLayout() {
  const isMobile = useIsMobile();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, profile, persona, isAdmin } = useAuth();
  const location = useLocation();
  const [pinned, setPinned] = useState(readPinned);
  const togglePinned = () => {
    setPinned((p) => {
      try { localStorage.setItem(PIN_KEY, p ? "0" : "1"); } catch { /* stockage indisponible */ }
      return !p;
    });
  };
  // Pas de barre latérale sur l'accueil (doublon avec les tuiles) ni pour les profils légers.
  const onHome = location.pathname === "/app/accueil";
  const noSidebar = onHome || isLightPersona(persona, isAdmin);
  // Ailleurs : colonne d'icônes repliée par défaut, dépliée si l'utilisateur l'a épinglée.
  const offset = noSidebar ? "" : pinned ? "ml-[240px]" : "ml-[64px]";
  useRealtimeNotifications();

  const storageKey = user ? `gh_onboarded_${user.id}` : null;
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    if (!user || !profile) return;
    const dbDone = !!profile.onboarding_completed_at;
    const localDone = storageKey ? !!localStorage.getItem(storageKey) : false;
    setShowOnboarding(!dbDone && !localDone);
  }, [user, profile, storageKey]);

  const completeOnboarding = () => {
    if (storageKey) localStorage.setItem(storageKey, "1");
    setShowOnboarding(false);
  };

  return (
    <div className="min-h-screen relative z-[1]">
      {showOnboarding && <OnboardingWizard onComplete={completeOnboarding} />}
      {noSidebar ? null : isMobile ? (
        <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
          <SheetContent side="left" className="p-0 w-[240px] bg-card border-border">
            <AppSidebar mobile onNavigate={() => setSidebarOpen(false)} />
          </SheetContent>
        </Sheet>
      ) : (
        <AppSidebar collapsed={!pinned} pinned={pinned} onTogglePin={togglePinned} />
      )}
      <div className={`${isMobile ? "" : offset} min-h-screen flex flex-col transition-[margin] duration-200`}>
        <AppTopbar onToggleSidebar={() => setSidebarOpen(true)} showMenuButton={isMobile && !noSidebar} showHomeButton={!onHome} />
        <PersonaSwitchBar />
        <main className="flex-1 p-4 md:p-7 overflow-y-auto scrollbar-thin">
          <PersonaGuard><Outlet /></PersonaGuard>
        </main>
      </div>
    </div>
  );
}
