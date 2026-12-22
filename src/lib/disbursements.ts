/** Montant engagé par une tranche selon son statut (miroir de disbursement_committed_amount en base). */
export function committedAmount(d: { status: string; amount_requested?: number | null; amount_approved?: number | null; amount_received?: number | null }): number {
  const req = Number(d.amount_requested ?? 0);
  const app = Number(d.amount_approved ?? 0);
  const rec = Number(d.amount_received ?? 0);
  if (d.status === "rejected") return 0;
  if (d.status === "received") return rec || app || req;
  if (d.status === "approved") return app || req;
  return req;
}
