// Règles de sécurité pures (testées dans supabase/tests/safety.test.ts).

/** Adresse publique du site, pour les liens envoyés par e-mail. */
export function siteUrl(): string {
  const env = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get("SITE_URL");
  return (env || "https://growhub-managementsystem.online").replace(/\/+$/, "");
}

/** Destinataire d'une facture ou d'un devis : uniquement une adresse de la fiche du client. */
export function resolveRecipient(
  requested: string | undefined | null,
  party: { email?: string | null; contact_email?: string | null } | null | undefined,
): string | null {
  const known = [party?.email, party?.contact_email].map((e) => (e ?? "").trim()).filter(Boolean);
  const wanted = (requested ?? "").trim().toLowerCase();
  if (!wanted) return known[0] ?? null;
  return known.find((e) => e.toLowerCase() === wanted) ?? null;
}

/** Destination d'un webhook : https, hôte public (ni réseau local, ni adresse interne). */
export function isSafeOutboundUrl(value: string): boolean {
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[")) return false; // adresses IPv6 littérales
  if (!host.includes(".") || /\.(localhost|local|internal|lan|home)$/.test(host)) return false;
  const ip = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if ((a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) return false;
  }
  return true;
}
