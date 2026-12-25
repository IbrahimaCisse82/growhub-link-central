// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { demarrerTraductionEcrans, traduireTexte } from "@/lib/domTranslator";
import { chargerPhrasesEcrans } from "@/lib/phrases";

const attendre = () => new Promise((r) => setTimeout(r, 0));

describe("Traduction des écrans — textes", () => {
  it("phrases des écrans chargées à la demande", async () => {
    expect(traduireTexte("Nouvelle cohorte", "en")).toBeNull();
    await chargerPhrasesEcrans();
    expect(traduireTexte("Nouvelle cohorte", "en")).toBe("New cohort");
    expect(traduireTexte("+ Nouvelle cohorte", "ar")).toBe("+ دفعة جديدة");
    expect(traduireTexte("12 mois", "en")).toBe("12 months");
    expect(traduireTexte("(Impact × Probabilité)", "en")).toBe("(Impact × Probability)");
    expect(traduireTexte("Très élevé", "ar")).toBe("مرتفع جداً");
  });
  it("phrase connue, avec pictogramme, compteur ou ponctuation", () => {
    expect(traduireTexte("Exporter CSV", "en")).toBe("Export CSV");
    expect(traduireTexte("  Exporter CSV ", "en")).toBe("  Export CSV ");
    expect(traduireTexte("+ Ajouter", "en")).toBe("+ Add");
    expect(traduireTexte("Corbeille (3)", "en")).toBe("Trash (3)");
    expect(traduireTexte("Compte :", "en")).toBe("Account :");
    expect(traduireTexte("Exporter CSV", "ar")).toBe("تصدير CSV");
  });
  it("inconnu ou français : rien", () => {
    expect(traduireTexte("Lait de Kolda", "en")).toBeNull();
    expect(traduireTexte("Exporter CSV", "fr")).toBeNull();
    expect(traduireTexte("12 345", "en")).toBeNull();
  });
});

describe("Traduction des écrans — page", () => {
  afterEach(async () => { await demarrerTraductionEcrans("fr"); document.body.innerHTML = ""; });
  it("traduit, suit les ajouts et modifications, revient au français", async () => {
    document.body.innerHTML = `<main><button>Exporter CSV</button><input placeholder="Code ou libellé"><span data-no-translate>Ajouter</span><p>Lait de Kolda</p></main>`;
    await demarrerTraductionEcrans("en");
    expect(document.querySelector("button")!.textContent).toBe("Export CSV");
    expect(document.querySelector("input")!.getAttribute("placeholder")).toBe("Code or label");
    expect(document.querySelector("span")!.textContent).toBe("Ajouter");
    expect(document.querySelector("p")!.textContent).toBe("Lait de Kolda");

    const nouveau = document.createElement("h2"); nouveau.textContent = "Corbeille";
    document.querySelector("main")!.appendChild(nouveau);
    await attendre();
    expect(nouveau.textContent).toBe("Trash");

    // React réécrit le texte en français : il est retraduit
    (document.querySelector("button")!.firstChild as Text).data = "Ajouter";
    await attendre();
    expect(document.querySelector("button")!.textContent).toBe("Add");

    await demarrerTraductionEcrans("fr");
    expect(document.querySelector("button")!.textContent).toBe("Ajouter");
    expect(nouveau.textContent).toBe("Corbeille");
    expect(document.querySelector("input")!.getAttribute("placeholder")).toBe("Code ou libellé");
  });
  it("passe de l'anglais à l'arabe ; un changement rapide garde la dernière langue", async () => {
    document.body.innerHTML = `<button>Exporter CSV</button>`;
    await demarrerTraductionEcrans("en");
    await demarrerTraductionEcrans("ar");
    expect(document.querySelector("button")!.textContent).toBe("تصدير CSV");
    const a = demarrerTraductionEcrans("en"); const b = demarrerTraductionEcrans("ar");
    await Promise.all([a, b]);
    expect(document.querySelector("button")!.textContent).toBe("تصدير CSV");
  });
});
