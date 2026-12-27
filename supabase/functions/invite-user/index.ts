import { serveWithCors } from "../_shared/cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { authError, requireAal2, requireIdentity, requireRole } from "../_shared/auth.ts";
import { siteUrl } from "../_shared/safety.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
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

    const { email, role } = await req.json();
    if (!email || !role) {
      return new Response(JSON.stringify({ error: "Email et rôle requis" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    // Inviter un Super Admin est réservé à un Super Admin (contrôle repris par la base)
    if (role === "super_admin" && identity.kind === "user" && !identity.roles.includes("super_admin")) {
      return new Response(JSON.stringify({ error: "Seul un Super Admin peut inviter un Super Admin" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: existing } = await adminClient
      .from("invitations").select("id").eq("email", email).eq("status", "pending").maybeSingle();

    if (existing) {
      return new Response(
        JSON.stringify({ error: "Une invitation est déjà en attente pour cet email" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: invitation, error: insertError } = await adminClient
      .from("invitations").insert({ email, role, invited_by: user.id }).select().single();

    if (insertError) {
      return new Response(JSON.stringify({ error: insertError.message }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get inviter name for personalization
    const { data: inviterProfile } = await adminClient
      .from("profiles").select("full_name").eq("user_id", user.id).maybeSingle();

    // Adresse fixe du site : jamais celle annoncée par l'appelant
    const inviteUrl = `${siteUrl()}/login?invitation=${invitation.token}`;

    // Send email via transactional system
    try {
      await adminClient.functions.invoke("send-transactional-email", {
        body: {
          templateName: "invitation",
          recipientEmail: email,
          idempotencyKey: `invite-${invitation.id}`,
          templateData: {
            inviteUrl,
            roleLabel: ROLE_LABELS[role] ?? role,
            inviterName: inviterProfile?.full_name ?? "Un administrateur",
          },
        },
      });
    } catch (emailErr) {
      console.error("Email send failed (invitation created):", emailErr);
    }

    return new Response(JSON.stringify({ success: true, invitation, inviteUrl }), {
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
