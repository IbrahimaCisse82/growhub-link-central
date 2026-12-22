import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import GhButton from "@/components/shared/GhButton";

type Person = { user_id: string; full_name: string | null; email: string | null };
const selectCls = "flex h-10 w-full rounded-lg border border-input bg-secondary px-3 py-2 text-sm text-foreground";

/**
 * Affectation d'une candidature par la coordination : appel (projet), round en cours et
 * évaluateur (mentor ou évaluateur de la plateforme). L'évaluateur voit ensuite la candidature
 * dans son module Candidatures et la note.
 */
export default function AssignApplicationDialog({ application, projects, rounds }: {
  application: { id: string; project_id?: string | null; current_round_id?: string | null; evaluator_id?: string | null };
  projects: { id: string; name: string }[];
  rounds: { id: string; name: string; round_number: number; project_id: string | null }[];
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState(application.project_id ?? "");
  const [roundId, setRoundId] = useState(application.current_round_id ?? "");
  const [evaluatorId, setEvaluatorId] = useState(application.evaluator_id ?? "");

  const { data: people } = useQuery({
    queryKey: ["assignable-evaluators"],
    enabled: open,
    queryFn: async () => {
      const [m, e] = await Promise.all([
        supabase.rpc("list_assignable_users" as never, { _role: "mentor" } as never),
        supabase.rpc("list_assignable_users" as never, { _role: "evaluator" } as never),
      ]);
      const all = [...((m.data ?? []) as Person[]), ...((e.data ?? []) as Person[])];
      return all.filter((p, i) => all.findIndex((x) => x.user_id === p.user_id) === i);
    },
  });

  const roundsForProject = rounds.filter((r) => !r.project_id || !projectId || r.project_id === projectId);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("applications").update({
        project_id: projectId || null,
        current_round_id: roundId || null,
        evaluator_id: evaluatorId || null,
      } as never).eq("id", application.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["applications"] });
      toast.success("Candidature affectée");
      setOpen(false);
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><GhButton variant="ghost">👤 Affecter</GhButton></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Affecter la candidature</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Appel / projet</Label>
            <select className={selectCls} value={projectId} onChange={(e) => { setProjectId(e.target.value); setRoundId(""); }}>
              <option value="">— Aucun —</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Round en cours</Label>
            <select className={selectCls} value={roundId} onChange={(e) => setRoundId(e.target.value)}>
              <option value="">— Aucun —</option>
              {roundsForProject.map((r) => <option key={r.id} value={r.id}>R{r.round_number} · {r.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Évaluateur</Label>
            <select className={selectCls} value={evaluatorId} onChange={(e) => setEvaluatorId(e.target.value)}>
              <option value="">— Aucun —</option>
              {(people ?? []).map((p) => <option key={p.user_id} value={p.user_id}>{p.full_name ?? p.email}</option>)}
            </select>
          </div>
        </div>
        <DialogFooter>
          <GhButton variant="ghost" onClick={() => setOpen(false)}>Annuler</GhButton>
          <GhButton variant="primary" disabled={save.isPending} onClick={() => save.mutate()}>Enregistrer</GhButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
