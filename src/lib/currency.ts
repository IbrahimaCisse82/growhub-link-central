/**
 * Devises : formatage et conversion depuis le franc CFA.
 *
 * Règle : un montant s'affiche toujours dans la devise de l'objet qui le porte
 * (projet, subvention). Seule conversion fixe connue : la parité légale du franc CFA
 * avec l'euro (1 EUR = 655,957 XOF). Pour toute autre devise, le taux est saisi par
 * l'utilisateur : il varie et ne doit jamais être supposé.
 */

export const XOF_PER_EUR = 655.957;

export const SUPPORTED_CURRENCIES = ["XOF", "EUR", "USD", "GBP"] as const;

/** Taux « 1 unité de la devise = X FCFA » quand il est fixe, sinon null (à saisir). */
export function fixedXofRate(currency: string | null | undefined): number | null {
  const c = (currency || "").toUpperCase();
  if (c === "XOF") return 1;
  if (c === "EUR") return XOF_PER_EUR;
  return null;
}

/** Convertit un montant exprimé en FCFA dans une devise dont 1 unité vaut `xofPerUnit` FCFA. */
export function convertFromXof(amountXof: number, xofPerUnit: number): number {
  if (!xofPerUnit || xofPerUnit <= 0) throw new Error("Taux de change invalide");
  if (xofPerUnit === 1) return amountXof;
  return Math.round(amountXof / xofPerUnit);
}

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

/** « 4 577 460 USD », « 2 420 340 000 XOF ». Devise absente : montant seul. */
export function formatMoney(amount: number | null | undefined, currency: string | null | undefined): string {
  const n = nf.format(Number(amount) || 0);
  const c = (currency || "").toUpperCase();
  return c ? `${n} ${c}` : n;
}

/** Totaux par devise (jamais d'addition entre devises) : « 4 577 460 USD · 1 200 000 XOF ». */
export function sumByCurrency<T>(items: T[], amount: (i: T) => number, currency: (i: T) => string | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of items) {
    const c = (currency(i) || "XOF").toUpperCase();
    out[c] = (out[c] ?? 0) + (Number(amount(i)) || 0);
  }
  return out;
}

export function formatMoneyByCurrency(totals: Record<string, number>): string {
  const entries = Object.entries(totals).filter(([, v]) => v !== 0);
  if (entries.length === 0) return "0";
  return entries.sort(([a], [b]) => a.localeCompare(b)).map(([c, v]) => formatMoney(v, c)).join(" · ");
}

/**
 * Montant d'une convention converti en francs CFA : taux saisi sur la convention, sinon
 * parité fixe (XOF, EUR). null si la devise n'a ni taux saisi ni parité fixe.
 */
export function toXof(amount: number, currency: string | null | undefined, rate?: number | null): number | null {
  const r = rate && rate > 0 ? rate : fixedXofRate(currency || "XOF");
  return r ? Math.round((Number(amount) || 0) * r) : null;
}
