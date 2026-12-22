// Repris de G-SenPaie (IbrahimaCisse82/g-senpaie-app, commit 9dd99e2), sans modification.
import type { Employee, PayrollParams } from "./payroll";
import { calculerPaie } from "./payroll";

export type ResultatInverse =
  | { ok: true; sursalaire: number; net: number; brut: number; ecart: number; plancher: boolean }
  | { ok: false; erreur: string };

/**
 * Calcul inverse : sursalaire qui donne le net voulu, toutes autres données du salarié inchangées
 * (salaire de base, ancienneté, famille, primes…). Recherche par dichotomie sur le calcul de paie réel,
 * donc toujours cohérente avec le bulletin. Si même un sursalaire nul dépasse le net voulu, renvoie 0 (plancher).
 */
export function trouverSursalaire(emp: Employee, params: PayrollParams, netVoulu: number, refDate?: Date): ResultatInverse {
  if (!Number.isFinite(netVoulu) || netVoulu <= 0) return { ok: false, erreur: "Saisissez un net voulu supérieur à 0." };
  const calc = (s: number) => calculerPaie({ ...emp, sursalaire: s }, params, refDate);
  const r0 = calc(0);
  if (r0.net >= netVoulu) return { ok: true, sursalaire: 0, net: Math.round(r0.net), brut: Math.round(r0.brut), ecart: Math.round(r0.net - netVoulu), plancher: true };
  const MAX = 1_000_000_000;
  if (calc(MAX).net < netVoulu) return { ok: false, erreur: "Ce net n'est pas atteignable avec ces paramètres." };
  let lo = 0, hi = MAX;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (calc(mid).net >= netVoulu) hi = mid; else lo = mid;
  }
  // Le net progresse d'environ 0,6 F par franc de sursalaire : on retient le franc le plus proche du net voulu.
  let meilleur = hi, meilleurEcart = Math.abs(calc(hi).net - netVoulu);
  for (let s = Math.max(0, hi - 5); s <= hi + 5; s++) {
    const e = Math.abs(calc(s).net - netVoulu);
    if (e < meilleurEcart - 1e-9) { meilleur = s; meilleurEcart = e; }
  }
  const r = calc(meilleur);
  return { ok: true, sursalaire: meilleur, net: Math.round(r.net), brut: Math.round(r.brut), ecart: Math.round(r.net - netVoulu), plancher: false };
}
