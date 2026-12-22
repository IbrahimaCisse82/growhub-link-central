import { describe, it, expect } from "vitest";
import { cheminDepot, estFichier, lireFichier, adressePublique, questionsManquantes, MESSAGES_FUNNEL, conditionMet, visibleFields, validateAnswers, cleanAnswers, coreValues, schemaProblems, schemaParDefaut, slugify, depuisAncienFormat, reponsesLisibles, rendreMessage, taux, type FunnelSchema } from "@/lib/funnel";

const schema: FunnelSchema = { sections: [
  { id: "s1", title: "Porteur", fields: [
    { id: "nom", type: "short_text", label: "Nom", required: true, maps_to: "full_name" },
    { id: "mail", type: "email", label: "E-mail", required: true, maps_to: "email" },
    { id: "ent", type: "short_text", label: "Entreprise", required: true, maps_to: "startup_name" },
    { id: "stade", type: "single_choice", label: "Stade", required: true, maps_to: "stage", options: ["Idée", "Croissance"] },
    { id: "ca", type: "number", label: "Chiffre d'affaires", required: true, condition: { field: "stade", op: "equals", value: "Croissance" } },
  ] },
  { id: "s2", title: "Financement", condition: { field: "stade", op: "equals", value: "Croissance" }, fields: [
    { id: "levee", type: "multiple_choice", label: "Besoins", required: true, options: ["Dette", "Equity", "Subvention"] },
    { id: "pitchdeck", type: "file_link", label: "Pitch deck", required: false, condition: { field: "levee", op: "contains", value: "equity" } },
  ] },
] };

describe("Logique conditionnelle", () => {
  it("affiche les questions selon les réponses précédentes", () => {
    expect(visibleFields(schema, { stade: "Idée" }).map(f => f.id)).toEqual(["nom", "mail", "ent", "stade"]);
    expect(visibleFields(schema, { stade: "Croissance" }).map(f => f.id)).toEqual(["nom", "mail", "ent", "stade", "ca", "levee"]);
    expect(visibleFields(schema, { stade: "Croissance", levee: ["Equity"] }).map(f => f.id)).toContain("pitchdeck");
  });
  it("une réponse masquée ne déclenche pas une condition en chaîne", () => {
    expect(visibleFields(schema, { stade: "Idée", levee: ["Equity"] }).map(f => f.id)).not.toContain("pitchdeck");
  });
  it("opérateurs", () => {
    expect(conditionMet({ field: "a", op: "not_empty" }, { a: "x" })).toBe(true);
    expect(conditionMet({ field: "a", op: "empty" }, { a: "" })).toBe(true);
    expect(conditionMet({ field: "a", op: "not_equals", value: "Oui" }, { a: "Non" })).toBe(true);
    expect(conditionMet({ field: "a", op: "equals", value: "true" }, { a: true })).toBe(true);
    expect(conditionMet(null, {})).toBe(true);
  });
});

describe("Validation et réponses", () => {
  it("n'exige que les questions visibles et contrôle les formats", () => {
    const e = validateAnswers(schema, { nom: "Awa", mail: "pas-un-mail", ent: "Sol", stade: "Idée" });
    expect(Object.keys(e)).toEqual(["mail"]);
    const e2 = validateAnswers(schema, { nom: "Awa", mail: "awa@ex.sn", ent: "Sol", stade: "Croissance", ca: "abc", levee: [] });
    expect(e2).toMatchObject({ ca: "Nombre attendu.", levee: "Réponse obligatoire." });
    expect(validateAnswers(schema, { nom: "A", mail: "a@b.sn", ent: "S", stade: "Autre" }).stade).toBe("Choix invalide.");
  });
  it("supprime les réponses des questions masquées et alimente la fiche", () => {
    const a = { nom: "Awa", mail: "awa@ex.sn", ent: "Sol", stade: "Idée", ca: "5000000" };
    expect(cleanAnswers(schema, a)).not.toHaveProperty("ca");
    expect(coreValues(schema, a)).toEqual({ full_name: "Awa", email: "awa@ex.sn", startup_name: "Sol", stage: "Idée" });
  });
  it("le stade est converti au code de la plateforme", () => {
    const d = schemaParDefaut();
    const stade = d.sections[1].fields.find(f => f.maps_to === "stage")!;
    expect(coreValues(d, { [stade.id]: "Croissance" }).stage).toBe("croissance");
    expect(stade.options).toContain("Idéation");
  });
  it("réponses lisibles pour les évaluateurs", () => {
    const l = reponsesLisibles(schema, { nom: "Awa", levee: ["Dette", "Subvention"] });
    expect(l).toEqual([{ section: "Porteur", label: "Nom", value: "Awa" }, { section: "Financement", label: "Besoins", value: "Dette, Subvention" }]);
  });
});

