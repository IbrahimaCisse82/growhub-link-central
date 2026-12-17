import { describe, expect, it, vi } from "vitest";
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({}) }));
vi.mock("@/hooks/useSidebarCounts", () => ({ useSidebarCounts: () => ({}) }));
import { isPathAllowedForPersona } from "./navConfig";

describe("isPathAllowedForPersona", () => {
  it("bloque les modules hors profil, même par adresse directe", () => {
    expect(isPathAllowedForPersona("/app/rh", "entrepreneur", false)).toBe(false);
    expect(isPathAllowedForPersona("/app/grants", "entrepreneur", false)).toBe(false);
    expect(isPathAllowedForPersona("/app/comptabilite/ecritures", "funder", false)).toBe(false);
    expect(isPathAllowedForPersona("/app/grants", "consultant", false)).toBe(false);
  });
  it("autorise les modules du profil et leurs pages de détail", () => {
    expect(isPathAllowedForPersona("/app/grants/abc", "funder", false)).toBe(true);
    expect(isPathAllowedForPersona("/app/comptabilite/ecritures", "staff", false)).toBe(true);
    expect(isPathAllowedForPersona("/app/profil", "funder", false)).toBe(true);
  });
  it("laisse tout ouvert aux administrateurs", () => {
    expect(isPathAllowedForPersona("/app/rh", "super_admin", true)).toBe(true);
  });
  it("ne confond pas deux modules au préfixe proche", () => {
    expect(isPathAllowedForPersona("/app/rapports-x", "staff", false)).toBe(false);
  });
});
