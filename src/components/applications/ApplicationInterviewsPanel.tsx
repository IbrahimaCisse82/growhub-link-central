import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarPlus, CalendarDays, Check, X } from "lucide-react";
import GhButton from "@/components/shared/GhButton";
import { supabase } from "@/integrations/supabase/client";
import { useAssignableUsers } from "@/hooks/useAssignableUsers";
import { downloadICS } from "@/lib/icsExport";
import { reponsesLisibles, type FunnelSchema } from "@/lib/funnel";
import { ValeurReponse } from "@/components/funnel/FichierCandidature";

const db = supabase as any;
const input = "bg-background border border-border rounded-lg px-2.5 py-1.5 text-[12px] text-foreground";

interface Interview { id: string; round_id: string | null; scheduled_at: string; duration_minutes: number; location: string | null; meeting_url: string | null; interviewers: string[]; status: string; notes: string | null }

/** Réponses du candidat aux formulaires complémentaires des tours. */
export function ComplementsCandidat({ applicationId, rounds }: { applicationId: string; rounds: { id: string; name: string; round_number: number; extra_form?: FunnelSchema | null }[] }) {
  const { data = [] } = useQuery({
    queryKey: ["round-submissions", applicationId],
    queryFn: async () => {
      const { data, error } = await db.from("application_round_submissions").select("round_id, answers, submitted_at").eq("application_id", applicationId);
      if (error) throw error;
      return data as { round_id: string; answers: Record<string, unknown>; submitted_at: string }[];
    },
  });
  if (!data.length) return null;
  return (
    <div className="space-y-2">
      {data.map(sub => {
        const r = rounds.find(x => x.id === sub.round_id);
        const rep = reponsesLisibles(r?.extra_form ?? null, sub.answers as any);
        return (
          <details key={sub.round_id} className="rounded-lg border border-border p-2.5" open>
            <summary className="cursor-pointer text-[12px] font-semibold">Complément du candidat — {r ? `R${r.round_number} ${r.name}` : "tour"} · {new Date(sub.submitted_at).toLocaleDateString("fr-FR")}</summary>
            <div className="mt-2 space-y-1.5">
              {rep.map((x, i) => (
                <div key={i} className="text-[12px]"><div className="font-medium">{x.label}</div>
                  <div className="text-muted-foreground whitespace-pre-line break-words"><ValeurReponse value={x.value} /></div></div>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}

/** Entretiens d'une candidature : planification par l'équipe, lecture par les évaluateurs, export d'agenda. */
export default function ApplicationInterviewsPanel({ application, roundId, canManage }: { application: { id: string; startups?: { name?: string } | null }; roundId?: string; canManage: boolean }) {
  const qc = useQueryClient();
  const key = ["application-interviews", application.id];
  const { data: users = [] } = useAssignableUsers();
  const { data: jury = [] } = useQuery({
    queryKey: ["jury-candidates"],
    enabled: canManage,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_jury_candidates");
      if (error) throw error;
      return data;
    },
  });
  const { data: interviews = [] } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await db.from("application_interviews").select("*").eq("application_id", application.id).order("scheduled_at");
      if (error) throw error;
      return data as Interview[];
    },
  });
  const [f, setF] = useState({ date: "", duree: 45, lieu: "", visio: "", intervieweurs: [] as string[] });
  const save = useMutation({
    mutationFn: async (p: Record<string, unknown>) => {
      if (p.id) { const { error } = await db.from("application_interviews").update(p).eq("id", p.id); if (error) throw error; }
      else { const { error } = await db.from("application_interviews").insert(p); if (error) throw error; }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (e: any) => toast.error(e?.message ?? "Enregistrement impossible"),
  });
  const nom = (id: string) => users.find(u => u.user_id === id)?.full_name || "—";
  const titre = `Entretien — ${application.startups?.name ?? "candidature"}`;
  const ics = (i: Interview) => downloadICS([{
    uid: `${i.id}@growhub`, title: titre, location: i.location ?? undefined, url: i.meeting_url ?? undefined,
    description: [i.meeting_url ? `Visio : ${i.meeting_url}` : "", i.interviewers.length ? `Jury : ${i.interviewers.map(nom).join(", ")}` : ""].filter(Boolean).join("\n"),
    startAt: new Date(i.scheduled_at), endAt: new Date(new Date(i.scheduled_at).getTime() + i.duration_minutes * 60000),
  }], `entretien-${(application.startups?.name ?? "candidature").replace(/[^A-Za-z0-9-]+/g, "-")}.ics`);

  const planifier = () => {
    if (!f.date) { toast.error("Date et heure requises"); return; }
    if (f.visio && !/^https:\/\//.test(f.visio)) { toast.error("Le lien de visio doit commencer par https://"); return; }
    save.mutate({ application_id: application.id, round_id: roundId ?? null, scheduled_at: new Date(f.date).toISOString(), duration_minutes: f.duree,
      location: f.lieu || null, meeting_url: f.visio || null, interviewers: f.intervieweurs }, {
      onSuccess: () => { toast.success("Entretien planifié (visible dans l'espace candidat)"); setF({ date: "", duree: 45, lieu: "", visio: "", intervieweurs: [] }); },
    });
  };

  return (
    <div className="rounded-lg border border-border p-2.5 space-y-2">
      <div className="text-[12px] font-semibold flex items-center gap-1.5"><CalendarDays size={13} />Entretiens ({interviews.length})</div>
      {interviews.map(i => (
        <div key={i.id} className={`text-[12px] flex flex-wrap items-center gap-2 ${i.status === "cancelled" ? "line-through text-muted-foreground" : ""}`}>
          <b>{new Date(i.scheduled_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</b>
          <span>· {i.duration_minutes} min</span>
          {i.location && <span>· {i.location}</span>}
          {i.meeting_url && <a className="text-primary underline" href={i.meeting_url} target="_blank" rel="noreferrer noopener">visio</a>}
          {i.interviewers.length > 0 && <span className="text-muted-foreground">· jury : {i.interviewers.map(nom).join(", ")}</span>}
          <span className="text-[10px] px-1.5 rounded bg-muted">{({ scheduled: "Prévu", done: "Réalisé", cancelled: "Annulé" } as Record<string, string>)[i.status]}</span>
          {i.status !== "cancelled" && <GhButton variant="ghost" size="sm" title="Ajouter à mon agenda (.ics)" aria-label="Ajouter à l'agenda" onClick={() => ics(i)}><CalendarPlus size={12} /></GhButton>}
          {canManage && i.status === "scheduled" && <>
            <GhButton variant="ghost" size="sm" title="Marquer réalisé" aria-label="Marquer réalisé" onClick={() => save.mutate({ id: i.id, status: "done" })}><Check size={12} /></GhButton>
            <GhButton variant="ghost" size="sm" title="Annuler l'entretien" aria-label="Annuler l'entretien" onClick={() => { if (confirm("Annuler cet entretien ?")) save.mutate({ id: i.id, status: "cancelled" }); }}><X size={12} /></GhButton>
          </>}
        </div>
      ))}
      {canManage && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5 pt-1 border-t border-border">
          <input type="datetime-local" className={input} value={f.date} onChange={e => setF(p => ({ ...p, date: e.target.value }))} aria-label="Date et heure" />
          <select className={input} value={f.duree} onChange={e => setF(p => ({ ...p, duree: +e.target.value }))} aria-label="Durée">{[20, 30, 45, 60, 90, 120].map(d => <option key={d} value={d}>{d} min</option>)}</select>
          <input className={input} placeholder="Lieu (facultatif)" value={f.lieu} onChange={e => setF(p => ({ ...p, lieu: e.target.value }))} />
          <input className={input} placeholder="Lien visio https://…" value={f.visio} onChange={e => setF(p => ({ ...p, visio: e.target.value }))} />
          <select className={`${input} col-span-2 md:col-span-3`} value="" onChange={e => e.target.value && setF(p => ({ ...p, intervieweurs: [...new Set([...p.intervieweurs, e.target.value])] }))} aria-label="Ajouter un membre du jury">
            <option value="">{f.intervieweurs.length ? `Jury : ${f.intervieweurs.map(nom).join(", ")} — ajouter…` : "Jury (facultatif) — ajouter un membre…"}</option>
            {jury.filter(u => !f.intervieweurs.includes(u.user_id)).map(u => <option key={u.user_id} value={u.user_id}>{u.full_name}</option>)}
          </select>
          <GhButton size="sm" onClick={planifier} disabled={save.isPending}><CalendarPlus size={13} className="mr-1" />Planifier</GhButton>
        </div>
      )}
    </div>
  );
}
