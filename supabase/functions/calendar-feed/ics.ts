// Construction d'un agenda iCalendar (RFC 5545), sans dépendance : testé dans supabase/tests/calendarFeed.test.ts
export interface ElementAgenda {
  uid: string; title: string; starts_at: string; ends_at: string | null; all_day: boolean;
  location?: string | null; url?: string | null; description?: string | null; updated_at?: string | null;
}

const echapper = (v: string) => v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const horodatage = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const jour = (iso: string) => iso.slice(0, 10).replace(/-/g, "");

/** Lignes repliées à 75 octets (RFC 5545 §3.1). */
export function replier(ligne: string): string {
  const octets = new TextEncoder().encode(ligne);
  if (octets.length <= 75) return ligne;
  const morceaux: string[] = []; let courant = ""; let taille = 0;
  for (const ch of ligne) {
    const t = new TextEncoder().encode(ch).length;
    if (taille + t > (morceaux.length ? 74 : 75)) { morceaux.push(courant); courant = ""; taille = 0; }
    courant += ch; taille += t;
  }
  morceaux.push(courant);
  return morceaux.join("\r\n ");
}

export function construireIcs(elements: ElementAgenda[], nom = "GrowHub", maintenant = new Date().toISOString()): string {
  const l: string[] = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GROW HUB//Agenda//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${echapper(nom)}`, "X-WR-TIMEZONE:Africa/Dakar", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"];
  for (const e of elements) {
    l.push("BEGIN:VEVENT", `UID:${e.uid}@growhub`, `DTSTAMP:${horodatage(e.updated_at || maintenant)}`);
    if (e.all_day) {
      l.push(`DTSTART;VALUE=DATE:${jour(e.starts_at)}`, `DTEND;VALUE=DATE:${jour(e.ends_at || e.starts_at)}`);
    } else {
      l.push(`DTSTART:${horodatage(e.starts_at)}`, `DTEND:${horodatage(e.ends_at || e.starts_at)}`);
    }
    l.push(`SUMMARY:${echapper(e.title)}`);
    if (e.location) l.push(`LOCATION:${echapper(e.location)}`);
    const desc = [e.description, e.url].filter(Boolean).join("\n");
    if (desc) l.push(`DESCRIPTION:${echapper(desc)}`);
    if (e.url) l.push(`URL:${e.url.replace(/[\r\n]/g, "")}`);
    l.push("END:VEVENT");
  }
  l.push("END:VCALENDAR");
  return l.map(replier).join("\r\n") + "\r\n";
}
