// Agenda par abonnement (lien privé /functions/v1/calendar-feed?t=<jeton>) pour Google Agenda, Outlook, Apple Calendrier.
// Sans connexion : le jeton est le secret ; régénérer le lien dans l'application invalide l'ancien.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { construireIcs, type ElementAgenda } from "./ics.ts";

Deno.serve(async (req) => {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  if (!/^[0-9a-f]{48}$/i.test(t)) return new Response("Lien d'agenda invalide", { status: 404 });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await admin.rpc("calendar_feed_items", { _token: t });
  if (error) return new Response("Agenda indisponible", { status: 500 });
  return new Response(construireIcs((data ?? []) as ElementAgenda[], "GROW HUB"), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=900", "Content-Disposition": "inline; filename=growhub.ics" },
  });
});
