/**
 * Politique de sécurité du contenu (CSP), injectée dans index.html au build de production
 * uniquement : le serveur de développement (aperçu Lovable) a besoin de scripts en ligne.
 *
 * - scripts : uniquement ceux de l'application (aucun script en ligne, aucun eval) ;
 * - données : uniquement l'application et Supabase (API, temps réel, stockage) ;
 * - styles : en ligne autorisés (composants React, graphiques) + Google Fonts.
 */
export const CSP_DIRECTIVES: Record<string, string[]> = {
  "default-src": ["'self'"],
  "script-src": ["'self'"],
  "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
  "font-src": ["'self'", "data:", "https://fonts.gstatic.com"],
  "img-src": ["'self'", "data:", "blob:", "https:"],
  "connect-src": ["'self'", "https://*.supabase.co", "wss://*.supabase.co"],
  "frame-src": ["'self'", "blob:", "data:"],
  "worker-src": ["'self'", "blob:"],
  "manifest-src": ["'self'"],
  "media-src": ["'self'", "blob:", "https://*.supabase.co"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
};

export function cspContent(): string {
  return Object.entries(CSP_DIRECTIVES).map(([k, v]) => `${k} ${v.join(" ")}`).join("; ");
}
