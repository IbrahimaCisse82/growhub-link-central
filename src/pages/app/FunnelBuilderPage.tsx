import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { Copy, ExternalLink, Plus, Save, Send, Ban } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import SectionHeader from "@/components/shared/SectionHeader";
import GhButton from "@/components/shared/GhButton";
import GhCard from "@/components/shared/GhCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useProjects } from "@/hooks/useProjects";
import { useAuth } from "@/hooks/useAuth";
import { useFunnels, useSaveFunnel, useFunnelStats, useFunnelEmailJobs, type ApplicationFunnel } from "@/hooks/useFunnels";
import FunnelSchemaEditor from "@/components/funnel/FunnelSchemaEditor";
import { completerAnglaisStandard } from "@/lib/funnel";
import FunnelFormRenderer from "@/components/funnel/FunnelFormRenderer";
import FunnelRoundsPanel from "@/components/funnel/FunnelRoundsPanel";
import { adressePublique, depuisAncienFormat, MESSAGES_FUNNEL, rendreMessage, schemaParDefaut, schemaProblems, slugify, taux, validateAnswers, type Answers } from "@/lib/funnel";

const input = "w-full bg-background border border-border rounded-lg px-3 py-2 text-[12.5px] text-foreground";
const STATUT: Record<string, { label: string; cls: string }> = {
  draft: { label: "Brouillon", cls: "bg-muted text-muted-foreground" },
  published: { label: "Publié", cls: "bg-emerald-500/15 text-emerald-700" },
  closed: { label: "Clôturé", cls: "bg-amber-500/15 text-amber-700" },
};
const lien = (slug: string) => `${window.location.origin}${import.meta.env.BASE_URL?.replace(/\/$/, "") ?? ""}/postuler/${slug}`;
const versLocal = (d: string | null) => d ? new Date(d).toISOString().slice(0, 16) : "";

function LienCampagne({ slug }: { slug: string }) {
  const [src, setSrc] = useState("facebook");
  const [camp, setCamp] = useState("");
  const url = `${lien(slug)}?utm_source=${encodeURIComponent(src.trim().toLowerCase() || "direct")}${camp.trim() ? `&utm_campaign=${encodeURIComponent(camp.trim())}` : ""}`;
  return (
    <div className="rounded-lg border border-border p-2.5 space-y-1.5">
      <div className="text-[12px] font-semibold">Lien de diffusion par canal</div>
      <div className="flex flex-wrap gap-2 items-center">
        <input className={`${input} w-40`} value={src} onChange={e => setSrc(e.target.value)} placeholder="Canal (facebook, linkedin, radio…)" aria-label="Canal de diffusion" />
        <input className={`${input} w-48`} value={camp} onChange={e => setCamp(e.target.value)} placeholder="Campagne (facultatif)" aria-label="Campagne" />
        <code className="text-[11px] text-muted-foreground break-all flex-1">{url}</code>
        <GhButton size="sm" variant="secondary" onClick={() => { navigator.clipboard?.writeText(url); toast.success("Lien copié"); }}><Copy size={12} className="mr-1" />Copier</GhButton>
      </div>
      <p className="text-[11px] text-muted-foreground">Diffusez un lien différent par canal pour savoir d'où viennent vos candidats (sans lien de canal, le site d'origine est utilisé quand il est connu).</p>
    </div>
  );
}

