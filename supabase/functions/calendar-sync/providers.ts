// Appels aux API Google Agenda et Microsoft Graph (Outlook / 365).
import { type Creneau, type Element, type Fournisseur, versGoogle, versMicrosoft } from "./sync.ts";

export interface Config { clientId: string; clientSecret: string }

export function configFournisseur(p: Fournisseur): Config | null {
  const id = Deno.env.get(p === "google" ? "GOOGLE_CALENDAR_CLIENT_ID" : "MS_CALENDAR_CLIENT_ID");
  const secret = Deno.env.get(p === "google" ? "GOOGLE_CALENDAR_CLIENT_SECRET" : "MS_CALENDAR_CLIENT_SECRET");
  return id && secret ? { clientId: id, clientSecret: secret } : null;
}

// Droits minimaux : Google ne voit que l'agenda créé par GROW HUB et les plages occupées (sans détails) de l'agenda principal.
const SCOPES: Record<Fournisseur, string> = {
  google: "openid email https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.freebusy",
  microsoft: "offline_access openid email User.Read Calendars.ReadWrite",
};
const MS = "https://login.microsoftonline.com/common/oauth2/v2.0";
const GRAPH = "https://graph.microsoft.com/v1.0";
const GCAL = "https://www.googleapis.com/calendar/v3";

export function urlAutorisation(p: Fournisseur, cfg: Config, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: cfg.clientId, redirect_uri: redirectUri, response_type: "code", scope: SCOPES[p], state });
  if (p === "google") { q.set("access_type", "offline"); q.set("prompt", "consent"); return `https://accounts.google.com/o/oauth2/v2/auth?${q}`; }
  q.set("response_mode", "query"); q.set("prompt", "select_account");
  return `${MS}/authorize?${q}`;
}

export interface Jetons { access_token: string; refresh_token?: string; expires_in: number }

async function jetons(p: Fournisseur, cfg: Config, corps: Record<string, string>): Promise<Jetons> {
  const url = p === "google" ? "https://oauth2.googleapis.com/token" : `${MS}/token`;
  const params = new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...corps });
  if (p === "microsoft") params.set("scope", SCOPES.microsoft);
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: params });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error === "invalid_grant" ? "ACCES_REVOQUE" : `Jeton refusé (${j.error ?? r.status})`);
  return j as Jetons;
}

export const echangerCode = (p: Fournisseur, cfg: Config, code: string, redirectUri: string) =>
  jetons(p, cfg, { grant_type: "authorization_code", code, redirect_uri: redirectUri });
export const rafraichir = (p: Fournisseur, cfg: Config, refreshToken: string) =>
  jetons(p, cfg, { grant_type: "refresh_token", refresh_token: refreshToken });

async function api(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
  if (r.status === 401) throw new Error("ACCES_REVOQUE");
  return r;
}
async function json<T>(r: Response, quoi: string): Promise<T> {
  if (!r.ok) throw new Error(`${quoi} : ${r.status} ${(await r.text()).slice(0, 200)}`);
  return await r.json() as T;
}

export async function emailCompte(p: Fournisseur, token: string): Promise<string | null> {
  if (p === "google") {
    const j = await json<{ email?: string }>(await api(token, "https://openidconnect.googleapis.com/v1/userinfo"), "Compte Google");
    return j.email ?? null;
  }
  const j = await json<{ mail?: string; userPrincipalName?: string }>(await api(token, `${GRAPH}/me?$select=mail,userPrincipalName`), "Compte Microsoft");
  return j.mail ?? j.userPrincipalName ?? null;
}

/** Agenda « GROW HUB » dédié : tout ce que la plateforme ajoute y est rangé, et peut être masqué d'un clic. */
export async function creerAgenda(p: Fournisseur, token: string): Promise<string> {
  if (p === "google") {
    const j = await json<{ id: string }>(await api(token, `${GCAL}/calendars`, { method: "POST", body: JSON.stringify({ summary: "GROW HUB", timeZone: "Africa/Dakar", description: "Entretiens, coachings, événements, tâches et jalons GROW HUB" }) }), "Création de l'agenda Google");
    return j.id;
  }
  const j = await json<{ id: string }>(await api(token, `${GRAPH}/me/calendars`, { method: "POST", body: JSON.stringify({ name: "GROW HUB" }) }), "Création de l'agenda Outlook");
  return j.id;
}

