/**
 * Interrupteurs de modules (feature flags).
 *
 * Tous les modules sont activés par défaut (décision du 17/12/2026 : plateforme complète).
 * Un module désactivé disparaît du menu et de la recherche, et ses routes redirigent vers le
 * tableau de bord. Aucun code ni aucune donnée n'est supprimé.
 *
 * - VITE_DISABLED_MODULES=lms,surveys : désactive les modules listés ;
 * - VITE_ENABLED_MODULES=lms,surveys : n'active QUE les modules listés (liste restrictive) ;
 *   `all` ou une valeur vide = tous.
 */

export type ModuleKey =
  | "lms"
  | "marketplace"
  | "matching"
  | "alumni"
  | "capTable"
  | "surveys"
  | "dataCollection"
  | "afridatahub"
  | "webhooks"
  | "apiKeys";

/** Chemins applicatifs couverts par chaque module optionnel. */
export const MODULE_PATHS: Record<ModuleKey, string[]> = {
  lms: ["/app/lms"],
  marketplace: ["/app/marketplace"],
  matching: ["/app/matching"],
  alumni: ["/app/alumni"],
  capTable: ["/app/finance/cap-table"],
  surveys: ["/app/enquetes"],
  dataCollection: ["/app/collecte-donnees", "/app/terrain"],
  afridatahub: ["/app/afridatahub"],
  webhooks: ["/app/webhooks"],
  apiKeys: ["/app/admin/api-keys"],
};

const ALL_KEYS = (): ModuleKey[] => Object.keys(MODULE_PATHS) as ModuleKey[];

function parseList(raw: string | undefined): ModuleKey[] {
  const keys = ALL_KEYS() as string[];
  return (raw ?? "").split(",").map((item) => item.trim()).filter((item): item is ModuleKey => keys.includes(item));
}

export function parseEnabledModules(rawEnabled: string | undefined, rawDisabled?: string): Set<ModuleKey> | "all" {
  const value = (rawEnabled ?? "").trim();
  const disabled = new Set(parseList(rawDisabled));
  const base = value === "" || value.toLowerCase() === "all" ? ALL_KEYS() : parseList(value);
  const result = base.filter((k) => !disabled.has(k));
  return result.length === ALL_KEYS().length ? "all" : new Set(result);
}

const enabled = parseEnabledModules(import.meta.env.VITE_ENABLED_MODULES, import.meta.env.VITE_DISABLED_MODULES);

export function isModuleEnabled(key: ModuleKey, set: Set<ModuleKey> | "all" = enabled): boolean {
  return set === "all" || set.has(key);
}

/** Vrai si le chemin n'appartient à aucun module désactivé. */
export function isPathEnabled(path: string, set: Set<ModuleKey> | "all" = enabled): boolean {
  if (set === "all") return true;
  return (Object.entries(MODULE_PATHS) as [ModuleKey, string[]][]).every(
    ([key, paths]) => set.has(key) || !paths.some((p) => path === p || path.startsWith(`${p}/`)),
  );
}
