// Calculs de la synchronisation des agendas (sans accès réseau) : testés dans supabase/tests/calendarSync.test.ts
export type Fournisseur = "google" | "microsoft";

export interface Element {
  uid: string; title: string; starts_at: string; ends_at: string | null; all_day: boolean;
  location?: string | null; url?: string | null; description?: string | null; updated_at?: string | null;
}

export interface Correspondance { item_uid: string; external_id: string; content_hash: string; deleted_externally: boolean }

export interface Plan {
  creer: Element[];
  modifier: { element: Element; external_id: string }[];
  supprimer: Correspondance[];
  /** Éléments supprimés par l'utilisateur dans son agenda : respectés, jamais recréés. */
  ignores: number;
}

/** Empreinte du contenu visible d'un élément (FNV-1a 64 bits, hexadécimal). */
export function empreinte(e: Element): string {
  const s = JSON.stringify([e.title, e.starts_at, e.ends_at, e.all_day, e.location ?? "", e.url ?? "", e.description ?? ""]);
  let h = 0xcbf29ce484222325n;
  const octets = new TextEncoder().encode(s);
  for (const o of octets) { h ^= BigInt(o); h = (h * 0x100000001b3n) & 0xffffffffffffffffn; }
  return h.toString(16).padStart(16, "0");
}

/** Ce qu'il faut créer, modifier et retirer dans l'agenda externe. */
export function planifier(elements: Element[], correspondances: Correspondance[]): Plan {
  const parUid = new Map(correspondances.map((c) => [c.item_uid, c]));
  const presents = new Set(elements.map((e) => e.uid));
  const plan: Plan = { creer: [], modifier: [], supprimer: [], ignores: 0 };
  for (const e of elements) {
    const c = parUid.get(e.uid);
    if (!c) plan.creer.push(e);
    else if (c.deleted_externally) plan.ignores++;
    else if (c.content_hash !== empreinte(e)) plan.modifier.push({ element: e, external_id: c.external_id });
  }
  for (const c of correspondances) if (!presents.has(c.item_uid) && !c.deleted_externally) plan.supprimer.push(c);
  return plan;
}

/** Correspondances dont l'événement n'existe plus dans l'agenda externe (supprimé par l'utilisateur). */
export function supprimesDansAgenda(correspondances: Correspondance[], idsExternes: Set<string>): Correspondance[] {
  return correspondances.filter((c) => !c.deleted_externally && !idsExternes.has(c.external_id));
}

const jour = (iso: string) => new Date(iso).toISOString().slice(0, 10);
const finJourneeEntiere = (e: Element) => e.ends_at ?? new Date(new Date(e.starts_at).getTime() + 86_400_000).toISOString();
const finHoraire = (e: Element) => e.ends_at ?? new Date(new Date(e.starts_at).getTime() + 3_600_000).toISOString();

function texte(e: Element): string {
  return [e.description ?? "", e.url ? `Lien : ${e.url}` : "", "— Ajouté par GROW HUB (modifiez l'élément dans la plateforme)."]
    .filter(Boolean).join("\n\n");
}

/** Événement au format Google Agenda (API v3). */
export function versGoogle(e: Element): Record<string, unknown> {
  return {
    summary: e.title,
    description: texte(e),
    location: e.location ?? undefined,
    start: e.all_day ? { date: jour(e.starts_at) } : { dateTime: new Date(e.starts_at).toISOString() },
    end: e.all_day ? { date: jour(finJourneeEntiere(e)) } : { dateTime: new Date(finHoraire(e)).toISOString() },
    transparency: e.all_day ? "transparent" : "opaque",
    extendedProperties: { private: { growhubUid: e.uid } },
  };
}

/** Événement au format Microsoft Graph (Outlook / 365). */
export function versMicrosoft(e: Element): Record<string, unknown> {
  const heure = (iso: string) => new Date(iso).toISOString().slice(0, 19);
  return {
    subject: e.title,
    body: { contentType: "text", content: texte(e) },
    location: e.location ? { displayName: e.location } : undefined,
    isAllDay: e.all_day,
    start: { dateTime: e.all_day ? `${jour(e.starts_at)}T00:00:00` : heure(e.starts_at), timeZone: "UTC" },
    end: { dateTime: e.all_day ? `${jour(finJourneeEntiere(e))}T00:00:00` : heure(finHoraire(e)), timeZone: "UTC" },
    showAs: e.all_day ? "free" : "busy",
    isReminderOn: !e.all_day,
  };
}

export interface Creneau { starts_at: string; ends_at: string }

/** Fusionne les créneaux qui se chevauchent ou se touchent ; ignore les créneaux vides ou inversés. */
export function fusionnerCreneaux(creneaux: Creneau[]): Creneau[] {
  const tries = creneaux
    .map((c) => ({ d: new Date(c.starts_at).getTime(), f: new Date(c.ends_at).getTime() }))
    .filter((c) => Number.isFinite(c.d) && Number.isFinite(c.f) && c.f > c.d)
    .sort((a, b) => a.d - b.d);
  const res: { d: number; f: number }[] = [];
  for (const c of tries) {
    const der = res[res.length - 1];
    if (der && c.d <= der.f) der.f = Math.max(der.f, c.f);
    else res.push({ ...c });
  }
  return res.map((c) => ({ starts_at: new Date(c.d).toISOString(), ends_at: new Date(c.f).toISOString() }));
}

/** Adresse de retour acceptée seulement vers les sites de la plateforme (pas de redirection ouverte). */
export function retourAutorise(url: string, origineAutorisee: (origine: string) => boolean): boolean {
  try {
    const u = new URL(url);
    return origineAutorisee(u.origin) && (u.pathname.startsWith("/app") || u.pathname.startsWith("/growhub-link-central/app"));
  } catch { return false; }
}

// Chiffrement AES-GCM des jetons (clé de 32 octets en base64 dans le secret CALENDAR_TOKEN_KEY)
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function cle(cleB64: string): Promise<CryptoKey> {
  const brute = deB64(cleB64);
  if (brute.length !== 32) throw new Error("CALENDAR_TOKEN_KEY doit faire 32 octets (base64)");
  return crypto.subtle.importKey("raw", brute, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function chiffrer(texteClair: string, cleB64: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cle(cleB64), new TextEncoder().encode(texteClair)));
  return `v1.${b64(iv)}.${b64(ct)}`;
}

export async function dechiffrer(chiffre: string, cleB64: string): Promise<string> {
  const [v, iv, ct] = chiffre.split(".");
  if (v !== "v1" || !iv || !ct) throw new Error("Jeton chiffré illisible");
  const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deB64(iv) }, await cle(cleB64), deB64(ct));
  return new TextDecoder().decode(clair);
}
