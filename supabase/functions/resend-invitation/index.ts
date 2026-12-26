import { serveWithCors } from "../_shared/cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { authError, requireAal2, requireIdentity, requireRole } from "../_shared/auth.ts";
import { siteUrl } from "../_shared/safety.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin", coordinator: "Coordinateur", project_manager: "Chef de projet",
  mentor: "Mentor", entrepreneur: "Entrepreneur", evaluator: "Évaluateur",
  investor: "Investisseur", funder: "Bailleur",
};

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const identity = await requireIdentity(req);
    requireRole(identity, ["super_admin", "coordinator"]);
    requireAal2(req, identity);
    const user = { id: identity.userId! };
    const adminClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { invitationId, extendExpiry } = await req.json();
    if (!invitationId) {
      return new Response(JSON.stringify({ error: "invitationId requis" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: foundInvitation, error: invError } = await adminClient
      .from("invitations").select("*").eq("id", invitationId).maybeSingle();
    let invitation = foundInvitation;
    if (invError || !invitation) {
      return new Response(JSON.stringify({ error: "Invitation introuvable" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (invitation.status !== "pending") {
      return new Response(JSON.stringify({ error: "Invitation non relançable (statut: " + invitation.status + ")" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Optionally extend expiry by 7 days from now
    if (extendExpiry) {
      const newExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const { data: updated } = await adminClient
        .from("invitations").update({ expires_at: newExpiry }).eq("id", invitationId).select().single();
      if (updated) invitation = updated;
    }

    const expiresAt = new Date(invitation.expires_at);
    const daysRemaining = Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));

    // Adresse fixe du site : jamais celle annoncée par l'appelant
    const inviteUrl = `${siteUrl()}/login?invitation=${invitation.token}`;

    // Count existing reminders for idempotency key uniqueness
    const { count } = await adminClient
      .from("invitation_reminders").select("*", { count: "exact", head: true }).eq("invitation_id", invitationId);

    await adminClient.functions.invoke("send-transactional-email", {
      body: {
        templateName: "invitation-reminder",
        recipientEmail: invitation.email,
        idempotencyKey: `reminder-${invitationId}-${(count ?? 0) + 1}`,
        templateData: {
          inviteUrl,
          roleLabel: ROLE_LABELS[invitation.role] ?? invitation.role,
          daysRemaining,
        },
      },
    });

    await adminClient.from("invitation_reminders").insert({
      invitation_id: invitationId,
      sent_by: user.id,
      reminder_type: "manual",
    });

    return new Response(JSON.stringify({ success: true, inviteUrl, daysRemaining }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const denied = authError(err, corsHeaders);
    if (denied) return denied;
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
