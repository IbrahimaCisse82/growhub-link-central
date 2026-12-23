import { describe, expect, it } from "vitest";
import { chiffrer, dechiffrer, empreinte, fusionnerCreneaux, planifier, retourAutorise, supprimesDansAgenda, versGoogle, versMicrosoft, type Element } from "../functions/calendar-sync/sync";

const rdv: Element = { uid: "coaching-1", title: "Coaching : finance", starts_at: "2027-01-14T10:00:00Z", ends_at: "2027-01-14T11:30:00Z", all_day: false, location: "GROW HUB Ngor", url: "https://visio.exemple.test/a", description: "Préparer le BP" };
const tache: Element = { uid: "task-2", title: "Tâche : rapport", starts_at: "2027-01-20T00:00:00Z", ends_at: "2027-01-21T00:00:00Z", all_day: true };

describe("Synchronisation des agendas — plan", () => {
  it("crée ce qui manque, modifie ce qui a changé, retire ce qui a disparu", () => {
    const corr = [
      { item_uid: "coaching-1", external_id: "g1", content_hash: "ancienne", deleted_externally: false },
      { item_uid: "event-9", external_id: "g9", content_hash: "x", deleted_externally: false },
    ];
    const plan = planifier([rdv, tache], corr);
    expect(plan.creer.map((e) => e.uid)).toEqual(["task-2"]);
    expect(plan.modifier).toEqual([{ element: rdv, external_id: "g1" }]);
    expect(plan.supprimer.map((c) => c.external_id)).toEqual(["g9"]);
  });
  it("ne touche pas un élément inchangé", () => {
    const plan = planifier([rdv], [{ item_uid: "coaching-1", external_id: "g1", content_hash: empreinte(rdv), deleted_externally: false }]);
    expect(plan.creer.length + plan.modifier.length + plan.supprimer.length).toBe(0);
  });
  it("respecte une suppression faite dans l'agenda : jamais recréé ni modifié", () => {
    const corr = [{ item_uid: "coaching-1", external_id: "g1", content_hash: "x", deleted_externally: true }];
    const plan = planifier([{ ...rdv, title: "Coaching : finance (déplacé)" }], corr);
    expect(plan).toMatchObject({ creer: [], modifier: [], supprimer: [], ignores: 1 });
    expect(planifier([], corr).supprimer).toEqual([]);
  });
  it("détecte les événements supprimés dans l'agenda", () => {
    const corr = [
      { item_uid: "a", external_id: "g1", content_hash: "x", deleted_externally: false },
      { item_uid: "b", external_id: "g2", content_hash: "x", deleted_externally: false },
    ];
    expect(supprimesDansAgenda(corr, new Set(["g1"])).map((c) => c.item_uid)).toEqual(["b"]);
  });
  it("l'empreinte change avec l'heure, pas avec la date de mise à jour", () => {
    expect(empreinte({ ...rdv, updated_at: "2027-01-01T00:00:00Z" })).toBe(empreinte(rdv));
    expect(empreinte({ ...rdv, starts_at: "2027-01-14T11:00:00Z" })).not.toBe(empreinte(rdv));
  });
});

describe("Synchronisation des agendas — formats", () => {
  it("Google : heure UTC, journée entière en dates (fin exclusive), identifiant GROW HUB", () => {
    const g = versGoogle(rdv);
    expect(g.start).toEqual({ dateTime: "2027-01-14T10:00:00.000Z" });
    expect(g.end).toEqual({ dateTime: "2027-01-14T11:30:00.000Z" });
    expect(String(g.description)).toContain("Lien : https://visio.exemple.test/a");
    expect(g.extendedProperties).toEqual({ private: { growhubUid: "coaching-1" } });
    const t = versGoogle(tache);
    expect(t.start).toEqual({ date: "2027-01-20" });
    expect(t.end).toEqual({ date: "2027-01-21" });
    expect(t.transparency).toBe("transparent");
  });
  it("Microsoft : fuseau UTC, journée entière à minuit, lieu", () => {
    const m = versMicrosoft(rdv);
    expect(m.start).toEqual({ dateTime: "2027-01-14T10:00:00", timeZone: "UTC" });
    expect(m.location).toEqual({ displayName: "GROW HUB Ngor" });
    expect(m.showAs).toBe("busy");
    const t = versMicrosoft(tache);
    expect(t).toMatchObject({ isAllDay: true, start: { dateTime: "2027-01-20T00:00:00", timeZone: "UTC" }, end: { dateTime: "2027-01-21T00:00:00", timeZone: "UTC" } });
  });
  it("fin absente : une heure (ou une journée)", () => {
    expect(versGoogle({ ...rdv, ends_at: null }).end).toEqual({ dateTime: "2027-01-14T11:00:00.000Z" });
    expect(versGoogle({ ...tache, ends_at: null }).end).toEqual({ date: "2027-01-21" });
  });
});

describe("Synchronisation des agendas — créneaux, retour, chiffrement", () => {
  it("fusionne les créneaux qui se chevauchent ou se touchent", () => {
    expect(fusionnerCreneaux([
      { starts_at: "2027-01-14T13:00:00Z", ends_at: "2027-01-14T14:00:00Z" },
      { starts_at: "2027-01-14T09:00:00Z", ends_at: "2027-01-14T10:00:00Z" },
      { starts_at: "2027-01-14T09:30:00Z", ends_at: "2027-01-14T11:00:00Z" },
      { starts_at: "2027-01-14T11:00:00Z", ends_at: "2027-01-14T11:15:00Z" },
      { starts_at: "2027-01-14T15:00:00Z", ends_at: "2027-01-14T15:00:00Z" },
    ])).toEqual([
      { starts_at: "2027-01-14T09:00:00.000Z", ends_at: "2027-01-14T11:15:00.000Z" },
      { starts_at: "2027-01-14T13:00:00.000Z", ends_at: "2027-01-14T14:00:00.000Z" },
    ]);
  });
  it("retour seulement vers les écrans de la plateforme", () => {
    const ok = (o: string) => o === "https://test.growhub-managementsystem.online";
    expect(retourAutorise("https://test.growhub-managementsystem.online/app/profil", ok)).toBe(true);
    expect(retourAutorise("https://pirate.example/app/profil", ok)).toBe(false);
    expect(retourAutorise("https://test.growhub-managementsystem.online/postuler/x", ok)).toBe(false);
    expect(retourAutorise("javascript:alert(1)", ok)).toBe(false);
  });
  it("chiffre et déchiffre les jetons ; une autre clé échoue", async () => {
    const cle = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
    const autre = btoa(String.fromCharCode(...new Uint8Array(32).fill(8)));
    const c = await chiffrer("1//jeton-secret", cle);
    expect(c.startsWith("v1.")).toBe(true);
    expect(c).not.toContain("jeton");
    expect(await dechiffrer(c, cle)).toBe("1//jeton-secret");
    await expect(dechiffrer(c, autre)).rejects.toThrow();
    await expect(chiffrer("x", btoa("court"))).rejects.toThrow("32 octets");
  });
});