/** Identifiants des événements encore présents dans l'agenda GROW HUB (ceux absents ont été supprimés par l'utilisateur). */
export async function idsPresents(p: Fournisseur, token: string, agenda: string): Promise<Set<string> | null> {
  const ids = new Set<string>();
  if (p === "google") {
    let page: string | undefined;
    const debut = new Date(Date.now() - 62 * 86_400_000).toISOString();
    do {
      const q = new URLSearchParams({ maxResults: "2500", timeMin: debut, fields: "items(id,status),nextPageToken" });
      if (page) q.set("pageToken", page);
      const r = await api(token, `${GCAL}/calendars/${encodeURIComponent(agenda)}/events?${q}`);
      if (r.status === 404) return null; // agenda supprimé par l'utilisateur
      const j = await json<{ items?: { id: string; status?: string }[]; nextPageToken?: string }>(r, "Lecture de l'agenda Google");
      for (const it of j.items ?? []) if (it.status !== "cancelled") ids.add(it.id);
      page = j.nextPageToken;
    } while (page);
    return ids;
  }
  let url: string | undefined = `${GRAPH}/me/calendars/${encodeURIComponent(agenda)}/events?$select=id&$top=500`;
  while (url) {
    const r = await api(token, url);
    if (r.status === 404) return null;
    const j = await json<{ value?: { id: string }[]; "@odata.nextLink"?: string }>(r, "Lecture de l'agenda Outlook");
    for (const it of j.value ?? []) ids.add(it.id);
    url = j["@odata.nextLink"];
  }
  return ids;
}

export async function creerEvenement(p: Fournisseur, token: string, agenda: string, e: Element): Promise<string> {
  const url = p === "google" ? `${GCAL}/calendars/${encodeURIComponent(agenda)}/events` : `${GRAPH}/me/calendars/${encodeURIComponent(agenda)}/events`;
  const j = await json<{ id: string }>(await api(token, url, { method: "POST", body: JSON.stringify(p === "google" ? versGoogle(e) : versMicrosoft(e)) }), "Ajout d'un événement");
  return j.id;
}

/** Renvoie false si l'événement n'existe plus (supprimé côté agenda). */
export async function modifierEvenement(p: Fournisseur, token: string, agenda: string, id: string, e: Element): Promise<boolean> {
  const url = p === "google" ? `${GCAL}/calendars/${encodeURIComponent(agenda)}/events/${encodeURIComponent(id)}` : `${GRAPH}/me/events/${encodeURIComponent(id)}`;
  const r = await api(token, url, { method: "PATCH", body: JSON.stringify(p === "google" ? versGoogle(e) : versMicrosoft(e)) });
  if (r.status === 404 || r.status === 410) return false;
  await json(r, "Modification d'un événement");
  return true;
}

export async function supprimerEvenement(p: Fournisseur, token: string, agenda: string, id: string): Promise<void> {
  const url = p === "google" ? `${GCAL}/calendars/${encodeURIComponent(agenda)}/events/${encodeURIComponent(id)}` : `${GRAPH}/me/events/${encodeURIComponent(id)}`;
  const r = await api(token, url, { method: "DELETE" });
  if (!r.ok && r.status !== 404 && r.status !== 410) throw new Error(`Retrait d'un événement : ${r.status}`);
}

export async function supprimerAgenda(p: Fournisseur, token: string, agenda: string): Promise<void> {
  const url = p === "google" ? `${GCAL}/calendars/${encodeURIComponent(agenda)}` : `${GRAPH}/me/calendars/${encodeURIComponent(agenda)}`;
  await api(token, url, { method: "DELETE" }).catch(() => undefined);
}

/** Créneaux occupés de l'agenda principal (60 jours), sans titre ni détail. */
export async function creneauxOccupes(p: Fournisseur, token: string): Promise<Creneau[]> {
  const debut = new Date().toISOString();
  const fin = new Date(Date.now() + 60 * 86_400_000).toISOString();
  if (p === "google") {
    const j = await json<{ calendars?: { primary?: { busy?: { start: string; end: string }[] } } }>(
      await api(token, `${GCAL}/freeBusy`, { method: "POST", body: JSON.stringify({ timeMin: debut, timeMax: fin, items: [{ id: "primary" }] }) }), "Disponibilités Google");
    return (j.calendars?.primary?.busy ?? []).map((b) => ({ starts_at: b.start, ends_at: b.end }));
  }
  const res: Creneau[] = [];
  let url: string | undefined = `${GRAPH}/me/calendar/calendarView?${new URLSearchParams({ startDateTime: debut, endDateTime: fin, $select: "start,end,showAs", $top: "500" })}`;
  while (url) {
    const j: { value?: { start: { dateTime: string }; end: { dateTime: string }; showAs?: string }[]; "@odata.nextLink"?: string } =
      await json(await api(token, url, { headers: { Prefer: 'outlook.timezone="UTC"' } }), "Disponibilités Outlook");
    for (const v of j.value ?? []) if (v.showAs !== "free") res.push({ starts_at: `${v.start.dateTime.slice(0, 19)}Z`, ends_at: `${v.end.dateTime.slice(0, 19)}Z` });
    url = j["@odata.nextLink"];
  }
  return res;
}
