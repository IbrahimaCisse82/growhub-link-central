import { libelle, libelleOption, visibleFields, type Answers, type FunnelSchema } from "@/lib/funnel";
import { useTranslation } from "@/lib/i18n";
import { tr } from "@/lib/phrases";
import { DepotFichier } from "./FichierCandidature";

const input = "w-full bg-background border border-border rounded-lg px-3 py-2 text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30";

/** Affiche un formulaire de funnel : sections et questions visibles selon la logique conditionnelle. */
export default function FunnelFormRenderer({ schema, answers, onChange, errors = {}, disabled = false, uploadPrefix }: {
  schema: FunnelSchema; answers: Answers; onChange: (id: string, v: Answers[string]) => void; errors?: Record<string, string>; disabled?: boolean;
  /** Dossier de dépôt des fichiers (« funnel/<id> » ou « portail/<clé> ») ; absent = aperçu, sans dépôt */
  uploadPrefix?: string;
}) {
  const visibles = new Set(visibleFields(schema, answers).map(f => f.id));
  const { locale } = useTranslation();
  return (
    <div className="space-y-6">
      {(schema.sections ?? []).map(s => {
        const champs = s.fields.filter(f => visibles.has(f.id));
        if (!champs.length) return null;
        return (
          <section key={s.id} className="space-y-4">
            <div>
              <h2 className="text-[15px] font-semibold text-foreground">{libelle(locale, s.title, s.en?.title)}</h2>
              {s.description && <p className="text-[12px] text-muted-foreground mt-0.5 whitespace-pre-line">{libelle(locale, s.description, s.en?.description)}</p>}
            </div>
            {champs.map(f => {
              const v = answers[f.id];
              const err = errors[f.id];
              const idc = `q_${f.id}`;
              const intitule = libelle(locale, f.label, f.en?.label);
              const aide = f.help ? libelle(locale, f.help, f.en?.help) : "";
              const opt = (o: string) => libelleOption(locale, f, o);
              const label = (
                <label htmlFor={idc} className="block text-[12.5px] font-medium text-foreground mb-1">
                  {intitule}{f.required && <span className="text-destructive"> *</span>}
                </label>
              );
              let champ: React.ReactNode;
              switch (f.type) {
                case "long_text":
                  champ = <textarea id={idc} rows={4} disabled={disabled} maxLength={f.max_length} className={input} value={String(v ?? "")} onChange={e => onChange(f.id, e.target.value)} />;
                  break;
                case "single_choice":
                  champ = (
                    <div role="radiogroup" aria-labelledby={idc} className="flex flex-wrap gap-2">
                      {(f.options ?? []).map(o => (
                        <label key={o} className={`text-[12.5px] px-3 py-1.5 rounded-lg border cursor-pointer ${v === o ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>
                          <input type="radio" className="sr-only" name={idc} disabled={disabled} checked={v === o} onChange={() => onChange(f.id, o)} />{opt(o)}
                        </label>
                      ))}
                    </div>
                  );
                  break;
                case "multiple_choice": {
                  const liste = Array.isArray(v) ? v.map(String) : [];
                  champ = (
                    <div className="flex flex-wrap gap-2">
                      {(f.options ?? []).map(o => (
                        <label key={o} className={`text-[12.5px] px-3 py-1.5 rounded-lg border cursor-pointer ${liste.includes(o) ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>
                          <input type="checkbox" className="sr-only" disabled={disabled} checked={liste.includes(o)}
                            onChange={e => onChange(f.id, e.target.checked ? [...liste, o] : liste.filter(x => x !== o))} />{opt(o)}
                        </label>
                      ))}
                    </div>
                  );
                  break;
                }
                case "dropdown":
                  champ = (
                    <select id={idc} disabled={disabled} className={input} value={String(v ?? "")} onChange={e => onChange(f.id, e.target.value)}>
                      <option value="">{tr("Sélectionner…")}</option>
                      {(f.options ?? []).map(o => <option key={o} value={o}>{opt(o)}</option>)}
                    </select>
                  );
                  break;
                case "file_upload":
                  champ = <DepotFichier id={idc} value={v} prefixe={uploadPrefix} disabled={disabled} onChange={x => onChange(f.id, x)} />;
                  break;
                case "checkbox":
                  return (
                    <div key={f.id}>
                      <label className="flex items-start gap-2 text-[12.5px] text-foreground cursor-pointer">
                        <input id={idc} type="checkbox" disabled={disabled} className="mt-0.5" checked={v === true} onChange={e => onChange(f.id, e.target.checked)} />
                        <span>{intitule}{f.required && <span className="text-destructive"> *</span>}</span>
                      </label>
                      {aide && <p className="text-[11px] text-muted-foreground mt-1">{aide}</p>}
                      {err && <p className="text-[11px] text-destructive mt-1" role="alert">{err}</p>}
                    </div>
                  );
                default: {
                  const types: Record<string, string> = { email: "email", phone: "tel", url: "url", file_link: "url", number: "number", date: "date" };
                  champ = <input id={idc} type={types[f.type] ?? "text"} disabled={disabled} maxLength={f.max_length} className={input}
                    placeholder={f.type === "file_link" ? tr("https://drive.google.com/… (lien de partage)") : f.type === "url" ? "https://" : undefined}
                    value={String(v ?? "")} onChange={e => onChange(f.id, e.target.value)} />;
                }
              }
              return (
                <div key={f.id}>
                  {label}
                  {champ}
                  {aide && <p className="text-[11px] text-muted-foreground mt-1">{aide}</p>}
                  {f.max_length && typeof v === "string" && <p className="text-[10px] text-muted-foreground text-right">{v.length} / {f.max_length}</p>}
                  {err && <p className="text-[11px] text-destructive mt-1" role="alert">{err}</p>}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
