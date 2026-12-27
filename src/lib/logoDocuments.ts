import logoGrowhub from "@/assets/logo-growhub.png";

/** Logo des documents (factures, devis, bulletins, attestations…) : celui de l'entreprise (Paramètres › Entreprise), sinon le logo GROW HUB. */
export function logoDocument(url?: string | null): string {
  return url || logoGrowhub;
}
