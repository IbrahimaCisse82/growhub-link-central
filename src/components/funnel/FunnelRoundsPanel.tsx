import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2, X } from "lucide-react";
import GhButton from "@/components/shared/GhButton";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useAssignableUsers } from "@/hooks/useAssignableUsers";
import { useCreateRound, useProjectRounds, useRoundEvaluators, useUpdateRound, type RoundRow } from "@/hooks/useFunnels";
import { uid, type EvaluationQuestion, type FunnelSchema } from "@/lib/funnel";
import FunnelSchemaEditor from "./FunnelSchemaEditor";
import FunnelFormRenderer from "./FunnelFormRenderer";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const input = "bg-background border border-border rounded-lg px-2.5 py-1.5 text-[12px] text-foreground";
const db = supabase as any;
const TYPES: Record<string, string> = { evaluation: "Évaluation sur dossier", interview: "Entretien", committee: "Comité de sélection" };

function Criteres({ round }: { round: RoundRow }) {
  const qc = useQueryClient();
  const key = ["evaluation-criteria", round.id];
  const { data: criteres = [] } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await db.from("evaluation_criteria").select("*").eq("round_id", round.id).order("sort_order");
      if (error) throw error;
      return data as { id: string; name: string; description: string | null; max_score: number; weight: number; sort_order: number }[];
    },
  });
  const [nom, setNom] = useState("");
  const save = useMutation({
    mutationFn: async (c: { id?: string; name?: string; max_score?: number; weight?: number }) => {
      if (c.id) { const { error } = await db.from("evaluation_criteria").update(c).eq("id", c.id); if (error) throw error; }
      else { const { error } = await db.from("evaluation_criteria").insert({ round_id: round.id, name: c.name, max_score: 10, weight: 1, sort_order: criteres.length + 1 }); if (error) throw error; }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (e: any) => toast.error(e?.message ?? "Enregistrement impossible"),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await db.from("evaluation_criteria").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  const poidsTotal = criteres.reduce((s, c) => s + Number(c.weight), 0);
  const scoreMax = criteres.reduce((s, c) => s + Number(c.weight) * c.max_score, 0);
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold text-muted-foreground">Grille de notation{criteres.length ? ` · score maximal ${scoreMax.toFixed(0)} (poids total ${poidsTotal.toFixed(1)})` : ""}</div>
      {criteres.map(c => (
        <div key={c.id} className="grid grid-cols-[1fr_80px_80px_auto] gap-1.5 items-center">
          <input className={input} defaultValue={c.name} onBlur={e => e.target.value.trim() && e.target.value !== c.name && save.mutate({ id: c.id, name: e.target.value.trim() })} />
          <label className="text-[10px] text-muted-foreground">Note max<input type="number" min={1} max={100} className={`${input} w-full`} defaultValue={c.max_score} onBlur={e => save.mutate({ id: c.id, max_score: Math.max(1, Math.min(100, +e.target.value || 10)) })} /></label>
          <label className="text-[10px] text-muted-foreground">Poids<input type="number" min={0.1} step={0.1} className={`${input} w-full`} defaultValue={c.weight} onBlur={e => save.mutate({ id: c.id, weight: Math.max(0.1, +e.target.value || 1) })} /></label>
          <GhButton variant="ghost" size="sm" aria-label="Supprimer le critère" onClick={() => del.mutate(c.id)}><Trash2 size={12} /></GhButton>
        </div>
      ))}
      <div className="flex gap-1.5">
        <input className={`${input} flex-1`} placeholder="Nouveau critère (ex. Équipe, Marché, Impact)" value={nom} onChange={e => setNom(e.target.value)} />
        <GhButton size="sm" variant="secondary" disabled={!nom.trim()} onClick={() => { save.mutate({ name: nom.trim() }); setNom(""); }}><Plus size={12} /></GhButton>
      </div>
    </div>
  );
}

/** Questions ouvertes posées aux évaluateurs (en plus de la grille notée). */
function QuestionsOuvertes({ round, onSave }: { round: RoundRow; onSave: (q: EvaluationQuestion[]) => void }) {
  const qs = round.evaluation_questions ?? [];
  const [texte, setTexte] = useState("");
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold text-muted-foreground">Questions ouvertes aux évaluateurs</div>
      {qs.map(q => (
        <div key={q.id} className="flex items-center gap-1.5">
          <input className={`${input} flex-1`} defaultValue={q.label} onBlur={e => e.target.value.trim() && e.target.value !== q.label && onSave(qs.map(x => x.id === q.id ? { ...x, label: e.target.value.trim() } : x))} />
          <label className="text-[10px] flex items-center gap-1"><input type="checkbox" checked={q.required} onChange={e => onSave(qs.map(x => x.id === q.id ? { ...x, required: e.target.checked } : x))} />obligatoire</label>
          <GhButton variant="ghost" size="sm" aria-label="Supprimer la question" onClick={() => onSave(qs.filter(x => x.id !== q.id))}><Trash2 size={12} /></GhButton>
        </div>
      ))}
      <div className="flex gap-1.5">
        <input className={`${input} flex-1`} placeholder="Ex. Points forts du projet ? Risques principaux ?" value={texte} onChange={e => setTexte(e.target.value)} />
        <GhButton size="sm" variant="secondary" disabled={!texte.trim()} onClick={() => { onSave([...qs, { id: uid("q"), label: texte.trim(), required: false }]); setTexte(""); }}><Plus size={12} /></GhButton>
      </div>
    </div>
  );
}

