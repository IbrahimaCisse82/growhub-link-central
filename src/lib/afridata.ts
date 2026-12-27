// Types et listes publiques d'AfriDataHub. Les données elles-mêmes viennent de la fonction serveur « afridata ».
import type { Sector } from "../../supabase/functions/afridata/data";

export type { Accord, AfriData, AppelOffre, Financeur, PartiesPrenantes, Programme, Projet, Sector } from "../../supabase/functions/afridata/data";

export const ALL_SECTORS: Sector[] = ["Infrastructure", "Énergie", "Agriculture", "Numérique", "Santé", "Éducation", "Transport", "Mines", "Industrie", "Commerce", "Eau & Assainissement", "Tourisme", "Défense", "Finance"];
