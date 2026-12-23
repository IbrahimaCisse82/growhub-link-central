// Coordonnées bancaires des salariés (virement des salaires).
// RIB UEMOA : 24 caractères = code banque (2 lettres pays + 3 chiffres, ex. SN012) + guichet (5 chiffres)
//             + numéro de compte (12 caractères) + clé RIB (2 chiffres).
// IBAN : 2 lettres pays + 2 chiffres de contrôle + BBAN (au Sénégal, le RIB de 24 caractères : 28 au total),
//        contrôlé par la règle modulo 97 (ISO 13616).

/** Supprime espaces, tirets et points ; majuscules. */
export const normaliserRib = (v: string | null | undefined): string => (v ?? "").replace(/[\s.-]/g, "").toUpperCase();

/** Contrôle modulo 97 d'un IBAN (lettres converties : A=10 … Z=35). */
export function ibanValide(v: string): boolean {
  const s = normaliserRib(v);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  let reste = 0;
  for (const ch of r) reste = (reste * 10 + Number(ch)) % 97;
  return reste === 1;
}

/** Structure d'un RIB UEMOA de 24 caractères. */
export const ribUemoaValide = (v: string): boolean => /^[A-Z]{2}\d{3}\d{5}[A-Z0-9]{12}\d{2}$/.test(normaliserRib(v));

export interface ControleRib { ok: boolean; type?: "vide" | "iban" | "rib"; valeur: string; message?: string }

/** Vide (autorisé), IBAN valide ou RIB UEMOA bien formé ; sinon message d'erreur. */
export function controlerRib(v: string | null | undefined): ControleRib {
  const s = normaliserRib(v);
  if (!s) return { ok: true, type: "vide", valeur: "" };
  if (/^[A-Z]{2}\d{2}/.test(s) && s.length >= 15 && s.length <= 34 && s.length !== 24) {
    return ibanValide(s) ? { ok: true, type: "iban", valeur: s } : { ok: false, valeur: s, message: "IBAN invalide : la clé de contrôle ne correspond pas (vérifiez chaque caractère)." };
  }
  if (ribUemoaValide(s)) return { ok: true, type: "rib", valeur: s };
  return { ok: false, valeur: s, message: "RIB/IBAN non reconnu : un RIB UEMOA compte 24 caractères (ex. SNxxx xxxxx xxxxxxxxxxxx xx), un IBAN sénégalais 28 (SN + 2 chiffres + RIB)." };
}

/** Affichage par blocs de 4 caractères. */
export const formaterRib = (v: string | null | undefined): string => {
  const s = normaliserRib(v);
  // RIB UEMOA : code banque, guichet, compte, clé (5-5-12-2) ; IBAN : blocs de 4
  return ribUemoaValide(s) ? `${s.slice(0, 5)} ${s.slice(5, 10)} ${s.slice(10, 22)} ${s.slice(22)}` : s.replace(/(.{4})(?=.)/g, "$1 ");
};

/** Masque pour les listes : seuls les 4 derniers caractères restent visibles. */
export const masquerRib = (v: string | null | undefined): string => {
  const s = normaliserRib(v);
  return s.length > 4 ? `•••• ${s.slice(-4)}` : s;
};

/** Banques courantes au Sénégal (suggestions ; la saisie reste libre). */
export const BANQUES_SENEGAL = [
  "Banque Atlantique Sénégal", "Bank of Africa Sénégal", "BNDE", "CBAO Groupe Attijariwafa bank", "Coris Bank International Sénégal",
  "Crédit du Sénégal", "Ecobank Sénégal", "La Banque Agricole (LBA)", "Banque de l'Habitat du Sénégal (BHS)", "Banque Islamique du Sénégal",
  "NSIA Banque Sénégal", "Orabank Sénégal", "Société Générale Sénégal", "UBA Sénégal", "Wave", "Orange Money",
];

/** Code SWIFT/BIC (ISO 9362) : banque (4 lettres) + pays (2 lettres) + localité (2) + agence facultative (3). */
export const normaliserSwift = (v: string | null | undefined): string => (v ?? "").replace(/\s/g, "").toUpperCase();
export function controlerSwift(v: string | null | undefined): { ok: boolean; valeur: string; message?: string } {
  const s = normaliserSwift(v);
  if (!s) return { ok: true, valeur: "" };
  if (!/^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(s)) {
    return { ok: false, valeur: s, message: "Code SWIFT/BIC invalide : 8 ou 11 caractères (4 lettres banque, 2 lettres pays, 2 caractères ville, agence facultative)." };
  }
  return { ok: true, valeur: s };
}
/** Pays du code SWIFT (5e et 6e caractères), pour vérifier la cohérence avec le pays de la banque. */
export const paysSwift = (v: string | null | undefined): string => normaliserSwift(v).slice(4, 6);

/** Pays proposés pour la banque (code ISO pour le contrôle avec le SWIFT). */
export const PAYS_BANQUE: { code: string; nom: string }[] = [
  { code: "SN", nom: "Sénégal" }, { code: "CI", nom: "Côte d'Ivoire" }, { code: "BF", nom: "Burkina Faso" }, { code: "ML", nom: "Mali" },
  { code: "BJ", nom: "Bénin" }, { code: "TG", nom: "Togo" }, { code: "NE", nom: "Niger" }, { code: "GW", nom: "Guinée-Bissau" },
  { code: "GN", nom: "Guinée" }, { code: "MR", nom: "Mauritanie" }, { code: "GM", nom: "Gambie" }, { code: "MA", nom: "Maroc" },
  { code: "FR", nom: "France" }, { code: "BE", nom: "Belgique" }, { code: "US", nom: "États-Unis" },
];
