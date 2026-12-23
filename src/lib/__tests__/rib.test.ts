import { describe, expect, it } from "vitest";
import { controlerRib, formaterRib, ibanValide, masquerRib, normaliserRib } from "@/lib/rib";

// IBAN de test calculés (pas de vrais comptes) : clé = 98 - (BBAN + "SN00" converti) mod 97
function ibanSN(rib: string): string {
  const conv = (rib + "SN00").replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  let r = 0; for (const ch of conv) r = (r * 10 + Number(ch)) % 97;
  return `SN${String(98 - r).padStart(2, "0")}${rib}`;
}

describe("Coordonnées bancaires", () => {
  const rib = "SN01200001000000000012" + "34";
  it("normalise espaces et casse", () => expect(normaliserRib(" sn012 00001 000000000012 34 ")).toBe(rib));
  it("RIB UEMOA bien formé accepté", () => expect(controlerRib("SN012 00001 000000000012 34")).toEqual({ ok: true, type: "rib", valeur: rib }));
  it("IBAN sénégalais : clé modulo 97", () => {
    const iban = ibanSN(rib);
    expect(iban).toHaveLength(28);
    expect(ibanValide(iban)).toBe(true);
    expect(controlerRib(iban)).toMatchObject({ ok: true, type: "iban" });
    const faux = iban.slice(0, -1) + (iban.endsWith("4") ? "5" : "4");
    expect(controlerRib(faux).ok).toBe(false);
  });
  it("IBAN étranger valide (exemple ISO FR)", () => expect(ibanValide("FR14 2004 1010 0505 0001 3M02 606")).toBe(true));
  it("vide autorisé, saisie fantaisiste refusée", () => {
    expect(controlerRib("")).toMatchObject({ ok: true, type: "vide" });
    expect(controlerRib("123").ok).toBe(false);
  });
  it("affichage et masque", () => {
    expect(formaterRib(rib)).toBe("SN012 00001 000000000012 34");
    expect(formaterRib(ibanSN(rib))).toMatch(/^SN\d{2} SN01 /);
    expect(masquerRib(rib)).toBe("•••• 1234");
  });
});

import { controlerSwift, paysSwift } from "@/lib/rib";
describe("Code SWIFT/BIC", () => {
  it("8 ou 11 caractères acceptés, espaces retirés", () => {
    expect(controlerSwift("ABCD SN DA")).toEqual({ ok: true, valeur: "ABCDSNDA" });
    expect(controlerSwift("ABCDSNDAXXX").ok).toBe(true);
    expect(paysSwift("ABCDSNDAXXX")).toBe("SN");
  });
  it("formats invalides refusés", () => {
    expect(controlerSwift("ABC").ok).toBe(false);
    expect(controlerSwift("1234SNDA").ok).toBe(false);
    expect(controlerSwift("ABCDSNDAXX").ok).toBe(false);
  });
  it("vide autorisé", () => expect(controlerSwift("")).toEqual({ ok: true, valeur: "" }));
});
