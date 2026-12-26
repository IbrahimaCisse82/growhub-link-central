/**
 * Empêche un tableur d'exécuter une cellule CSV comme une formule (=, +, -, @, tabulation).
 * Les nombres et numéros de téléphone restent tels quels.
 */
export function sansFormule(value: unknown): string {
  const s = String(value ?? "");
  if (!/^\s*[=+\-@\t\r]/.test(s)) return s;
  if (/^\s*[+-]?[\d\s().,]+$/.test(s)) return s;
  return `'${s}`;
}
