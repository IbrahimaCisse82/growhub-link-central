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
  it("garde le message métier d'une règle en base (code 42501)", () => {
    expect(friendlyError({ code: "42501", message: "Le mentor ne peut pas noter sa propre séance" })).toBe("Le mentor ne peut pas noter sa propre séance");
    expect(friendlyError({ code: "42501", message: "new row violates row-level security policy" })).toMatch(/Action non autorisée/);
  });
});
