import { useState } from "react";
import { motion } from "framer-motion";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";
import SectionHeader from "@/components/shared/SectionHeader";
import GhButton from "@/components/shared/GhButton";
import Pill from "@/components/shared/Pill";
import EmptyState from "@/components/shared/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { statusLabel } from "@/lib/statusLabels";

type OpenCall = {
  project_id: string; name: string; code: string | null; description: string | null;
  applications_start_date: string | null; applications_end_date: string | null; program_name: string | null;
};
type MyApplication = {
  id: string; project_id: string | null; project_name: string | null; startup_id: string | null;
  startup_name: string | null; status: string; submitted_at: string; reviewed_at: string | null;
};

const statusColor = (s: string): "green" | "blue" | "amber" | "rose" | "gray" =>
  s === "accepted" ? "green" : s === "rejected" ? "rose" : s === "submitted" ? "gray" : s === "screening" ? "blue" : "amber";

const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("fr-FR") : null);

/** Appels à candidatures ouverts et suivi des candidatures de l'entrepreneur connecté. */
export default function AppelsCandidaturesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [target, setTarget] = useState<OpenCall | null>(null);
  const [startupId, setStartupId] = useState("");
  const [motivation, setMotivation] = useState("");

  const { data: calls, isLoading: loadingCalls } = useQuery({
    queryKey: ["open-calls"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_open_calls" as any);
      if (error) throw error;
      return (data ?? []) as OpenCall[];
    },
  });

  const { data: mine, isLoading: loadingMine } = useQuery({
    queryKey: ["my-applications", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_applications" as any);
      if (error) throw error;
      return (data ?? []) as MyApplication[];
    },
  });

  const { data: myStartups } = useQuery({
    queryKey: ["my-startups", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("startups").select("id, name").eq("founder_id", user!.id).order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const apply = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("applications").insert({
        applicant_id: user!.id,
        startup_id: startupId,
        project_id: target!.project_id,
        status: "submitted",
        motivation: motivation.trim() || null,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-applications"] });
      toast({ title: "✓ Candidature envoyée", description: target?.name });
      setTarget(null); setMotivation(""); setStartupId("");
    },
    onError: (e) => toast({ title: "Candidature non envoyée", description: (e as Error).message, variant: "destructive" }),
  });

  const alreadyApplied = (projectId: string) => mine?.some(a => a.project_id === projectId && a.status !== "rejected");

  const openApply = (call: OpenCall) => {
    setTarget(call);
    setStartupId(myStartups?.length === 1 ? myStartups[0].id : "");
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <SectionHeader title="Appels à candidatures" subtitle="Candidatez aux programmes ouverts et suivez l'avancement de vos dossiers" />

      <section>
        <h2 className="text-sm font-semibold text-foreground mb-3">Appels ouverts</h2>
        {loadingCalls ? (
          <div className="grid gap-3 md:grid-cols-2">{[1, 2].map(i => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
        ) : !calls?.length ? (
          <EmptyState icon="📭" title="Aucun appel ouvert" description="Les appels à candidatures apparaîtront ici dès leur ouverture." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {calls.map(c => (
              <div key={c.project_id} className="bg-card border border-border rounded-xl p-4 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-foreground">{c.name}</div>
                    {c.program_name && <div className="text-xs text-muted-foreground">Programme : {c.program_name}</div>}
                  </div>
                  {alreadyApplied(c.project_id) ? <Pill color="green">Candidature envoyée</Pill> : <Pill color="blue">Ouvert</Pill>}
                </div>
                {c.description && <p className="text-sm text-muted-foreground line-clamp-3">{c.description}</p>}
                <div className="flex items-center justify-between mt-auto pt-2">
                  <span className="text-xs text-muted-foreground">
                    {c.applications_end_date ? `Clôture le ${fmtDate(c.applications_end_date)}` : "Sans date de clôture"}
                  </span>
                  <GhButton variant="primary" size="sm" disabled={alreadyApplied(c.project_id)} onClick={() => openApply(c)}>
                    Candidater
                  </GhButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-sm font-semibold text-foreground mb-3">Mes candidatures</h2>
        {loadingMine ? (
          <Skeleton className="h-20 rounded-xl" />
        ) : !mine?.length ? (
          <EmptyState icon="📝" title="Aucune candidature" description="Vos candidatures et leur avancement s'afficheront ici." />
        ) : (
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-[10px] font-mono uppercase text-muted-foreground">
                <tr><th className="text-left p-3">Appel</th><th className="text-left p-3">Entreprise</th><th className="text-left p-3">Envoyée le</th><th className="text-left p-3">Étape</th></tr>
              </thead>
              <tbody>
                {mine.map(a => (
                  <tr key={a.id} className="border-t border-border">
                    <td className="p-3 text-foreground">{a.project_name ?? "—"}</td>
                    <td className="p-3 text-muted-foreground">{a.startup_name ?? "—"}</td>
                    <td className="p-3 text-muted-foreground">{fmtDate(a.submitted_at)}</td>
                    <td className="p-3"><Pill color={statusColor(a.status)}>{statusLabel(a.status)}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Candidater — {target?.name}</DialogTitle></DialogHeader>
          {!myStartups?.length ? (
            <p className="text-sm text-muted-foreground">
              Créez d'abord la fiche de votre entreprise dans le module Entreprises : la candidature y est rattachée.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Entreprise candidate *</Label>
                <select value={startupId} onChange={e => setStartupId(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-input bg-secondary px-3 py-2 text-sm text-foreground">
                  <option value="">— Choisir —</option>
                  {myStartups.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <Label>Motivation</Label>
                <Textarea value={motivation} onChange={e => setMotivation(e.target.value)} rows={4}
                  placeholder="Pourquoi ce programme, ce que vous en attendez, où en est votre activité…" />
              </div>
            </div>
          )}
          <DialogFooter>
            <GhButton variant="ghost" onClick={() => setTarget(null)}>Annuler</GhButton>
            <GhButton variant="primary" disabled={!startupId || apply.isPending} onClick={() => apply.mutate()}>
              {apply.isPending ? "Envoi…" : "Envoyer ma candidature"}
            </GhButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
