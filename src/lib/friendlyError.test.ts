import { describe, it, expect } from "vitest";
import { friendlyError } from "./friendlyError";

describe("friendlyError", () => {
  it("traduit un refus de droits", () => {
    expect(friendlyError({ message: 'new row violates row-level security policy for table "coaching_sessions"' }))
      .toMatch(/^Action non autorisée/);
  });
  it("traduit un doublon", () => {
    expect(friendlyError({ message: "duplicate key value violates unique constraint" })).toBe("Cet élément existe déjà.");
  });
  it("laisse passer un message déjà lisible", () => {
    expect(friendlyError({ message: "Montant invalide" })).toBe("Montant invalide");
  });
});
