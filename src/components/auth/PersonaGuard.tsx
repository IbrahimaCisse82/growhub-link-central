import { useEffect } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { isPathAllowedForPersona } from "@/components/layout/navConfig";

/**
 * Garde commune à toutes les pages de l'application : une page absente des modules du
 * profil renvoie à l'accueil, même si l'adresse est tapée à la main. La protection des
 * données reste assurée côté base (RLS) ; ce garde évite d'afficher des écrans hors profil.
 */
export default function PersonaGuard({ children }: { children: React.ReactNode }) {
  const { persona, isAdmin, loading } = useAuth();
  const { pathname } = useLocation();
  const allowed = loading || isPathAllowedForPersona(pathname, persona, isAdmin);

  useEffect(() => {
    if (!allowed) toast.error("Ce module n'est pas accessible avec votre profil.");
  }, [allowed, pathname]);

  if (!allowed) return <Navigate to="/app/accueil" replace />;
  return <>{children}</>;
}
