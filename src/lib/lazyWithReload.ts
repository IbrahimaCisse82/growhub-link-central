import { lazy, type ComponentType } from "react";

/**
 * Après une mise en ligne, les anciens fichiers de l'application disparaissent : un utilisateur
 * qui avait la plateforme ouverte obtient « Failed to fetch dynamically imported module » en
 * changeant d'écran. On recharge alors la page une fois (nouvelle version), sans boucler.
 */
const KEY = "gh-chunk-reload-at";

export function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk \d+ failed/i.test(msg);
}

function reloadedRecently(): boolean {
  try {
    const at = Number(sessionStorage.getItem(KEY) || 0);
    return Date.now() - at < 30_000;
  } catch { return true; }
}

export function lazyWithReload<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(() => factory().catch((error) => {
    if (isChunkLoadError(error) && !reloadedRecently()) {
      try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* stockage indisponible */ }
      window.location.reload();
      return new Promise<{ default: T }>(() => { /* la page se recharge */ });
    }
    throw error;
  }));
}
