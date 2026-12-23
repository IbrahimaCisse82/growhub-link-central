// Synchronisation des agendas Google / Outlook (deux sens) :
//   POST {action:"config"}                        → fournisseurs configurés (utilisateur connecté)
//   POST {action:"start", provider, return_to}    → adresse d'autorisation du fournisseur
//   GET  /calendar-sync/callback?code&state       → retour du fournisseur, enregistre la connexion, renvoie vers l'application
//   POST {action:"sync"}                          → ses agendas (utilisateur) ou tous (tâche planifiée, x-cron-secret)
//   POST {action:"disconnect", provider}          → retire l'agenda GROW HUB et oublie les jetons
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { isAllowedOrigin, serveWithCors } from "../_shared/cors.ts";
import { authError, jsonResponse, requireIdentity } from "../_shared/auth.ts";
import { chiffrer, dechiffrer, type Correspondance, empreinte, type Element, type Fournisseur, fusionnerCreneaux, planifier, retourAutorise, supprimesDansAgenda } from "./sync.ts";
import * as P from "./providers.ts";

const cors = { "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const FOURNISSEURS: Fournisseur[] = ["google", "microsoft"];
const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const REDIRECT = `${URL_BASE}/functions/v1/calendar-sync/callback`;
const admin = () => createClient(URL_BASE, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cleJetons = () => {
  const k = Deno.env.get("CALENDAR_TOKEN_KEY");
  if (!k) throw new Error("CALENDAR_TOKEN_KEY absent");
  return k;
};

interface Connexion {
  id: string; user_id: string; provider: Fournisseur; refresh_token_enc: string; access_token_enc: string | null;
  token_expires_at: string | null; external_calendar_id: string | null; status: string;
}

async function jetonValide(db: SupabaseClient, c: Connexion): Promise<string> {
  const cfg = P.configFournisseur(c.provider);
  if (!cfg) throw new Error("Fournisseur non configuré");
  if (c.access_token_enc && c.token_expires_at && new Date(c.token_expires_at).getTime() > Date.now() + 60_000) {
    return await dechiffrer(c.access_token_enc, cleJetons());
  }
  const j = await P.rafraichir(c.provider, cfg, await dechiffrer(c.refresh_token_enc, cleJetons()));
  const maj: Record<string, unknown> = {
    access_token_enc: await chiffrer(j.access_token, cleJetons()),
    token_expires_at: new Date(Date.now() + j.expires_in * 1000).toISOString(),
  };
  if (j.refresh_token) maj.refresh_token_enc = await chiffrer(j.refresh_token, cleJetons());
  await db.from("calendar_connections").update(maj).eq("id", c.id);
  return j.access_token;
}

/** Une connexion : nettoie les suppressions faites dans l'agenda, pousse les changements GROW HUB, importe les créneaux occupés. */
async function synchroniser(db: SupabaseClient, c: Connexion) {
  const bilan = { crees: 0, modifies: 0, retires: 0, supprimes_agenda: 0, ignores: 0, occupes: 0 };
  try {
    const token = await jetonValide(db, c);
    let agenda = c.external_calendar_id;
    let ids = agenda ? await P.idsPresents(c.provider, token, agenda) : null;
    if (!agenda || ids === null) {
      // Agenda GROW HUB absent ou supprimé par l'utilisateur : on le recrée et on repart de zéro
      agenda = await P.creerAgenda(c.provider, token);
      await db.from("calendar_connections").update({ external_calendar_id: agenda }).eq("id", c.id);
      await db.from("calendar_sync_items").delete().eq("connection_id", c.id);
      ids = new Set();
    }
    const { data: lignes } = await db.from("calendar_sync_items").select("item_uid, external_id, content_hash, deleted_externally").eq("connection_id", c.id);
    let corr = (lignes ?? []) as Correspondance[];

    // Agenda → GROW HUB : un élément supprimé par l'utilisateur dans son agenda n'est plus recréé
    const effaces = supprimesDansAgenda(corr, ids);
    if (effaces.length) {
      await db.from("calendar_sync_items").update({ deleted_externally: true, updated_at: new Date().toISOString() })
        .eq("connection_id", c.id).in("item_uid", effaces.map((e) => e.item_uid));
      const set = new Set(effaces.map((e) => e.item_uid));
      corr = corr.map((x) => set.has(x.item_uid) ? { ...x, deleted_externally: true } : x);
      bilan.supprimes_agenda = effaces.length;
    }

    // GROW HUB → agenda
    const { data: elements, error } = await db.rpc("calendar_items_for_user", { _user: c.user_id });
    if (error) throw new Error(error.message);
    const plan = planifier((elements ?? []) as Element[], corr);
    bilan.ignores = plan.ignores;
    for (const e of plan.creer) {
      const id = await P.creerEvenement(c.provider, token, agenda, e);
      await db.from("calendar_sync_items").upsert({ connection_id: c.id, item_uid: e.uid, external_id: id, content_hash: empreinte(e), deleted_externally: false, updated_at: new Date().toISOString() });
      bilan.crees++;
    }
    for (const m of plan.modifier) {
      const ok = await P.modifierEvenement(c.provider, token, agenda, m.external_id, m.element);
      await db.from("calendar_sync_items").update(ok ? { content_hash: empreinte(m.element), updated_at: new Date().toISOString() } : { deleted_externally: true })
        .eq("connection_id", c.id).eq("item_uid", m.element.uid);
      if (ok) bilan.modifies++; else bilan.supprimes_agenda++;
    }
    for (const s of plan.supprimer) {
      await P.supprimerEvenement(c.provider, token, agenda, s.external_id);
      await db.from("calendar_sync_items").delete().eq("connection_id", c.id).eq("item_uid", s.item_uid);
      bilan.retires++;
    }

    // Agenda → GROW HUB : créneaux occupés (sans titre), remplacés à chaque passage
    const occupes = fusionnerCreneaux(await P.creneauxOccupes(c.provider, token));
    await db.from("calendar_external_busy").delete().eq("connection_id", c.id);
    if (occupes.length) await db.from("calendar_external_busy").insert(occupes.map((o) => ({ ...o, connection_id: c.id, user_id: c.user_id })));
    bilan.occupes = occupes.length;

    await db.from("calendar_connections").update({ status: "active", last_sync_at: new Date().toISOString(), last_error: null }).eq("id", c.id);
    return { provider: c.provider, ok: true, ...bilan };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const revoque = msg === "ACCES_REVOQUE";
    await db.from("calendar_connections").update({
      status: revoque ? "revoque" : "erreur",
      last_error: revoque ? "Accès retiré dans le compte Google / Microsoft : reconnectez l'agenda." : msg.slice(0, 500),
    }).eq("id", c.id);
    return { provider: c.provider, ok: false, erreur: revoque ? "acces_revoque" : msg.slice(0, 200), ...bilan };
  }
}

function pageRetour(retour: string | null, etat: string): Response {
  if (retour) {
    const u = new URL(retour);
    u.searchParams.set("agenda", etat);
    return new Response(null, { status: 302, headers: { Location: u.toString() } });
  }
  return new Response(`Connexion de l'agenda : ${etat}. Vous pouvez fermer cette page.`, { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

async function callback(url: URL): Promise<Response> {
  const db = admin();
  const state = url.searchParams.get("state") ?? "";
  if (!/^[0-9a-f]{48}$/.test(state)) return pageRetour(null, "lien invalide");
  const { data: st } = await db.from("calendar_oauth_states").delete().eq("state", state).select("user_id, provider, return_to, created_at").maybeSingle();
  if (!st || Date.now() - new Date(st.created_at).getTime() > 10 * 60_000) return pageRetour(null, "lien expiré");
  const retour = st.return_to as string;
  const code = url.searchParams.get("code");
  if (!code) return pageRetour(retour, "refuse");
  const p = st.provider as Fournisseur;
  const cfg = P.configFournisseur(p);
  if (!cfg) return pageRetour(retour, "non_configure");
  try {
    const j = await P.echangerCode(p, cfg, code, REDIRECT);
    if (!j.refresh_token) return pageRetour(retour, "sans_acces_hors_ligne");
    const email = await P.emailCompte(p, j.access_token).catch(() => null);
    const { data: ancienne } = await db.from("calendar_connections").select("external_calendar_id").eq("user_id", st.user_id).eq("provider", p).maybeSingle();
    const { data: c, error } = await db.from("calendar_connections").upsert({
      user_id: st.user_id, provider: p, account_email: email,
      refresh_token_enc: await chiffrer(j.refresh_token, cleJetons()),
      access_token_enc: await chiffrer(j.access_token, cleJetons()),
      token_expires_at: new Date(Date.now() + j.expires_in * 1000).toISOString(),
      external_calendar_id: ancienne?.external_calendar_id ?? null, status: "active", last_error: null,
    }, { onConflict: "user_id,provider" }).select("*").single();
    if (error || !c) throw new Error(error?.message ?? "Enregistrement impossible");
    await synchroniser(db, c as Connexion);
    return pageRetour(retour, "connecte");
  } catch (err) {
    console.error("calendar-sync callback", err);
    return pageRetour(retour, "erreur");
  }
}

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const url = new URL(req.url);
  if (req.method === "GET" && url.pathname.endsWith("/callback")) return await callback(url);
  if (req.method !== "POST") return jsonResponse({ error: "Méthode non permise" }, 405, cors);

  try {
    const id = await requireIdentity(req);
    const body = await req.json().catch(() => ({})) as { action?: string; provider?: string; return_to?: string };
    const db = admin();

    if (body.action === "config") {
      return jsonResponse({ fournisseurs: FOURNISSEURS.filter((p) => P.configFournisseur(p)), chiffrement: !!Deno.env.get("CALENDAR_TOKEN_KEY") }, 200, cors);
    }

    if (body.action === "sync") {
      let q = db.from("calendar_connections").select("*").neq("status", "revoque");
      if (id.kind === "user") q = q.eq("user_id", id.userId!);
      const { data } = await q.limit(id.kind === "user" ? 2 : 200);
      const resultats = [];
      for (const c of (data ?? []) as Connexion[]) resultats.push(await synchroniser(db, c));
      return jsonResponse({ resultats }, 200, cors);
    }

    if (id.kind !== "user") return jsonResponse({ error: "Action réservée à un utilisateur connecté" }, 400, cors);
    const p = body.provider as Fournisseur;
    if (!FOURNISSEURS.includes(p)) return jsonResponse({ error: "Fournisseur inconnu" }, 400, cors);

    if (body.action === "start") {
      const cfg = P.configFournisseur(p);
      if (!cfg || !Deno.env.get("CALENDAR_TOKEN_KEY")) return jsonResponse({ error: "non_configure" }, 503, cors);
      if (!body.return_to || !retourAutorise(body.return_to, isAllowedOrigin)) return jsonResponse({ error: "Adresse de retour refusée" }, 400, cors);
      const state = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
      const { error } = await db.from("calendar_oauth_states").insert({ state, user_id: id.userId, provider: p, return_to: body.return_to });
      if (error) throw new Error(error.message);
      return jsonResponse({ url: P.urlAutorisation(p, cfg, REDIRECT, state) }, 200, cors);
    }

    if (body.action === "disconnect") {
      const { data: c } = await db.from("calendar_connections").select("*").eq("user_id", id.userId!).eq("provider", p).maybeSingle();
      if (!c) return jsonResponse({ ok: true }, 200, cors);
      // Retire l'agenda GROW HUB du compte (best effort), puis oublie les jetons
      try {
        const token = await jetonValide(db, c as Connexion);
        if (c.external_calendar_id) await P.supprimerAgenda(p, token, c.external_calendar_id);
      } catch (err) { console.warn("calendar-sync disconnect", err); }
      await db.from("calendar_connections").delete().eq("id", c.id);
      return jsonResponse({ ok: true }, 200, cors);
    }

    return jsonResponse({ error: "Action inconnue" }, 400, cors);
  } catch (err) {
    const r = authError(err, cors);
    if (r) return r;
    console.error("calendar-sync", err);
    return jsonResponse({ error: err instanceof Error ? err.message : "Erreur" }, 500, cors);
  }
});
