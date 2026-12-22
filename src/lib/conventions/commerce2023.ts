// Convention collective nationale du commerce (Sénégal) — barème des salaires catégoriels
// applicable à compter du 1er juillet 2023 (Commission mixte paritaire du 22 juin 2023,
// Direction générale du Travail et de la Sécurité sociale). Revalorisation : +10 % (1re à 4e),
// +8 % (5e à 8e C), +5 % (9e A et au-delà). Montants mensuels pour 173,33 heures.
// Source : « Nouveaux barèmes des salaires catégoriels dans le secteur privé à partir du 1er juillet 2023 », p. 3.

export interface CategorieConvention {
  code: string;
  libelle: string;
  statut: "employés" | "agents de maîtrise" | "cadres";
  salaire2020: number;
  taux: number;
  tauxHoraire2023: number;
  salaireMinima: number;
}

export const CONVENTION_COMMERCE_2023 = {
  code: "CCN-COMMERCE",
  nom: "Commerce",
  secteur: "Commerce général",
  dateEffet: "2023-07-01",
  description:
    "Convention collective nationale du commerce. Barème des salaires catégoriels applicable à compter du 1er juillet 2023 " +
    "(Commission mixte paritaire du 22 juin 2023) : +10 % de la 1re à la 4e catégorie, +8 % de la 5e à la 8e C, +5 % à partir de la 9e A. " +
    "Montants mensuels pour 173,33 heures.",
  categories: [
    { code: "1_er A", libelle: "1ère catégorie A", statut: "employés", salaire2020: 64278, taux: 0.10, tauxHoraire2023: 407.926, salaireMinima: 70706 },
    { code: "1_er B", libelle: "1ère catégorie B", statut: "employés", salaire2020: 68064, taux: 0.10, tauxHoraire2023: 431.953, salaireMinima: 74870 },
    { code: "2_ème", libelle: "2ème catégorie", statut: "employés", salaire2020: 68510, taux: 0.10, tauxHoraire2023: 434.783, salaireMinima: 75361 },
    { code: "3_ème", libelle: "3ème catégorie", statut: "employés", salaire2020: 70764, taux: 0.10, tauxHoraire2023: 449.088, salaireMinima: 77840 },
    { code: "4_ème", libelle: "4ème catégorie", statut: "employés", salaire2020: 74793, taux: 0.10, tauxHoraire2023: 474.657, salaireMinima: 82272 },
    { code: "5_ème", libelle: "5ème catégorie", statut: "employés", salaire2020: 82633, taux: 0.08, tauxHoraire2023: 514.877, salaireMinima: 89244 },
    { code: "6_ème", libelle: "6ème catégorie", statut: "employés", salaire2020: 86843, taux: 0.08, tauxHoraire2023: 541.109, salaireMinima: 93790 },
    { code: "7_ème A", libelle: "7ème catégorie A", statut: "agents de maîtrise", salaire2020: 97539, taux: 0.08, tauxHoraire2023: 607.755, salaireMinima: 105342 },
    { code: "7_ème B", libelle: "7ème catégorie B", statut: "agents de maîtrise", salaire2020: 105541, taux: 0.08, tauxHoraire2023: 657.614, salaireMinima: 113984 },
    { code: "8_ème A", libelle: "8ème catégorie A", statut: "agents de maîtrise", salaire2020: 107146, taux: 0.08, tauxHoraire2023: 667.615, salaireMinima: 115718 },
    { code: "8_ème B", libelle: "8ème catégorie B", statut: "agents de maîtrise", salaire2020: 114337, taux: 0.08, tauxHoraire2023: 712.421, salaireMinima: 123484 },
    { code: "8_ème C", libelle: "8ème catégorie C", statut: "cadres", salaire2020: 115051, taux: 0.08, tauxHoraire2023: 716.870, salaireMinima: 124255 },
    { code: "9_ème A", libelle: "9ème catégorie A", statut: "cadres", salaire2020: 119565, taux: 0.05, tauxHoraire2023: 724.302, salaireMinima: 125543 },
    { code: "9_ème B", libelle: "9ème catégorie B", statut: "cadres", salaire2020: 126189, taux: 0.05, tauxHoraire2023: 764.429, salaireMinima: 132498 },
    { code: "10_ème A", libelle: "10ème catégorie A", statut: "cadres", salaire2020: 134309, taux: 0.05, tauxHoraire2023: 813.618, salaireMinima: 141024 },
    { code: "10_ème B", libelle: "10ème catégorie B", statut: "cadres", salaire2020: 149616, taux: 0.05, tauxHoraire2023: 906.345, salaireMinima: 157097 },
    { code: "10_ème C", libelle: "10ème catégorie C", statut: "cadres", salaire2020: 165761, taux: 0.05, tauxHoraire2023: 1004.148, salaireMinima: 174049 },
    { code: "11_ème", libelle: "11ème catégorie", statut: "cadres", salaire2020: 185828, taux: 0.05, tauxHoraire2023: 1125.710, salaireMinima: 195119 },
  ] as CategorieConvention[],
};
