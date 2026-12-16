import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import GhCard from "@/components/shared/GhCard";
import GhButton from "@/components/shared/GhButton";
import { stageLabel } from "@/lib/statusLabels";

/**
 * Candidatures déposées via le formulaire public (/postuler), en attente de traitement.
 * « Retenir » crée la fiche entreprise et la candidature (étape « Reçue ») ; « Refuser » clôt la demande.
 */
export default function PublicApplicationsInbox() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ["public-applications", "pending"],
    queryFn: async () => {
      const { data, error } = await supabase.from("public_applications")
        .select("id, full_name, email, phone, startup_name, sector, stage, pitch, created_at, projects(name)")
        .eq("status", "pending").order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const convert = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("convert_public_application" as never, { _id: id } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      for (const k of ["public-applications", "applications", "applications-pipeline", "startups"]) qc.invalidateQueries({ queryKey: [k] });
      toast({ title: "Candidature retenue", description: "Fiche entreprise et candidature créées (étape « Reçue »)." });
    },
    onError: (e: Error) => toast({ title: "Impossible de retenir la candidature", description: e.message, variant: "destructive" }),
  });

  const reject = useMutation({
    mutationFn: async (id: string) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase.from("public_applications")
        .update({ status: "rejected", reviewed_by: auth.user?.id ?? null, reviewed_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["public-applications"] }); toast({ title: "Candidature refusée" }); },
  });

  if (data.length === 0) return null;

  return (
    <GhCard title="Reçues via le formulaire public" badge={String(data.length)}>
      <div className="divide-y divide-border">
        {data.map((a) => (
          <div key={a.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-foreground">{a.startup_name}</div>
              <div className="text-xs text-muted-foreground">
                {a.full_name} · {a.email}{a.phone ? ` · ${a.phone}` : ""}
              </div>
              <div className="text-xs text-muted-foreground mt-0.5">
                {[a.sector, a.stage ? stageLabel(a.stage) : null, (a.projects as { name: string } | null)?.name].filter(Boolean).join(" · ")}
                {" · déposée le "}{new Date(a.created_at).toLocaleDateString("fr-FR")}
              </div>
              {a.pitch && <p className="text-xs text-foreground mt-1 max-w-2xl">{a.pitch}</p>}
            </div>
            <div className="flex gap-2 shrink-0">
              <GhButton variant="primary" disabled={convert.isPending} onClick={() => convert.mutate(a.id)}>Retenir</GhButton>
              <GhButton variant="ghost" disabled={reject.isPending} onClick={() => reject.mutate(a.id)}>Refuser</GhButton>
            </div>
          </div>
        ))}
      </div>
    </GhCard>
  );
}
