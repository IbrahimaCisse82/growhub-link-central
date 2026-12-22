// Repris de G-SenPaie (src/lib/utils.ts) : échappement HTML et dates JJ/MM/AAAA.
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** N'accepte que les URL d'image sûres (http(s), blob, data:image) ; sinon chaîne vide */
export function safeImageUrl(url: string | undefined | null): string {
  const u = (url || "").trim();
  return /^(https?:|blob:|data:image\/(png|jpe?g|gif|webp|svg\+xml);)/i.test(u) ? escapeHtml(u) : "";
}
export const dateFr = (d?: string | null) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : d || "—");
