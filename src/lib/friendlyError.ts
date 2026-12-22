/** Traduit les erreurs techniques de la base en message compréhensible pour l'utilisateur. */
export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e ?? "");
  const code = (e as { code?: string })?.code;
  // Message métier explicite levé par une règle en base (ex. « Le mentor ne peut pas noter… ») : on le garde.
  if (code === "42501" && msg && !/row-level security|permission denied|violates row-level/i.test(msg)) return msg;
  if (code === "42501" || /row-level security|permission denied|violates row-level/i.test(msg)) {
    return "Action non autorisée pour votre profil : cette opération est réservée à un autre rôle ou à une autre structure.";
  }
  if (code === "23505" || /duplicate key/i.test(msg)) return "Cet élément existe déjà.";
  if (code === "23503" || /foreign key/i.test(msg)) return "Élément lié introuvable ou encore utilisé ailleurs.";
  if (code === "23502" || /null value in column/i.test(msg)) return "Un champ obligatoire est manquant.";
  if (/Failed to fetch|NetworkError/i.test(msg)) return "Connexion impossible au serveur. Vérifiez votre réseau.";
  return msg;
}
