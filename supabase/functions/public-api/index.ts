// Public REST API v1 — Bearer auth via api_keys (lv_<prefix>_<secret>)
// Endpoints (GET, portée « read ») : /v1/me, /v1/projects, /v1/grants, /v1/startups,
//   /v1/events?event=<nom>&limit=n (derniers événements, pour les échantillons et l'interrogation Zapier).
// Abonnements REST Hooks (portée « write », compatibles Zapier) :
//   POST /v1/hooks {"target_url": "https://…", "event": "application.submitted" | "*"} → {"id": "…"}
//   DELETE /v1/hooks/<id>   GET /v1/hooks
// Les événements sont ensuite poussés vers target_url par dispatch-domain-webhooks (chaque minute).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { isSafeOutboundUrl } from "../_shared/safety.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
};

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  const parts = token.split("_");
  if (parts.length !== 3 || parts[0] !== "lv") {
    return jsonResponse({ error: "Invalid API key format. Expected lv_<prefix>_<secret>" }, 401);
  }
  const prefix = parts[1];
  const secret = parts[2];
  const hash = await sha256Hex(secret);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: keyRow, error: keyErr } = await admin.rpc("verify_api_key", {
    _prefix: prefix, _hash: hash,
  });
  if (keyErr || !keyRow || (Array.isArray(keyRow) && keyRow.length === 0)) {
    return jsonResponse({ error: "Invalid or revoked API key" }, 401);
  }
  const row = Array.isArray(keyRow) ? keyRow[0] : keyRow;
  const userId: string = row.user_id;
  const scopes: string[] = row.scopes ?? [];
  await admin.rpc("log_api_key_usage", { _id: row.api_key_id });

  const url = new URL(req.url);
  // Strip function prefix; expect path like /v1/<resource>
  const rawPath = url.pathname.replace(/^\/public-api/, "").replace(/^\/functions\/v1\/public-api/, "");
  const seg = rawPath.split("/").filter(Boolean);
  const limit = Math.min(Number(url.searchParams.get("limit") ?? "50"), 200);

  if (seg[0] !== "v1") return jsonResponse({ error: "Use /v1/<resource>" }, 404);
  const resource = seg[1];

  // ── Abonnements REST Hooks (Zapier) ──
  if (resource === "hooks") {
    if (!scopes.includes("write") && !scopes.includes("*")) return jsonResponse({ error: "Missing 'write' scope" }, 403);
    try {
      if (req.method === "GET") {
        const { data, error } = await admin.from("webhook_configs").select("id, url, event_type, is_active, created_at")
          .eq("created_by", userId).eq("source", "api").order("created_at", { ascending: false });
        if (error) throw error;
        return jsonResponse({ data });
      }
      if (req.method === "POST") {
        // Choisir où partent les événements : clé appartenant à un Super Admin seulement (comme en base)
        const { data: owner } = await admin.from("user_roles").select("role").eq("user_id", userId).eq("role", "super_admin");
        if (!owner?.length) return jsonResponse({ error: "Réservé aux clés d'un Super Admin" }, 403);
        const body = await req.json().catch(() => ({}));
        const target = String(body?.target_url ?? body?.hookUrl ?? "").trim();
        const event = String(body?.event ?? "*").trim() || "*";
        let u: URL;
        try { u = new URL(target); } catch { return jsonResponse({ error: "target_url invalide" }, 400); }
        if (!isSafeOutboundUrl(u.toString())) return jsonResponse({ error: "target_url doit être une adresse https publique" }, 400);
        if (!/^[a-z_]+(\.[a-z_]+)*$|^\*$/.test(event)) return jsonResponse({ error: "event invalide" }, 400);
        const { data, error } = await admin.from("webhook_configs").insert({
          name: `API · ${event}`.slice(0, 120), url: u.toString(), event_type: event, created_by: userId, source: "api", is_active: true,
        }).select("id").single();
        if (error) throw error;
        return jsonResponse({ id: data.id }, 201);
      }
      if (req.method === "DELETE" && seg[2]) {
        const { error } = await admin.from("webhook_configs").delete().eq("id", seg[2]).eq("created_by", userId).eq("source", "api");
        if (error) throw error;
        return jsonResponse({ deleted: true });
      }
      return jsonResponse({ error: "Méthode non prise en charge" }, 405);
    } catch (e) {
      return jsonResponse({ error: (e as Error).message }, 500);
    }
  }

  if (req.method !== "GET") return jsonResponse({ error: "Only GET supported" }, 405);
  if (!scopes.includes("read") && !scopes.includes("*")) {
    return jsonResponse({ error: "Missing 'read' scope" }, 403);
  }

  try {
    // Derniers événements (échantillon Zapier / interrogation périodique) : administration seulement
    if (resource === "events") {
      const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", userId).in("role", ["super_admin", "coordinator"]);
      if (!roles?.length) return jsonResponse({ error: "Réservé à l'administration" }, 403);
      const event = url.searchParams.get("event");
      let q = admin.from("domain_events").select("id, event_name, aggregate_type, aggregate_id, payload, occurred_at")
        .order("occurred_at", { ascending: false }).limit(Math.min(limit, 100));
      if (event && event !== "*") q = q.eq("event_name", event);
      const { data, error } = await q;
      if (error) throw error;
      // Même forme que les envois poussés (event, payload…), plus un id stable pour la déduplication Zapier
      return jsonResponse((data ?? []).map((e) => ({ id: e.id, event: e.event_name, aggregate_type: e.aggregate_type, aggregate_id: e.aggregate_id, payload: e.payload, occurred_at: e.occurred_at })));
    }
    if (resource === "me") {
      const { data } = await admin.from("profiles").select("user_id, full_name, email, organization").eq("user_id", userId).maybeSingle();
      return jsonResponse({ data });
    }
    if (resource === "projects") {
      const { data: ids } = await admin.rpc("user_accessible_projects", { _user_id: userId });
      const idList = (ids ?? []).map((r: { user_accessible_projects?: string } | string) =>
        typeof r === "string" ? r : (r as { user_accessible_projects: string }).user_accessible_projects);
      const { data, error } = await admin.from("projects")
        .select("id, name, status, program_id, owner_id, progress, created_at")
        .in("id", idList).limit(limit);
      if (error) throw error;
      return jsonResponse({ data });
    }
    // Seulement ce que le propriétaire de la clé peut voir dans l'application (mêmes règles que la base)
    if (resource === "grants") {
      const { data, error } = await admin.rpc("api_visible_grants", { _user: userId, _limit: limit });
      if (error) throw error;
      return jsonResponse({ data });
    }
    if (resource === "startups") {
      const { data, error } = await admin.rpc("api_visible_startups", { _user: userId, _limit: limit });
      if (error) throw error;
      return jsonResponse({ data });
    }
    return jsonResponse({ error: `Unknown resource: ${resource}` }, 404);
  } catch (e) {
    return jsonResponse({ error: (e as Error).message }, 500);
  }
});
