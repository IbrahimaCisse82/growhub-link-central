// E-mails de transition des funnels de candidature (file application_email_jobs).
// Deux modes : manuel (coordinateur connecté, bouton « Envoyer les e-mails en attente ») et automatique
// (tâche planifiée toutes les 5 minutes, uniquement pour les funnels dont l'envoi automatique est activé).
// Chaque e-mail porte un pixel d'ouverture (fonction email-open, jeton propre à l'e-mail).
import { serveWithCors } from "../_shared/cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface EmailJob {
  id: string;
  recipient_email: string;
  subject: string;
  body: string;
  attempts: number;
  tracking_token?: string;
}

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const versHtml = (texte: string, pixel: string) =>
  `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#111">${echapper(texte).replace(/(https?:\/\/(?:(?!&quot;|&#39;|&lt;|&gt;)[^\s<])+)/g, '<a href="$1">$1</a>').replace(/\n/g, "<br>")}</div><img src="${pixel}" width="1" height="1" alt="" style="display:none">`;

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    // Tâche planifiée : secret partagé vérifié contre le coffre de la base, ou clé de service
    const secretRecu = req.headers.get("x-cron-secret");
    let parCron = authHeader === `Bearer ${serviceKey}`;
    if (!parCron && secretRecu) {
      const verif = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
      const { data: ok } = await verif.rpc("verify_application_email_cron_secret", { _secret: secretRecu });
      parCron = ok === true;
      if (!parCron) {
        return new Response(JSON.stringify({ error: "Secret invalide" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }
    if (!authHeader && !parCron) {
      return new Response(JSON.stringify({ error: "Non authentifié" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("EMAIL_FROM") ?? "GrowHub <no-reply@example.com>";

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    if (!parCron) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader! } },
      });
      const { data: { user }, error: userError } = await userClient.auth.getUser();
      if (userError || !user) {
        return new Response(JSON.stringify({ error: "Non authentifié" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: roles } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .in("role", ["super_admin", "coordinator"]);
      if (!roles || roles.length === 0) {
        return new Response(JSON.stringify({ error: "Accès refusé" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // Envoi déclenché manuellement par un coordinateur, éventuellement limité à un funnel.
    // Les destinataires viennent de la file (remplie par la base), jamais de la requête.
    let funnelId: string | null = null;
    try { const b = await req.json(); funnelId = typeof b?.funnel_id === "string" ? b.funnel_id : null; } catch { /* corps vide */ }
    const reminderResult = 0;

    // Mode automatique : seulement les funnels dont l'envoi automatique est activé
    let funnelsAuto: string[] | null = null;
    if (parCron) {
      const { data: f } = await adminClient.from("application_funnels").select("id").eq("auto_send", true);
      funnelsAuto = (f ?? []).map((x: { id: string }) => x.id);
      if (funnelsAuto.length === 0) {
        return new Response(JSON.stringify({ success: true, processed: 0, sent: 0, failed: 0, mode: "auto" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }
    let requete = adminClient
      .from("application_email_jobs")
      .select("id, recipient_email, subject, body, attempts, tracking_token")
      .eq("status", "queued")
      .match(funnelId ? { funnel_id: funnelId } : {})
      .order("created_at", { ascending: true })
      .limit(50);
    if (funnelsAuto) requete = requete.in("funnel_id", funnelsAuto);
    const { data: jobs, error: queueError } = await requete;

    if (queueError) {
      return new Response(JSON.stringify({ error: queueError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!resendApiKey) {
      return new Response(JSON.stringify({
        error: "RESEND_API_KEY manquante",
        queued: jobs?.length ?? 0,
        reminders_enqueued: reminderResult ?? 0,
      }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let sent = 0;
    let failed = 0;

    for (const job of (jobs ?? []) as EmailJob[]) {
      try {
        const resp = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [job.recipient_email],
            subject: job.subject,
            text: job.body,
            html: versHtml(job.body, `${supabaseUrl}/functions/v1/email-open?j=${job.id}&t=${job.tracking_token ?? ""}`),
          }),
        });

        if (!resp.ok) {
          const txt = await resp.text();
          await adminClient
            .from("application_email_jobs")
            .update({
              status: "failed",
              attempts: (job.attempts ?? 0) + 1,
              last_attempt_at: new Date().toISOString(),
              error: txt.slice(0, 1000),
            })
            .eq("id", job.id);
          failed += 1;
          continue;
        }

        await adminClient
          .from("application_email_jobs")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
            attempts: (job.attempts ?? 0) + 1,
            last_attempt_at: new Date().toISOString(),
            error: null,
          })
          .eq("id", job.id);
        sent += 1;
      } catch (err) {
        await adminClient
          .from("application_email_jobs")
          .update({
            status: "failed",
            attempts: (job.attempts ?? 0) + 1,
            last_attempt_at: new Date().toISOString(),
            error: String((err as Error).message).slice(0, 1000),
          })
          .eq("id", job.id);
        failed += 1;
      }
    }

    return new Response(JSON.stringify({
      success: true,
      reminders_enqueued: reminderResult ?? 0,
      processed: jobs?.length ?? 0,
      sent,
      failed,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
