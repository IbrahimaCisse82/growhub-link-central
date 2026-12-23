/**
 * CORS restreint : seuls les sites de la plateforme peuvent appeler les fonctions depuis un navigateur.
 *
 * Avant : « Access-Control-Allow-Origin: * » partout, donc n'importe quel site pouvait appeler
 * les fonctions avec le jeton d'un utilisateur connecté qui le visitait.
 *
 * Liste surchargeable par la variable d'environnement ALLOWED_ORIGINS (séparée par des virgules).
 * Les appels serveur à serveur (tâches planifiées, webhooks) n'envoient pas d'en-tête Origin
 * et ne sont pas concernés.
 */
const DEFAULT_ORIGINS = [
  "https://growhub-link-central.lovable.app",
  "https://app.growhub.com",
  "https://growhub-accelerator.com",
  "https://ibrahimacisse82.github.io",
  "https://growhub-managementsystem.online",
  "https://test.growhub-managementsystem.online",
  "http://localhost:8080",
  "http://localhost:5173",
];
// Aperçus Lovable (sous-domaines générés)
const PATTERNS = [/^https:\/\/[a-z0-9-]+\.lovable\.app$/, /^https:\/\/[a-z0-9-]+\.lovableproject\.com$/];

function configuredOrigins(): string[] {
  const env = Deno.env.get("ALLOWED_ORIGINS");
  return env ? env.split(",").map((o) => o.trim()).filter(Boolean) : DEFAULT_ORIGINS;
}

export function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  if (configuredOrigins().includes(origin)) return true;
  return !Deno.env.get("ALLOWED_ORIGINS") && PATTERNS.some((p) => p.test(origin));
}

type Handler = (req: Request) => Response | Promise<Response>;

/** Pose l'en-tête d'origine requête par requête (pas d'objet partagé modifié entre requêtes). */
export function withCors(handler: Handler): Handler {
  return async (req: Request) => {
    const res = await handler(req);
    const origin = req.headers.get("Origin");
    const headers = new Headers(res.headers);
    if (isAllowedOrigin(origin)) headers.set("Access-Control-Allow-Origin", origin!);
    else headers.delete("Access-Control-Allow-Origin");
    headers.append("Vary", "Origin");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}

export function serveWithCors(handler: Handler) {
  return Deno.serve(withCors(handler));
}
