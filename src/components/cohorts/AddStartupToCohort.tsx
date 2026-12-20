import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useStartups } from "@/hooks/useStartups";
import { useAuth } from "@/hooks/useAuth";
import GhButton from "@/components/shared/GhButton";

/** Ajoute une entreprise existante à la cohorte (une entreprise appartient à une seule cohorte). */
export default function AddStartupToCohort({ cohortId }: { cohortId: string }) {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const { data: startups } = useStartups();
  const [open, setOpen] = useState(false);
  const [startupId, setStartupId] = useState("");
  const candidates = (startups ?? []).filter((s) => s.cohort_id !== cohortId);

  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("startups").update({ cohort_id: cohortId }).eq("id", startupId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Entreprise ajoutée à la cohorte");
      setOpen(false); setStartupId("");
      qc.invalidateQueries({ queryKey: ["cohort-startups", cohortId] });
      qc.invalidateQueries({ queryKey: ["startups"] });
      qc.invalidateQueries({ queryKey: ["cohorts"] });
    },
    onError: (e: Error) => toast.error(`Ajout impossible : ${e.message}`),
  });

  if (!isAdmin) return null;
  if (!open) return <GhButton variant="secondary" onClick={() => setOpen(true)}>+ Ajouter une entreprise</GhButton>;
  return (
    <div className="flex items-center gap-2">
      <select value={startupId} onChange={(e) => setStartupId(e.target.value)} aria-label="Entreprise à ajouter"
        className="h-9 rounded-lg border border-input bg-surface-2 px-2 text-xs text-foreground max-w-[260px]">
        <option value="">Choisir une entreprise…</option>
        {candidates.map((s) => {
          const current = (s as { cohorts?: { name?: string } | null }).cohorts?.name;
          return <option key={s.id} value={s.id}>{s.name}{current ? ` (actuellement : ${current})` : ""}</option>;
        })}
      </select>
      <GhButton onClick={() => add.mutate()} disabled={!startupId || add.isPending}>Ajouter</GhButton>
      <GhButton variant="ghost" onClick={() => setOpen(false)}>Annuler</GhButton>
    </div>
  );
}
