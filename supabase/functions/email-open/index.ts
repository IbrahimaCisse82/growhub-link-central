// Pixel de suivi d'ouverture des e-mails candidats (appelé par le client de messagerie, sans connexion).
// Enregistre la première ouverture et le nombre d'ouvertures ; renvoie toujours une image transparente.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const GIF = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), c => c.charCodeAt(0));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const job = url.searchParams.get("j") ?? "";
  const token = url.searchParams.get("t") ?? "";
  if (UUID.test(job) && /^[0-9a-f]{32}$/i.test(token)) {
    try {
      const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      await admin.rpc("record_application_email_open", { _job: job, _token: token });
    } catch { /* l'image est renvoyée quoi qu'il arrive */ }
  }
  return new Response(GIF, { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, max-age=0" } });
});
