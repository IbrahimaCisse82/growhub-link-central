// Données AfriDataHub : remises uniquement à l'administration, session validée par le second facteur.
// Elles restent côté serveur pour ne pas être téléchargeables avec le code du site.
import { serveWithCors } from "../_shared/cors.ts";
import { authError, jsonResponse, requireAal2, requireIdentity, requireRole } from "../_shared/auth.ts";
import { afriData } from "./data.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const identity = await requireIdentity(req);
    requireRole(identity, ["super_admin", "coordinator"]);
    requireAal2(req, identity);
    return jsonResponse(afriData, 200, corsHeaders);
  } catch (error) {
    return authError(error, corsHeaders) ?? jsonResponse({ error: "Données indisponibles" }, 500, corsHeaders);
  }
});
