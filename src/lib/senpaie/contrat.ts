// Repris de G-SenPaie (src/hooks/useRH.ts) : type du contrat utilisé par les modèles de documents.
export interface Contrat {
  id: string;
  matricule: string;
  type: "CDI" | "CDD" | "Stage";
  dateDebut: string;
  dateFin: string | null;
  periodeEssaiMois: number;
  lieuTravail: string;
  remuneration: number;
  clausesParticulieres: string;
  /** Données du document (facultatives pour la paie) */
  motif?: string;
  diplome?: string;
  mission?: string;
  teletravail?: boolean;
  horaires?: string;
  lieuSignature?: string;
  dateSignature?: string | null;
  /** Date de la dernière édition du contrat (document remis pour signature) */
  genereLe?: string | null;
}
