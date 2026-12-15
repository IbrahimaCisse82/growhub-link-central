/** Échappe un texte avant de l'insérer dans du HTML construit à la main (fenêtres d'impression…). */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Copie d'un objet dont toutes les propriétés texte de premier niveau sont échappées. */
export function escapeStrings<T extends object>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj ?? {})) out[k] = typeof v === "string" ? escapeHtml(v) : v;
  return out as T;
}
