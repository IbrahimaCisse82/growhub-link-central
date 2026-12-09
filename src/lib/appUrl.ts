/**
 * Adresses de l'application, valables aussi quand elle est publiée dans un sous-dossier
 * (site de test GitHub Pages : /growhub-link-central/). En production, BASE_URL vaut "/".
 */
const base = import.meta.env.BASE_URL || "/";

/** basename du routeur : undefined à la racine, "/sous-dossier" sinon. */
export function appBasename(): string | undefined {
  const trimmed = base.replace(/\/$/, "");
  return trimmed === "" ? undefined : trimmed;
}

/** Fichier statique de public/ (ex. "images/login-bg.jpg"). */
export function assetUrl(path: string): string {
  return `${base}${path.replace(/^\//, "")}`;
}

/** Adresse absolue d'une page de l'application (liens d'e-mail, invitations). */
export function appUrl(path: string): string {
  return `${window.location.origin}${assetUrl(path)}`;
}
