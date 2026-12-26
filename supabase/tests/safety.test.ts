import { describe, expect, it } from "vitest";
import { isSafeOutboundUrl, resolveRecipient } from "../functions/_shared/safety";

describe("Destinataire d'une facture ou d'un devis", () => {
  const client = { email: "compta@client.test", contact_email: "awa@client.test" };
  it("n'accepte que les adresses de la fiche", () => {
    expect(resolveRecipient(undefined, client)).toBe("compta@client.test");
    expect(resolveRecipient("AWA@client.test", client)).toBe("awa@client.test");
    expect(resolveRecipient("autre@ailleurs.test", client)).toBeNull();
    expect(resolveRecipient("autre@ailleurs.test", null)).toBeNull();
  });
});

describe("Destination des webhooks", () => {
  it("exige une adresse https publique", () => {
    expect(isSafeOutboundUrl("https://hooks.zapier.com/x")).toBe(true);
    for (const u of ["http://exemple.com", "https://localhost/x", "https://127.0.0.1/x", "https://2130706433/x", "https://10.0.0.5", "https://169.254.169.254/meta", "https://192.168.1.1", "https://[::1]/", "https://base.internal/x", "pas une adresse"]) {
      expect(isSafeOutboundUrl(u), u).toBe(false);
    }
  });
});
