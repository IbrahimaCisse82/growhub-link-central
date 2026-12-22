// Avances et prêts — types et retenue du mois, repris de G-SenPaie (src/hooks/useAvances.ts), sans accès base.
export interface Echeance {
  id: string;
  avanceId: string;
  mois: number;
  annee: number;
  montant: number;
  statut: "en_attente" | "paye";
}

export interface Avance {
  id: string;
  employeeId: string;
  type: "avance" | "pret";
  montant: number;
  dateOctroi: string;
  nbMensualites: number;
  statut: "en_cours" | "solde" | "annule";
  motif: string;
  echeances: Echeance[];
}


export function retenueDuMois(avances: Avance[], employeeId: string, mois: number, annee: number): number {
  return avances
    .filter((a) => a.employeeId === employeeId && a.statut !== "annule")
    .flatMap((a) => a.echeances.map((e) => ({ e, a })))
    .filter(({ e, a }) => e.mois === mois && e.annee === annee && (e.statut === "paye" || (e.statut === "en_attente" && a.statut === "en_cours")))
    .reduce((s, { e }) => s + e.montant, 0);
}
