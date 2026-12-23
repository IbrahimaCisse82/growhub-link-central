import { useTranslation, LOCALE_FLAGS, LOCALE_LABELS, type Locale } from "@/lib/i18n";

/** Choix de la langue sur les pages publiques (formulaire de candidature, espace candidat, connexion). */
export default function PublicLanguageSwitcher({ langues = ["fr", "en", "ar"] }: { langues?: Locale[] }) {
  const { locale, setLocale } = useTranslation();
  return (
    <div className="flex justify-end gap-1" role="group" aria-label="Langue / Language">
      {langues.map(l => (
        <button key={l} type="button" onClick={() => setLocale(l)} aria-pressed={locale === l}
          className={`text-[11px] px-2 py-1 rounded-md border ${locale === l ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted"}`}>
          {LOCALE_FLAGS[l]} {LOCALE_LABELS[l]}
        </button>
      ))}
    </div>
  );
}
