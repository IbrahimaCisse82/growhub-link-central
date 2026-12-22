/**
 * Cibles régionales des indicateurs : une colonne par zone d'intervention du projet
 * (plus de régions PAERID codées en dur). Les clés sont normalisées (minuscules, sans accents),
 * ce qui reste compatible avec les anciennes clés « kedougou », « kolda », « ziguinchor ».
 */
export type RegionalTargets = Record<string, number>;

export function regionKey(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, "_");
}

/** Zones à afficher : celles du projet ; à défaut, celles déjà renseignées dans les indicateurs. */
export function regionColumns(locations: unknown, targets: Array<RegionalTargets | undefined | null> = []): { key: string; label: string }[] {
  const locs = Array.isArray(locations) ? (locations as unknown[]).map(String).map((s) => s.trim()).filter(Boolean) : [];
  if (locs.length > 0) {
    const seen = new Set<string>();
    return locs.map((l) => ({ key: regionKey(l), label: l })).filter((c) => (seen.has(c.key) ? false : (seen.add(c.key), true)));
  }
  const keys = new Set<string>();
  targets.forEach((t) => Object.keys(t ?? {}).forEach((k) => keys.add(k)));
  return [...keys].map((k) => ({ key: k, label: k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, " ") }));
}

export function readTargets(raw: unknown): RegionalTargets {
  const out: RegionalTargets = {};
  if (raw && typeof raw === "object") {
    Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => {
      const n = Number(v);
      if (Number.isFinite(n)) out[regionKey(k)] = n;
    });
  }
  return out;
}