describe("Conception du formulaire", () => {
  it("le formulaire par défaut est publiable", () => {
    expect(schemaProblems(schemaParDefaut())).toEqual([]);
  });
  it("bloque la publication sans nom, e-mail ou entreprise obligatoires", () => {
    const p = schemaProblems({ sections: [{ id: "s", title: "S", fields: [{ id: "x", type: "short_text", label: "Nom", required: false, maps_to: "full_name" }] }] });
    expect(p.join(" ")).toMatch(/E-mail du porteur/);
    expect(p.join(" ")).toMatch(/doit être obligatoire/);
  });
  it("refuse une condition sur une question placée après", () => {
    const s = schemaParDefaut();
    s.sections[0].fields[0].condition = { field: s.sections[2].fields[0].id, op: "not_empty" };
    expect(schemaProblems(s).join(" ")).toMatch(/question précédente/);
  });
  it("reprend l'ancien format plat du Funnel Builder", () => {
    const s = depuisAncienFormat([{ id: "a", type: "one_liner", label: "Nom", required: true }, { id: "b", type: "file_upload", label: "CV", required: false }]);
    expect(s.sections[0].fields.map(f => f.type)).toEqual(["short_text", "file_link"]);
  });
  it("slug, messages et taux", () => {
    expect(slugify("Appel Énergie Solaire 2027 !")).toBe("appel-energie-solaire-2027");
    expect(rendreMessage("Bonjour {{nom}}, {{startup}} passe à « {{tour}} » ({{appel}})", { nom: "Awa", startup: "Sol", tour: "Comité", appel: "PAERID" })).toBe("Bonjour Awa, Sol passe à « Comité » (PAERID)");
    expect(taux(200, 50)).toBe(25);
    expect(taux(0, 5)).toBe(0);
    expect(taux(1, 2)).toBe(100); // soumissions sans visite suivie : jamais 200 %
  });
});

describe("Tours : questions ouvertes, liens et messages", () => {
  it("questions obligatoires sans réponse", () => {
    const q = [{ id: "a", label: "Points forts", required: true }, { id: "b", label: "Risques", required: false }];
    expect(questionsManquantes(q, { a: "  " }).map(x => x.id)).toEqual(["a"]);
    expect(questionsManquantes(q, { a: "Équipe solide" })).toEqual([]);
    expect(questionsManquantes(null, {})).toEqual([]);
  });
  it("adresse publique sans barre finale (site à la racine ou sous un chemin)", () => {
    expect(adressePublique("https://test.growhub-managementsystem.online", "/")).toBe("https://test.growhub-managementsystem.online");
    expect(adressePublique("https://ibrahimacisse82.github.io", "/growhub-link-central/")).toBe("https://ibrahimacisse82.github.io/growhub-link-central");
  });
  it("les messages par défaut donnent le lien de l'espace candidat et la date d'entretien", () => {
    const m = Object.fromEntries(MESSAGES_FUNNEL.map(x => [x.kind, x.defaut.body]));
    expect(m.submitted).toContain("{{lien}}");
    expect(m.next_round).toContain("{{lien}}");
    expect(m.interview).toContain("{{entretien}}");
    expect(rendreMessage("Le {{entretien}} : {{lien}}", { entretien: "15/01/2027 à 10h00", lien: "https://x/candidature/t" })).toBe("Le 15/01/2027 à 10h00 : https://x/candidature/t");
  });
});

describe("Fichiers déposés", () => {
  it("chemin de dépôt en 3 segments, nom nettoyé", () => {
    const c = cheminDepot("funnel/0c6b1c2e-0000-4000-8000-000000000001", "Plan d'affaires été 2027 (v2).PDF", 1700000000000, "ab12cd");
    expect(c).toBe("funnel/0c6b1c2e-0000-4000-8000-000000000001/1700000000000-ab12cd-Plan-d-affaires-ete-2027-v2.pdf");
    expect(c.split("/")).toHaveLength(3);
    expect(cheminDepot("p/x", "../../etc/passwd", 1, "a")).toBe("p/x/1-a-passwd");
    expect(cheminDepot("p/x", "C:\\docs\\bp.docx", 1, "a")).toBe("p/x/1-a-bp.docx");
  });
  it("réponse fichier lisible", () => {
    const v = "fichier:funnel/x/1-a-bp.pdf|Business plan.pdf";
    expect(estFichier(v)).toBe(true);
    expect(lireFichier(v)).toEqual({ chemin: "funnel/x/1-a-bp.pdf", nom: "Business plan.pdf" });
    expect(estFichier("https://drive.google.com/x")).toBe(false);
  });
  it("une question fichier obligatoire exige un dépôt", () => {
    const s = { sections: [{ id: "s", title: "S", fields: [{ id: "f", type: "file_upload" as const, label: "BP", required: true }] }] };
    expect(validateAnswers(s, {}).f).toBe("Réponse obligatoire.");
    expect(validateAnswers(s, { f: "https://x.y" }).f).toBe("Déposez un fichier.");
    expect(validateAnswers(s, { f: "fichier:funnel/x/1-a-bp.pdf|bp.pdf" }).f).toBeUndefined();
  });
});
