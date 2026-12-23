import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, GitBranch } from "lucide-react";
import GhButton from "@/components/shared/GhButton";
import { CHOICE_TYPES, CORE_FIELDS, FIELD_TYPES, uid, type ConditionOp, type CoreKey, type FieldCondition, type FieldType, type FunnelField, type FunnelSchema, type FunnelSection } from "@/lib/funnel";

const input = "w-full bg-background border border-border rounded-lg px-2.5 py-1.5 text-[12px] text-foreground";
const OPS: { op: ConditionOp; label: string; valeur: boolean }[] = [
  { op: "equals", label: "est égal à / contient le choix", valeur: true },
  { op: "not_equals", label: "est différent de", valeur: true },
  { op: "contains", label: "contient le texte", valeur: true },
  { op: "not_empty", label: "est renseigné", valeur: false },
  { op: "empty", label: "n'est pas renseigné", valeur: false },
];

function move<T>(list: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const c = [...list];
  [c[i], c[j]] = [c[j], c[i]];
  return c;
}

/** Éditeur de condition : la question cible doit précéder l'élément conditionné. */
function ConditionEditor({ condition, precedentes, onChange }: { condition?: FieldCondition | null; precedentes: FunnelField[]; onChange: (c: FieldCondition | null) => void }) {
  const cible = precedentes.find(f => f.id === condition?.field);
  const op = OPS.find(o => o.op === condition?.op) ?? OPS[0];
  if (!precedentes.length) return <p className="text-[11px] text-muted-foreground">Aucune question avant celle-ci : pas de condition possible.</p>;
  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-2 text-[11.5px]">
        <input type="checkbox" checked={!!condition} onChange={e => onChange(e.target.checked ? { field: precedentes[precedentes.length - 1].id, op: "equals", value: "" } : null)} />
        <GitBranch size={12} /> Afficher seulement si…
      </label>
      {condition && (
        <div className="grid grid-cols-1 gap-1.5 pl-5">
          <select className={input} value={condition.field} onChange={e => onChange({ ...condition, field: e.target.value, value: "" })}>
            {precedentes.map(f => <option key={f.id} value={f.id}>{f.label || "(sans intitulé)"}</option>)}
          </select>
          <select className={input} value={condition.op} onChange={e => onChange({ ...condition, op: e.target.value as ConditionOp })}>
            {OPS.map(o => <option key={o.op} value={o.op}>{o.label}</option>)}
          </select>
          {op.valeur && (cible && (CHOICE_TYPES.includes(cible.type) || cible.type === "checkbox") ? (
            <select className={input} value={condition.value ?? ""} onChange={e => onChange({ ...condition, value: e.target.value })}>
              <option value="">Choisir…</option>
              {cible.type === "checkbox" ? <><option value="true">Cochée</option><option value="false">Non cochée</option></> : (cible.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : <input className={input} placeholder="Valeur" value={condition.value ?? ""} onChange={e => onChange({ ...condition, value: e.target.value })} />)}
        </div>
      )}
    </div>
  );
}

export default function FunnelSchemaEditor({ schema, onChange, sansFiche = false }: { schema: FunnelSchema; onChange: (s: FunnelSchema) => void; /** Formulaire complémentaire : pas de lien avec la fiche candidature */ sansFiche?: boolean }) {
  const [sel, setSel] = useState<{ s: string; f?: string } | null>(schema.sections[0] ? { s: schema.sections[0].id } : null);
  const sections = schema.sections;
  const setSections = (next: FunnelSection[]) => onChange({ sections: next });
  const updSection = (id: string, patch: Partial<FunnelSection>) => setSections(sections.map(s => s.id === id ? { ...s, ...patch } : s));
  const updField = (sid: string, fid: string, patch: Partial<FunnelField>) =>
    setSections(sections.map(s => s.id === sid ? { ...s, fields: s.fields.map(f => f.id === fid ? { ...f, ...patch } : f) } : s));
  const toutes = sections.flatMap(s => s.fields);
  const avant = (fid: string) => toutes.slice(0, toutes.findIndex(f => f.id === fid));
  const avantSection = (sid: string) => { const s = sections.find(x => x.id === sid); const premier = s?.fields[0]; return premier ? avant(premier.id) : toutes; };

  const ajouterSection = () => { const s: FunnelSection = { id: uid("s"), title: "Nouvelle section", fields: [] }; setSections([...sections, s]); setSel({ s: s.id }); };
  const ajouterQuestion = (sid: string, type: FieldType) => {
    const f: FunnelField = { id: uid(), type, label: "", required: false, options: CHOICE_TYPES.includes(type) ? ["Option 1", "Option 2"] : undefined };
    setSections(sections.map(s => s.id === sid ? { ...s, fields: [...s.fields, f] } : s));
    setSel({ s: sid, f: f.id });
  };

  const section = sections.find(s => s.id === sel?.s);
  const field = section?.fields.find(f => f.id === sel?.f);
  const dejaRelies = new Set(toutes.filter(f => f.maps_to && f.id !== field?.id).map(f => f.maps_to));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4">
      <div className="space-y-3">
        {sections.map((s, si) => (
          <div key={s.id} className={`rounded-xl border p-3 ${sel?.s === s.id && !sel.f ? "border-primary" : "border-border"} bg-card`}>
            <div className="flex items-center gap-2 cursor-pointer" onClick={() => setSel({ s: s.id })}>
              <span className="font-mono text-[10px] text-primary font-bold">S{si + 1}</span>
              <span className="font-semibold text-[13px] flex-1">{s.title || "(section sans titre)"}</span>
              {s.condition && <span title="Section conditionnelle"><GitBranch size={12} className="text-amber-600" /></span>}
              <GhButton variant="ghost" size="sm" aria-label="Monter la section" onClick={e => { e.stopPropagation(); setSections(move(sections, si, -1)); }}><ArrowUp size={12} /></GhButton>
              <GhButton variant="ghost" size="sm" aria-label="Descendre la section" onClick={e => { e.stopPropagation(); setSections(move(sections, si, 1)); }}><ArrowDown size={12} /></GhButton>
              <GhButton variant="ghost" size="sm" aria-label="Supprimer la section" onClick={e => { e.stopPropagation(); if (confirm(`Supprimer la section « ${s.title} » et ses ${s.fields.length} question(s) ?`)) { setSections(sections.filter(x => x.id !== s.id)); setSel(null); } }}><Trash2 size={12} /></GhButton>
            </div>
            <div className="mt-2 space-y-1.5">
              {s.fields.map((f, fi) => (
                <div key={f.id} onClick={() => setSel({ s: s.id, f: f.id })}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 cursor-pointer text-[12px] ${sel?.f === f.id ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"}`}>
                  <span className="text-[10px] text-muted-foreground w-28 shrink-0">{FIELD_TYPES.find(t => t.type === f.type)?.label}</span>
                  <span className="flex-1 truncate">{f.label || <i className="text-muted-foreground">(sans intitulé)</i>}{f.required && <span className="text-destructive"> *</span>}</span>
                  {f.maps_to && <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-700">{CORE_FIELDS.find(c => c.key === f.maps_to)?.label}</span>}
                  {f.condition && <GitBranch size={12} className="text-amber-600" />}
                  <GhButton variant="ghost" size="sm" aria-label="Monter" onClick={e => { e.stopPropagation(); updSection(s.id, { fields: move(s.fields, fi, -1) }); }}><ArrowUp size={11} /></GhButton>
                  <GhButton variant="ghost" size="sm" aria-label="Descendre" onClick={e => { e.stopPropagation(); updSection(s.id, { fields: move(s.fields, fi, 1) }); }}><ArrowDown size={11} /></GhButton>
                  <GhButton variant="ghost" size="sm" aria-label="Supprimer la question" onClick={e => { e.stopPropagation(); updSection(s.id, { fields: s.fields.filter(x => x.id !== f.id) }); if (sel?.f === f.id) setSel({ s: s.id }); }}><Trash2 size={11} /></GhButton>
                </div>
              ))}
              <select className={`${input} text-muted-foreground`} value="" onChange={e => { if (e.target.value) ajouterQuestion(s.id, e.target.value as FieldType); }}>
                <option value="">+ Ajouter une question…</option>
                {FIELD_TYPES.map(t => <option key={t.type} value={t.type}>{t.label}</option>)}
              </select>
            </div>
          </div>
        ))}
        <GhButton variant="secondary" size="sm" onClick={ajouterSection}><Plus size={13} className="mr-1" />Ajouter une section</GhButton>
      </div>

      <aside className="rounded-xl border border-border bg-card p-3 space-y-3 h-fit lg:sticky lg:top-4">
        {field && section ? (
          <>
            <h3 className="text-[12px] font-bold text-muted-foreground uppercase">Question</h3>
            <div><label className="text-[11px]">Intitulé</label><input className={input} value={field.label} onChange={e => updField(section.id, field.id, { label: e.target.value })} /></div>
            <div><label className="text-[11px]">Type</label>
              <select className={input} value={field.type} onChange={e => { const t = e.target.value as FieldType; updField(section.id, field.id, { type: t, options: CHOICE_TYPES.includes(t) ? (field.options?.length ? field.options : ["Option 1", "Option 2"]) : undefined }); }}>
                {FIELD_TYPES.map(t => <option key={t.type} value={t.type}>{t.label}</option>)}
              </select>
            </div>
            <div><label className="text-[11px]">Aide (facultatif)</label><input className={input} value={field.help ?? ""} onChange={e => updField(section.id, field.id, { help: e.target.value || undefined })} /></div>
            {CHOICE_TYPES.includes(field.type) && (
              <div><label className="text-[11px]">Choix (un par ligne)</label>
                <textarea className={input} rows={4} value={(field.options ?? []).join("\n")} onChange={e => updField(section.id, field.id, { options: e.target.value.split("\n").map(o => o.trim()).filter((o, i, a) => o && a.indexOf(o) === i) })} />
              </div>
            )}
            {(field.type === "long_text" || field.type === "short_text") && (
              <div><label className="text-[11px]">Longueur maximale (caractères)</label><input type="number" min={0} className={input} value={field.max_length ?? ""} onChange={e => updField(section.id, field.id, { max_length: Number(e.target.value) > 0 ? Number(e.target.value) : undefined })} /></div>
            )}
            <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" checked={field.required} onChange={e => updField(section.id, field.id, { required: e.target.checked })} />Réponse obligatoire</label>
            {!sansFiche && <div><label className="text-[11px]">Renseigne la fiche candidature</label>
              <select className={input} value={field.maps_to ?? ""} onChange={e => updField(section.id, field.id, { maps_to: (e.target.value || undefined) as CoreKey | undefined })}>
                <option value="">— Non (réponse conservée dans le dossier)</option>
                {CORE_FIELDS.map(c => <option key={c.key} value={c.key} disabled={dejaRelies.has(c.key)}>{c.label}{c.required ? " (indispensable)" : ""}</option>)}
              </select>
            </div>}
            <ConditionEditor condition={field.condition} precedentes={avant(field.id)} onChange={c => updField(section.id, field.id, { condition: c })} />
            <details className="rounded-lg border border-border p-2" open={!!field.en?.label}>
              <summary className="text-[11.5px] font-semibold cursor-pointer">🇬🇧 Version anglaise (facultatif)</summary>
              <div className="space-y-2 mt-2">
                <div><label className="text-[11px]">Intitulé en anglais</label><input className={input} value={field.en?.label ?? ""} placeholder={field.label} onChange={e => updField(section.id, field.id, { en: { ...field.en, label: e.target.value || undefined } })} /></div>
                <div><label className="text-[11px]">Aide en anglais</label><input className={input} value={field.en?.help ?? ""} placeholder={field.help ?? ""} onChange={e => updField(section.id, field.id, { en: { ...field.en, help: e.target.value || undefined } })} /></div>
                {CHOICE_TYPES.includes(field.type) && (
                  <div><label className="text-[11px]">Choix en anglais (un par ligne, même ordre)</label>
                    <textarea className={input} rows={4} value={(field.en?.options ?? []).join("\n")} placeholder={(field.options ?? []).join("\n")}
                      onChange={e => updField(section.id, field.id, { en: { ...field.en, options: e.target.value.split("\n").map(o => o.trim()) } })} />
                    {(field.en?.options?.filter(Boolean).length ?? 0) > 0 && (field.en?.options?.filter(Boolean).length ?? 0) !== (field.options?.length ?? 0) &&
                      <p className="text-[10.5px] text-amber-700">{field.options?.length ?? 0} choix en français, {field.en?.options?.filter(Boolean).length} en anglais : les choix non traduits restent en français.</p>}
                  </div>
                )}
                <p className="text-[10.5px] text-muted-foreground">Vide = texte français affiché. Les réponses gardent le choix français : statistiques et évaluations inchangées.</p>
              </div>
            </details>
          </>
        ) : section ? (
          <>
            <h3 className="text-[12px] font-bold text-muted-foreground uppercase">Section</h3>
            <div><label className="text-[11px]">Titre</label><input className={input} value={section.title} onChange={e => updSection(section.id, { title: e.target.value })} /></div>
            <div><label className="text-[11px]">Texte d'introduction</label><textarea className={input} rows={3} value={section.description ?? ""} onChange={e => updSection(section.id, { description: e.target.value || undefined })} /></div>
            <ConditionEditor condition={section.condition} precedentes={avantSection(section.id)} onChange={c => updSection(section.id, { condition: c })} />
            <details className="rounded-lg border border-border p-2" open={!!section.en?.title}>
              <summary className="text-[11.5px] font-semibold cursor-pointer">🇬🇧 Version anglaise (facultatif)</summary>
              <div className="space-y-2 mt-2">
                <div><label className="text-[11px]">Titre en anglais</label><input className={input} value={section.en?.title ?? ""} placeholder={section.title} onChange={e => updSection(section.id, { en: { ...section.en, title: e.target.value || undefined } })} /></div>
                <div><label className="text-[11px]">Introduction en anglais</label><textarea className={input} rows={3} value={section.en?.description ?? ""} placeholder={section.description ?? ""} onChange={e => updSection(section.id, { en: { ...section.en, description: e.target.value || undefined } })} /></div>
              </div>
            </details>
          </>
        ) : <p className="text-[12px] text-muted-foreground">Sélectionnez une section ou une question pour la modifier.</p>}
      </aside>
    </div>
  );
}