function Statistiques({ funnelId, slug }: { funnelId: string; slug: string }) {
  const { data: s } = useFunnelStats(funnelId);
  if (!s) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  const etapes: { label: string; n: number }[] = [
    { label: "Visites du formulaire", n: s.views },
    { label: "Formulaires commencés", n: s.starts },
    { label: "Candidatures soumises", n: s.submitted },
    { label: "Reprises dans la sélection", n: s.converted },
    ...s.rounds.map(r => ({ label: `Tour ${r.round_number} · ${r.name}`, n: r.count })),
    { label: "Retenues", n: s.accepted },
  ];
  const max = Math.max(1, ...etapes.map(e => e.n));
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        {etapes.map((e, i) => (
          <div key={e.label} className="grid grid-cols-[220px_1fr_110px] items-center gap-3 text-[12px]">
            <span className="text-foreground">{e.label}</span>
            <div className="h-6 rounded bg-muted overflow-hidden"><div className="h-full bg-primary/70" style={{ width: `${(e.n / max) * 100}%` }} /></div>
            <span className="text-right font-mono">{e.n}{i > 0 && etapes[i - 1].n > 0 ? <span className="text-muted-foreground"> · {taux(etapes[i - 1].n, e.n)} %</span> : null}</span>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Abandon en cours de saisie : {s.starts > 0 ? `${100 - taux(s.starts, s.submitted)} %` : "—"} · en attente de reprise : {s.pending} · refusées : {s.rejected}.
        Les pourcentages comparent chaque étape à la précédente. Les étapes de tour comptent les candidatures actuellement dans ce tour.
      </p>
      {(s.sources ?? []).length > 0 && (
        <div>
          <div className="text-[12px] font-semibold mb-1">Par provenance</div>
          <table className="w-full text-[12px]">
            <thead className="text-muted-foreground"><tr><th className="text-left py-1">Canal</th><th className="text-right">Visites</th><th className="text-right">Soumises</th><th className="text-right">Conversion</th><th className="text-right">Reprises</th><th className="text-right">Retenues</th></tr></thead>
            <tbody>{(s.sources ?? []).map(x => (
              <tr key={x.source} className="border-t border-border/50"><td className="py-1">{x.source}</td><td className="text-right">{x.views}</td><td className="text-right">{x.submitted}</td>
                <td className="text-right">{x.views ? `${taux(x.views, x.submitted)} %` : "—"}</td><td className="text-right">{x.converted}</td><td className="text-right">{x.accepted}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <LienCampagne slug={slug} />
    </div>
  );
}

function Emails({ funnel, onChange }: { funnel: ApplicationFunnel; onChange: (p: Partial<ApplicationFunnel>) => void }) {
  const { jobs, cancel, dispatch } = useFunnelEmailJobs(funnel.id);
  const { isAdmin } = useAuth();
  const enAttente = (jobs.data ?? []).filter(j => j.status === "queued").length;
  const msg = (k: string) => funnel.messages?.[k] ?? { ...MESSAGES_FUNNEL.find(m => m.kind === k)!.defaut, enabled: true };
  const exemple = { nom: "Awa Diop", startup: "Sol Énergie", appel: funnel.title, tour: "Comité", entretien: "15/01/2027 à 10h00 — GROW HUB, Dakar", lien: `${adressePublique(window.location.origin, import.meta.env.BASE_URL)}/candidature/…` };
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 text-[12.5px]">
        <input type="checkbox" checked={funnel.notifications_enabled} onChange={e => onChange({ notifications_enabled: e.target.checked, messages: Object.fromEntries(MESSAGES_FUNNEL.map(m => [m.kind, msg(m.kind)])) })} />
        Préparer automatiquement les e-mails aux candidats à chaque étape
      </label>
      <label className={`flex items-center gap-2 text-[12.5px] ${funnel.notifications_enabled ? "" : "opacity-60"}`}>
        <input type="checkbox" disabled={!funnel.notifications_enabled} checked={!!funnel.auto_send} onChange={e => onChange({ auto_send: e.target.checked })} />
        Envoyer automatiquement (vérification toutes les 5 minutes)
      </label>
      <p className="text-[11px] text-muted-foreground">Les e-mails sont mis en file d'attente, adressés à l'e-mail du dossier (jamais saisi à l'envoi), sans aucun montant ni note. {funnel.auto_send ? "Envoi automatique activé : la file part toute seule toutes les 5 minutes ; un e-mail peut encore être annulé tant qu'il est en attente." : "Rien ne part tant qu'un coordinateur ne clique pas sur « Envoyer les e-mails en attente »."} L'ouverture de chaque e-mail envoyé est suivie (colonne « Ouvert »). Variables : {"{{nom}}"}, {"{{startup}}"}, {"{{appel}}"}, {"{{tour}}"}, {"{{entretien}}"} (date, lieu, lien visio) et {"{{lien}}"} (espace personnel du candidat : suivi, formulaire complémentaire, entretien).</p>
      {MESSAGES_FUNNEL.map(m => {
        const v = msg(m.kind);
        const set = (p: Partial<typeof v>) => onChange({ messages: { ...Object.fromEntries(MESSAGES_FUNNEL.map(x => [x.kind, msg(x.kind)])), [m.kind]: { ...v, ...p } } });
        return (
          <div key={m.kind} className={`rounded-xl border border-border p-3 space-y-2 ${funnel.notifications_enabled ? "" : "opacity-60"}`}>
            <label className="flex items-center gap-2 text-[12.5px] font-semibold"><input type="checkbox" checked={v.enabled !== false} onChange={e => set({ enabled: e.target.checked })} />{m.label} <span className="font-normal text-muted-foreground">— {m.quand}</span></label>
            <input className={input} value={v.subject} onChange={e => set({ subject: e.target.value })} />
            <textarea className={input} rows={4} value={v.body} onChange={e => set({ body: e.target.value })} />
            <details className="text-[11px] text-muted-foreground"><summary className="cursor-pointer">Aperçu</summary>
              <div className="mt-1 whitespace-pre-line border rounded p-2 bg-muted/30 text-foreground"><b>{rendreMessage(v.subject, exemple)}</b>{"\n\n"}{rendreMessage(v.body, exemple)}</div>
            </details>
          </div>
        );
      })}
      <GhCard title={`File d'attente (${enAttente} en attente)`}>
        <div className="flex justify-end mb-2">
          {!isAdmin ? <p className="text-[11px] text-muted-foreground">L'envoi des e-mails est réservé à la coordination (accès protégé par double authentification).</p> :
          <GhButton size="sm" disabled={!enAttente || dispatch.isPending} onClick={() => {
            if (!confirm(`Envoyer réellement ${enAttente} e-mail(s) aux candidats ? Cette action est définitive.`)) return;
            dispatch.mutate(undefined, { onSuccess: r => toast.success(`${r?.sent ?? 0} e-mail(s) envoyé(s), ${r?.failed ?? 0} en échec`), onError: (e: any) => toast.error(e?.message ?? "Envoi impossible") });
          }}><Send size={13} className="mr-1" />Envoyer les e-mails en attente</GhButton>}
        </div>
        <table className="w-full text-[11.5px]">
          <tbody>
            {(jobs.data ?? []).length === 0 ? <tr><td className="p-3 text-center text-muted-foreground">Aucun e-mail préparé</td></tr> : (jobs.data ?? []).map(j => (
              <tr key={j.id} className="border-t">
                <td className="p-1.5 whitespace-nowrap">{new Date(j.created_at).toLocaleString("fr-FR")}</td>
                <td className="p-1.5">{MESSAGES_FUNNEL.find(m => m.kind === j.kind)?.label ?? j.kind}</td>
                <td className="p-1.5">{j.recipient_email}</td>
                <td className="p-1.5 truncate max-w-64">{j.subject}</td>
                <td className="p-1.5">{({ queued: "En attente", sent: "Envoyé", failed: "Échec", cancelled: "Annulé" } as Record<string, string>)[j.status] ?? j.status}</td>
                <td className="p-1.5 whitespace-nowrap text-muted-foreground">{j.opened_at ? `Ouvert le ${new Date(j.opened_at).toLocaleString("fr-FR")}${(j.open_count ?? 0) > 1 ? ` (${j.open_count}×)` : ""}` : j.status === "sent" ? "Non ouvert" : ""}</td>
                <td className="p-1.5 text-right">{j.status === "queued" && <GhButton variant="ghost" size="sm" aria-label="Annuler l'e-mail" onClick={() => cancel.mutate(j.id)}><Ban size={12} /></GhButton>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </GhCard>
    </div>
  );
}

/** Constructeur de funnels : un funnel par appel à candidatures (formulaire, tours, e-mails, mesure). */
export default function FunnelBuilderPage() {
  const { data: funnels = [], isLoading } = useFunnels();
  const { data: projects = [] } = useProjects();
  const save = useSaveFunnel();
  const [selId, setSelId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ApplicationFunnel | null>(null);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<Answers>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>({});

  // Ancienne configuration du Funnel Builder (formulaire unique) : proposée comme point de départ
  const { data: ancien } = useQuery({
    queryKey: ["funnel-config-legacy"],
    queryFn: async () => {
      const { data } = await supabase.from("data_collection_forms").select("fields").eq("title", "__funnel_builder_config__").order("created_at", { ascending: false }).limit(1).maybeSingle();
      return data?.fields ?? null;
    },
  });

  useEffect(() => {
    if (!selId && funnels.length) setSelId(funnels[0].id);
  }, [funnels, selId]);
  useEffect(() => {
    const f = funnels.find(x => x.id === selId);
    if (f && (!draft || draft.id !== f.id || !dirty)) { setDraft(JSON.parse(JSON.stringify(f))); setDirty(false); setPreview({}); setPreviewErrors({}); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selId, funnels]);

  const projetsDispo = useMemo(() => (projects as any[]).filter(p => !p.is_archived), [projects]);
  const maj = (p: Partial<ApplicationFunnel>) => { setDraft(d => d ? { ...d, ...p } : d); setDirty(true); };
  const problemes = draft ? schemaProblems(draft.form_schema) : [];

  const creer = async () => {
    const projet = projetsDispo.find((p: any) => p.applications_open) ?? projetsDispo[0];
    if (!projet) { toast.error("Créez d'abord un projet (appel) dans Projets"); return; }
    const titre = `Appel à candidatures — ${projet.name}`;
    const schema = ancien && Array.isArray(ancien) && ancien.length ? depuisAncienFormat(ancien) : schemaParDefaut();
    try {
      const f = await save.mutateAsync({ project_id: projet.id, title: titre, slug: `${slugify(projet.code || projet.name)}-${Math.random().toString(36).slice(2, 6)}`, form_schema: schema, status: "draft", messages: Object.fromEntries(MESSAGES_FUNNEL.map(m => [m.kind, { ...m.defaut, enabled: true }])) });
      setSelId(f.id);
      toast.success("Funnel créé en brouillon");
    } catch (e: any) { toast.error(e?.message ?? "Création impossible"); }
  };

  const enregistrer = async (patch: Partial<ApplicationFunnel> = {}) => {
    if (!draft) return;
    const aEnregistrer = { ...draft, ...patch };
    if (aEnregistrer.status === "published" && schemaProblems(aEnregistrer.form_schema).length) { toast.error("Corrigez le formulaire avant de publier"); return; }
    try {
      await save.mutateAsync({
        id: aEnregistrer.id, project_id: aEnregistrer.project_id, title: aEnregistrer.title.trim(), slug: slugify(aEnregistrer.slug), description: aEnregistrer.description,
        thesis: aEnregistrer.thesis, form_schema: aEnregistrer.form_schema, status: aEnregistrer.status, opens_at: aEnregistrer.opens_at, closes_at: aEnregistrer.closes_at,
        allow_reapply: aEnregistrer.allow_reapply, reapply_after_days: aEnregistrer.allow_reapply ? aEnregistrer.reapply_after_days : null,
        notifications_enabled: aEnregistrer.notifications_enabled, messages: aEnregistrer.messages,
        // Adresse de la plateforme pour le lien {{lien}} des e-mails (https uniquement)
        ...(window.location.protocol === "https:" ? { public_base_url: adressePublique(window.location.origin, import.meta.env.BASE_URL) } : {}),
      });
      setDirty(false);
      toast.success(patch.status === "published" ? "Funnel publié : le formulaire est en ligne" : patch.status === "closed" ? "Funnel clôturé" : "Funnel enregistré");
    } catch (e: any) { toast.error(e?.message?.includes("slug") || e?.code === "23505" ? "Cette adresse de formulaire est déjà utilisée" : e?.message ?? "Enregistrement impossible"); }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <SectionHeader title="Funnels de candidature" subtitle="Un funnel par appel : formulaire, tours de sélection, évaluateurs, e-mails et mesure des abandons"
        actions={<GhButton onClick={creer} disabled={save.isPending}><Plus size={14} className="mr-1" />Nouveau funnel</GhButton>} />

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4">
        <GhCard title="Funnels" badge={String(funnels.length)} noPadding>
          {isLoading ? <p className="p-3 text-sm text-muted-foreground">Chargement…</p> : funnels.length === 0 ? (
            <p className="p-3 text-[12px] text-muted-foreground">Aucun funnel. Créez-en un pour publier un formulaire de candidature rattaché à un appel.</p>
          ) : funnels.map(f => (
            <button key={f.id} onClick={() => { if (dirty && !confirm("Modifications non enregistrées : les abandonner ?")) return; setDirty(false); setSelId(f.id); }}
              className={`w-full text-left px-3 py-2.5 border-b border-border last:border-b-0 hover:bg-muted/40 ${selId === f.id ? "bg-primary/5" : ""}`}>
              <div className="text-[12.5px] font-medium text-foreground line-clamp-2">{f.title}</div>
              <div className="flex items-center gap-2 mt-1"><span className={`text-[10px] px-1.5 py-0.5 rounded ${STATUT[f.status].cls}`}>{STATUT[f.status].label}</span>
                <span className="text-[10px] text-muted-foreground truncate">{(projects as any[]).find(p => p.id === f.project_id)?.name}</span></div>
            </button>
          ))}
        </GhCard>

        {draft ? (
          <div className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center gap-2 ui-panel p-2.5">
              <span className={`text-[11px] px-2 py-0.5 rounded ${STATUT[draft.status].cls}`}>{STATUT[draft.status].label}</span>
              <code className="text-[11px] text-muted-foreground truncate max-w-80">/postuler/{draft.slug}</code>
              <GhButton variant="ghost" size="sm" aria-label="Copier le lien public" title="Copier le lien public" onClick={() => { navigator.clipboard?.writeText(lien(draft.slug)); toast.success("Lien copié"); }}><Copy size={13} /></GhButton>
              {draft.status !== "draft" && <a href={lien(draft.slug)} target="_blank" rel="noreferrer" className="text-[11px] text-primary inline-flex items-center gap-1"><ExternalLink size={12} />Ouvrir</a>}
              <div className="flex-1" />
              <GhButton size="sm" variant="secondary" disabled={!dirty || save.isPending} onClick={() => enregistrer()}><Save size={13} className="mr-1" />Enregistrer</GhButton>
              {draft.status !== "published" && <GhButton size="sm" disabled={save.isPending || problemes.length > 0} title={problemes.join("\n")} onClick={() => { maj({ status: "published" }); enregistrer({ status: "published" }); }}>Publier</GhButton>}
              {draft.status === "published" && <GhButton size="sm" variant="ghost" onClick={() => { if (confirm("Clôturer ce funnel ? Le formulaire public n'acceptera plus de candidatures.")) { maj({ status: "closed" }); enregistrer({ status: "closed" }); } }}>Clôturer</GhButton>}
            </div>
            {problemes.length > 0 && <div className="text-[11.5px] rounded-lg border border-amber-500/40 bg-amber-500/5 p-2"><b>Avant publication :</b> {problemes.join(" · ")}</div>}

            <Tabs defaultValue="parametres">
              <TabsList className="flex flex-wrap h-auto">
                <TabsTrigger value="parametres">Paramètres</TabsTrigger>
                <TabsTrigger value="formulaire">Formulaire</TabsTrigger>
                <TabsTrigger value="apercu">Aperçu</TabsTrigger>
                <TabsTrigger value="tours">Tours & évaluateurs</TabsTrigger>
                <TabsTrigger value="emails">E-mails</TabsTrigger>
                <TabsTrigger value="stats">Statistiques</TabsTrigger>
              </TabsList>

              <TabsContent value="parametres" className="mt-3">
                <GhCard title="Paramètres de l'appel">
                  <div className="grid md:grid-cols-2 gap-3">
                    <div className="md:col-span-2"><label className="text-[11px]">Titre public</label><input className={input} value={draft.title} onChange={e => maj({ title: e.target.value })} /></div>
                    <div><label className="text-[11px]">Appel (projet)</label>
                      <select className={input} value={draft.project_id} onChange={e => maj({ project_id: e.target.value })}>
                        {projetsDispo.map((p: any) => <option key={p.id} value={p.id}>{p.code ? `${p.code} · ` : ""}{p.name}{p.applications_open ? "" : " (candidatures fermées dans le projet)"}</option>)}
                      </select>
                    </div>
                    <div><label className="text-[11px]">Adresse du formulaire</label>
                      <div className="flex items-center gap-1"><span className="text-[11px] text-muted-foreground">/postuler/</span><input className={input} value={draft.slug} onChange={e => maj({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} /></div>
                    </div>
                    <div><label className="text-[11px]">Ouverture</label><input type="datetime-local" className={input} value={versLocal(draft.opens_at)} onChange={e => maj({ opens_at: e.target.value ? new Date(e.target.value).toISOString() : null })} /></div>
                    <div><label className="text-[11px]">Clôture</label><input type="datetime-local" className={input} value={versLocal(draft.closes_at)} onChange={e => maj({ closes_at: e.target.value ? new Date(e.target.value).toISOString() : null })} /></div>
                    <div className="md:col-span-2"><label className="text-[11px]">Présentation affichée aux candidats</label><textarea rows={3} className={input} value={draft.description ?? ""} onChange={e => maj({ description: e.target.value || null })} /></div>
                    <details className="md:col-span-2 rounded-lg border border-border p-2" open={!!draft.form_schema?.en?.title}>
                      <summary className="text-[11.5px] font-semibold cursor-pointer">🇬🇧 Version anglaise de l'appel (facultatif)</summary>
                      <p className="text-[10.5px] text-muted-foreground mt-1">Le candidat choisit sa langue en haut du formulaire. Traduisez aussi les questions dans l'onglet Formulaire (« Version anglaise » de chaque question).</p>
                      <div className="grid gap-2 mt-2">
                        <div><label className="text-[11px]">Titre en anglais</label><input className={input} value={draft.form_schema?.en?.title ?? ""} placeholder={draft.title} onChange={e => maj({ form_schema: { ...draft.form_schema, en: { ...draft.form_schema?.en, title: e.target.value || undefined } } })} /></div>
                        <div><label className="text-[11px]">Présentation en anglais</label><textarea rows={3} className={input} value={draft.form_schema?.en?.description ?? ""} placeholder={draft.description ?? ""} onChange={e => maj({ form_schema: { ...draft.form_schema, en: { ...draft.form_schema?.en, description: e.target.value || undefined } } })} /></div>
                      </div>
                    </details>
                    <div className="md:col-span-2"><label className="text-[11px]">Thèse de l'appel (interne : ce que vous cherchez, guide des évaluateurs)</label><textarea rows={3} className={input} value={draft.thesis ?? ""} onChange={e => maj({ thesis: e.target.value || null })} /></div>
                    <div className="md:col-span-2 flex flex-wrap items-center gap-4 text-[12.5px]">
                      <label className="flex items-center gap-2"><input type="checkbox" checked={draft.allow_reapply} onChange={e => maj({ allow_reapply: e.target.checked })} />Autoriser une nouvelle candidature avec le même e-mail</label>
                      {draft.allow_reapply && <label className="flex items-center gap-2">après <input type="number" min={1} className={`${input} w-20`} value={draft.reapply_after_days ?? ""} onChange={e => maj({ reapply_after_days: Number(e.target.value) > 0 ? Number(e.target.value) : null })} /> jours (vide = sans délai)</label>}
                    </div>
                  </div>
                </GhCard>
              </TabsContent>

              <TabsContent value="formulaire" className="mt-3">
                <div className="flex justify-end mb-2">
                  <GhButton size="sm" variant="ghost" onClick={() => {
                    const r = completerAnglaisStandard(draft.form_schema);
                    if (!r.n) { toast.info("Les questions standard ont déjà leur version anglaise"); return; }
                    maj({ form_schema: r.schema }); toast.success(`${r.n} question(s) standard traduite(s) en anglais — pensez à enregistrer`);
                  }}>🇬🇧 Compléter la version anglaise des questions standard</GhButton>
                </div>
                <FunnelSchemaEditor schema={draft.form_schema} onChange={s => maj({ form_schema: s })} />
              </TabsContent>

              <TabsContent value="apercu" className="mt-3">
                <GhCard title="Aperçu du formulaire (les réponses saisies ici ne sont pas enregistrées)">
                  <div className="max-w-2xl">
                    <h2 className="text-lg font-semibold mb-1">{draft.title}</h2>
                    {draft.description && <p className="text-[12.5px] text-muted-foreground mb-4 whitespace-pre-line">{draft.description}</p>}
                    <FunnelFormRenderer schema={draft.form_schema} answers={preview} errors={previewErrors} onChange={(id, v) => setPreview(p => ({ ...p, [id]: v }))} />
                    <div className="flex gap-2 mt-4">
                      <GhButton size="sm" onClick={() => { const e = validateAnswers(draft.form_schema, preview); setPreviewErrors(e); toast[Object.keys(e).length ? "warning" : "success"](Object.keys(e).length ? `${Object.keys(e).length} réponse(s) à corriger` : "Le formulaire serait accepté"); }}>Tester la validation</GhButton>
                      <GhButton size="sm" variant="ghost" onClick={() => { setPreview({}); setPreviewErrors({}); }}>Vider</GhButton>
                    </div>
                  </div>
                </GhCard>
              </TabsContent>

              <TabsContent value="tours" className="mt-3"><FunnelRoundsPanel projectId={draft.project_id} /></TabsContent>
              <TabsContent value="emails" className="mt-3"><Emails funnel={draft} onChange={maj} /></TabsContent>
              <TabsContent value="stats" className="mt-3"><GhCard title="Funnel de sélection"><Statistiques funnelId={draft.id} slug={draft.slug} /></GhCard></TabsContent>
            </Tabs>
          </div>
        ) : <GhCard title="Funnel"><p className="text-sm text-muted-foreground">Sélectionnez ou créez un funnel.</p></GhCard>}
      </div>
    </motion.div>
  );
}