/** Formulaire complémentaire demandé au candidat à l'entrée dans le tour (rempli depuis son espace candidat). */
function FormulaireComplementaire({ round, onSave }: { round: RoundRow; onSave: (f: FunnelSchema | null) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [brouillon, setBrouillon] = useState<FunnelSchema>(round.extra_form ?? { sections: [{ id: uid("s"), title: "Complément de dossier", fields: [] }] });
  const nb = (round.extra_form?.sections ?? []).reduce((t, s) => t + s.fields.length, 0);
  const [apercu, setApercu] = useState<Record<string, any>>({});
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold text-muted-foreground">Formulaire complémentaire au candidat</div>
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        {nb > 0 ? <span>{nb} question(s) demandée(s) à l'entrée dans ce tour</span> : <span className="text-muted-foreground">Aucun : le candidat n'a rien à remplir à ce tour.</span>}
        <GhButton size="sm" variant="secondary" onClick={() => { setBrouillon(round.extra_form ?? { sections: [{ id: uid("s"), title: "Complément de dossier", fields: [] }] }); setOuvert(true); }}>{nb > 0 ? "Modifier" : "Demander un formulaire"}</GhButton>
        {nb > 0 && <GhButton size="sm" variant="ghost" onClick={() => { if (confirm("Retirer le formulaire complémentaire de ce tour ?")) onSave(null); }}>Retirer</GhButton>}
      </div>
      <p className="text-[10.5px] text-muted-foreground">Le candidat le remplit dans son espace personnel (lien {"{{lien}}"} des e-mails). Ses réponses apparaissent dans le dossier d'évaluation.</p>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Formulaire complémentaire — {round.name}</DialogTitle></DialogHeader>
          <FunnelSchemaEditor schema={brouillon} onChange={setBrouillon} sansFiche />
          <details className="mt-3"><summary className="cursor-pointer text-[12px] font-semibold">Aperçu côté candidat</summary>
            <div className="max-w-2xl mt-2"><FunnelFormRenderer schema={brouillon} answers={apercu} onChange={(id, v) => setApercu(a => ({ ...a, [id]: v }))} /></div>
          </details>
          <DialogFooter>
            <GhButton variant="ghost" onClick={() => setOuvert(false)}>Annuler</GhButton>
            <GhButton disabled={!brouillon.sections.some(x => x.fields.length) || brouillon.sections.some(x => x.fields.some(f => !f.label.trim()))}
              onClick={() => { onSave({ sections: brouillon.sections.filter(x => x.fields.length) }); setOuvert(false); toast.success("Formulaire complémentaire enregistré"); }}>Enregistrer</GhButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Tours de sélection du funnel : type, évaluateurs attribués, grille pondérée, visibilité entre pairs, seuil. */
export default function FunnelRoundsPanel({ projectId }: { projectId: string | null }) {
  const { data: propres = [], isFetched } = useProjectRounds(projectId);
  // Appel sans tour propre : on configure les tours communs, ceux que suivront ses candidatures
  const communsActifs = !!projectId && isFetched && propres.length === 0;
  const { data: communs = [] } = useProjectRounds(communsActifs ? null : undefined);
  const rounds = communsActifs ? communs : propres;
  const cible = communsActifs ? null : projectId;
  // Les tours communs servent à tous les appels : seule la coordination les modifie (règle de la base)
  const { isAdmin } = useAuth();
  const lectureSeule = communsActifs && !isAdmin;
  const { data: users = [] } = useAssignableUsers();
  const { list: evals, add, remove } = useRoundEvaluators(rounds.map(r => r.id));
  const update = useUpdateRound();
  const create = useCreateRound();
  const [nom, setNom] = useState("");
  const [type, setType] = useState("evaluation");
  const nomUser = (id: string) => users.find(u => u.user_id === id)?.full_name || users.find(u => u.user_id === id)?.email || "Utilisateur";

  return (
    <div className="space-y-3">
      {communsActifs && <p className="text-[12px] rounded-lg border border-amber-500/40 bg-amber-500/5 p-2">Aucun tour propre à cet appel : ses candidatures suivent les <b>tours communs</b> ci-dessous (partagés avec les appels sans tours propres). Pour un parcours spécifique, créez un tour propre avec le bouton « Ajouter un tour à cet appel ».{lectureSeule && " Les tours communs ne sont modifiables que par la coordination."}</p>}
      <p className="text-[12px] text-muted-foreground">Chaque candidature reprise entre au premier tour actif. Un évaluateur attribué ne voit que les candidatures du tour qui lui est confié ; l'équipe programme voit toutes les évaluations et leur synthèse.</p>
      {rounds.map((r, i) => {
        const attribues = (evals.data ?? []).filter(e => e.round_id === r.id);
        return (
          <fieldset key={r.id} disabled={lectureSeule} className={`rounded-xl border border-border bg-card p-3 space-y-3 ${lectureSeule ? "opacity-70" : ""}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] text-primary font-bold">Tour {i + 1}</span>
              <input className={`${input} flex-1 min-w-48`} defaultValue={r.name} onBlur={e => e.target.value.trim() && e.target.value !== r.name && update.mutate({ id: r.id, patch: { name: e.target.value.trim() } })} />
              <select className={input} value={r.round_type} onChange={e => update.mutate({ id: r.id, patch: { round_type: e.target.value } })}>
                {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className={`text-[11px] px-2 py-1 rounded-lg ${r.is_active ? "bg-emerald-500/15 text-emerald-700" : "bg-muted text-muted-foreground"}`} onClick={() => update.mutate({ id: r.id, patch: { is_active: !r.is_active } })}>{r.is_active ? "Actif" : "Inactif"}</button>
            </div>
            <div className="grid md:grid-cols-2 gap-3">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-muted-foreground">Évaluateurs attribués</div>
                <div className="flex flex-wrap gap-1.5">
                  {attribues.length === 0 && <span className="text-[11px] text-muted-foreground">Aucun : seule l'équipe programme évalue.</span>}
                  {attribues.map(e => (
                    <span key={e.id} className="text-[11px] inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                      {nomUser(e.user_id)}<button aria-label="Retirer l'évaluateur" onClick={() => remove.mutate(e.id)}><X size={11} /></button>
                    </span>
                  ))}
                </div>
                <select className={`${input} w-full`} value="" onChange={e => e.target.value && add.mutate({ round_id: r.id, user_id: e.target.value }, { onError: (x: any) => toast.error(x?.message ?? "Ajout impossible") })}>
                  <option value="">+ Attribuer un évaluateur…</option>
                  {users.filter(u => !attribues.some(a => a.user_id === u.user_id)).map(u => <option key={u.user_id} value={u.user_id}>{u.full_name || u.email}{u.roles.length ? ` · ${u.roles.join(", ")}` : ""}</option>)}
                </select>
                <label className="flex items-center gap-2 text-[12px]">
                  <input type="checkbox" checked={r.peer_visibility} onChange={e => update.mutate({ id: r.id, patch: { peer_visibility: e.target.checked } })} />
                  Les évaluateurs voient les notes des autres évaluateurs
                </label>
                <label className="text-[11px] text-muted-foreground block">Seuil indicatif pour passer au tour suivant (score)
                  <input type="number" min={0} className={`${input} w-full`} defaultValue={r.pass_threshold ?? ""} onBlur={e => update.mutate({ id: r.id, patch: { pass_threshold: e.target.value === "" ? null : Number(e.target.value) } })} />
                </label>
                <label className="text-[11px] text-muted-foreground block">Consignes aux évaluateurs
                  <textarea rows={2} className={`${input} w-full`} defaultValue={r.instructions ?? ""} onBlur={e => update.mutate({ id: r.id, patch: { instructions: e.target.value || null } })} />
                </label>
              </div>
              <div className="space-y-4">
                <Criteres round={r} />
                <QuestionsOuvertes round={r} onSave={q => update.mutate({ id: r.id, patch: { evaluation_questions: q } })} />
                <FormulaireComplementaire round={r} onSave={f => update.mutate({ id: r.id, patch: { extra_form: f } })} />
              </div>
            </div>
          </fieldset>
        );
      })}
      <div className="flex flex-wrap gap-2 items-center">
        <input className={`${input} flex-1 min-w-48`} placeholder="Nom du tour (ex. Pré-sélection, Entretien, Comité)" value={nom} onChange={e => setNom(e.target.value)} />
        <select className={input} value={type} onChange={e => setType(e.target.value)}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        {!lectureSeule && <GhButton size="sm" disabled={!nom.trim() || create.isPending} onClick={() => create.mutate({ project_id: cible, name: nom.trim(), round_type: type, round_number: Math.max(0, ...rounds.map(r => r.round_number)) + 1 }, { onSuccess: () => { setNom(""); toast.success("Tour ajouté"); } })}>
          <Plus size={13} className="mr-1" />{communsActifs ? "Ajouter un tour commun" : "Ajouter un tour"}
        </GhButton>}
        {communsActifs && (
          <GhButton size="sm" variant="secondary" disabled={!nom.trim() || create.isPending} onClick={() => create.mutate({ project_id: projectId, name: nom.trim(), round_type: type, round_number: 1 }, { onSuccess: () => { setNom(""); toast.success("Tour propre à l'appel créé : ses prochaines candidatures y entreront"); } })}>
            Ajouter un tour à cet appel
          </GhButton>
        )}
      </div>
    </div>
  );
}
