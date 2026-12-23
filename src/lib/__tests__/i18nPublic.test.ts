import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { setPhraseLocale, tr, trf, trServeur } from "@/lib/phrases";
import { PUBLIC_PHRASES } from "@/lib/phrasesPublic";
import { libelle, libelleOption, validateAnswers, type FunnelField, type FunnelSchema } from "@/lib/funnel";

afterEach(() => setPhraseLocale("fr"));

describe("Traduction des écrans publics", () => {
  it("chaque texte tr()/trf() des pages candidats a sa traduction anglaise et arabe", () => {
    const fichiers = ["src/pages/public/PublicFunnelPage.tsx", "src/pages/public/CandidatePortalPage.tsx", "src/components/funnel/FunnelFormRenderer.tsx",
      "src/components/funnel/FichierCandidature.tsx", "src/pages/auth/LoginPage.tsx", "src/pages/auth/ForgotPasswordPage.tsx", "src/pages/auth/ResetPasswordPage.tsx", "src/lib/funnel.ts"];
    const manquants: string[] = [];
    for (const f of fichiers) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/\btrf?\("((?:[^"\\]|\\.)+)"/g)) {
        const cle = m[1].replace(/\\"/g, '"');
        const t = PUBLIC_PHRASES[cle];
        if (!t || !t[0] || !t[1]) manquants.push(`${f} : ${cle}`);
      }
    }
    expect(manquants).toEqual([]);
  });
  it("trf remplace les variables, trServeur traduit les messages du serveur", () => {
    setPhraseLocale("en");
    expect(trf("Clôture le {date}", { date: "31/01/2027" })).toBe("Closes on 31/01/2027");
    expect(trServeur("Vous pourrez candidater de nouveau à partir du 01/03/2027")).toBe("You may apply again from 01/03/2027");
    expect(trServeur("Message inconnu")).toBe("Message inconnu");
    setPhraseLocale("fr");
    expect(tr("Envoyer ma candidature")).toBe("Envoyer ma candidature");
  });
  it("questions : version anglaise affichée, valeur d'origine enregistrée et validée", () => {
    const f: FunnelField = { id: "q1", type: "single_choice", label: "Secteur", required: true, options: ["Agriculture", "Énergie"], en: { label: "Sector", options: ["Farming", ""] } };
    expect(libelle("en", f.label, f.en?.label)).toBe("Sector");
    expect(libelle("fr", f.label, f.en?.label)).toBe("Secteur");
    expect(libelleOption("en", f, "Agriculture")).toBe("Farming");
    expect(libelleOption("en", f, "Énergie")).toBe("Énergie");
    const schema: FunnelSchema = { sections: [{ id: "s", title: "S", fields: [f] }] };
    setPhraseLocale("en");
    expect(validateAnswers(schema, {})).toEqual({ q1: "Required answer." });
    expect(validateAnswers(schema, { q1: "Agriculture" })).toEqual({});
    expect(validateAnswers(schema, { q1: "Farming" })).toEqual({ q1: "Invalid choice." });
  });
});
