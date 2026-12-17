import { describe, expect, it } from "vitest";
import { isModuleEnabled, isPathEnabled, parseEnabledModules } from "@/lib/featureFlags";

describe("featureFlags", () => {
  it("active tous les modules par défaut", () => {
    for (const raw of [undefined, "", "all", "ALL"]) {
      const set = parseEnabledModules(raw);
      expect(set).toBe("all");
      expect(isPathEnabled("/app/lms", set)).toBe(true);
      expect(isPathEnabled("/app/terrain", set)).toBe(true);
      expect(isModuleEnabled("apiKeys", set)).toBe(true);
    }
  });

  it("désactive les modules listés dans VITE_DISABLED_MODULES", () => {
    const set = parseEnabledModules(undefined, "lms, afridatahub, inconnu");
    expect(isPathEnabled("/app/lms", set)).toBe(false);
    expect(isPathEnabled("/app/lms/cours/1", set)).toBe(false);
    expect(isPathEnabled("/app/afridatahub", set)).toBe(false);
    expect(isPathEnabled("/app/marketplace", set)).toBe(true);
  });

  it("n'active que les modules listés quand une liste restrictive est donnée", () => {
    const set = parseEnabledModules(" lms , surveys, inconnu ");
    expect(isPathEnabled("/app/lms", set)).toBe(true);
    expect(isPathEnabled("/app/enquetes", set)).toBe(true);
    expect(isPathEnabled("/app/marketplace", set)).toBe(false);
  });

  it("laisse toujours passer les modules du socle et ne confond pas les préfixes", () => {
    const set = parseEnabledModules("", "lms");
    for (const path of ["/app/dashboard", "/app/grants/123", "/app/comptabilite/balance", "/app/lmsx"]) {
      expect(isPathEnabled(path, set)).toBe(true);
    }
  });
});
