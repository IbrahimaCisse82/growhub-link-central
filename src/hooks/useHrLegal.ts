import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { echeancier, type HrAdvanceRow, type MotifSortie } from "@/lib/hrLegal";

// ─── Sorties et solde de tout compte ─────────────────────────────────────────
export interface HrExit {
  id?: string;
  employee_id: string;
  date_sortie: string;
  motif: MotifSortie;
  jours_dernier_mois: number;
  dernier_mois_paye: boolean;
  jours_conges_restants: number;
  montants: Record<string, number>;
  net_a_payer: number;
  notes?: string | null;
  created_at?: string;
}

export function useHrExits(enabled = true) {
  const qc = useQueryClient();
  const { data: exits = [], isLoading } = useQuery({
    queryKey: ["hr_exits"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("hr_exits" as any).select("*").order("date_sortie", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as HrExit[];
    },
  });
  /** Enregistre la sortie et archive la fiche (elle sort des calculs mais reste dans l'historique). */
  const record = useMutation({
    mutationFn: async ({ exit, archiver }: { exit: HrExit; archiver: boolean }) => {
      const { error } = await supabase.from("hr_exits" as any).insert(exit as any);
      if (error) throw error;
      if (archiver) {
        const { error: e2 } = await supabase.from("hr_employees").update({ is_active: false, archived_at: new Date().toISOString() } as any).eq("id", exit.employee_id);
        if (e2) throw e2;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr_exits"] });
      qc.invalidateQueries({ queryKey: ["hr_employees"] });
    },
  });
  return { exits, isLoading, record };
}

// ─── Avances et prêts ────────────────────────────────────────────────────────
export function useHrAdvances(enabled = true) {
  const qc = useQueryClient();
  const key = ["hr_advances"];
  const { data: advances = [], isLoading } = useQuery({
    queryKey: key,
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("hr_advances" as any).select("*, hr_advance_installments(*)").order("date_octroi", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as HrAdvanceRow[];
    },
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: key });

  const create = useMutation({
    mutationFn: async (a: { employee_id: string; type: "avance" | "pret"; montant: number; date_octroi: string; nb_mensualites: number; motif?: string }) => {
      const { data, error } = await supabase.from("hr_advances" as any).insert(a as any).select("id").single();
      if (error || !data) throw error ?? new Error("Création impossible");
      const id = (data as any).id as string;
      const rows = echeancier(a.montant, a.nb_mensualites, a.date_octroi).map(e => ({ ...e, advance_id: id }));
      const { error: e2 } = await supabase.from("hr_advance_installments" as any).insert(rows as any);
      if (e2) {
        await supabase.from("hr_advances" as any).delete().eq("id", id); // pas d'avance sans échéancier
        throw e2;
      }
    },
    onSuccess: invalidate,
  });

  const cancel = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("hr_advances" as any).update({ statut: "annule" } as any).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  /** Clôture du mois : les échéances retenues passent « payées » ; une avance entièrement remboursée devient « soldée ». */
  const solderMois = useMutation({
    mutationFn: async ({ mois, annee }: { mois: number; annee: number }) => {
      const enCours = advances.filter(a => a.statut === "en_cours");
      const ids = enCours.flatMap(a => (a.hr_advance_installments ?? []).filter(e => e.mois === mois && e.annee === annee && e.statut === "en_attente").map(e => e.id));
      if (ids.length) {
        const { error } = await supabase.from("hr_advance_installments" as any).update({ statut: "paye" } as any).in("id", ids);
        if (error) throw error;
      }
      const soldees = enCours.filter(a => (a.hr_advance_installments ?? []).every(e => e.statut === "paye" || ids.includes(e.id))).map(a => a.id);
      if (soldees.length) {
        const { error } = await supabase.from("hr_advances" as any).update({ statut: "solde" } as any).in("id", soldees);
        if (error) throw error;
      }
      return ids.length;
    },
    onSuccess: invalidate,
  });

  return { advances, isLoading, create, cancel, solderMois };
}

// ─── Journal d'émission des documents RH ─────────────────────────────────────
export type HrDocumentType = "attestation_travail" | "attestation_salaire" | "attestation_presence" | "solde_tout_compte" | "contrat";
export interface HrDocumentLog { id: string; employee_id: string; type: HrDocumentType; format: "pdf" | "word"; reference_id?: string | null; created_at: string }

export function useHrDocumentsLog(enabled = true) {
  const qc = useQueryClient();
  const { data: logs = [] } = useQuery({
    queryKey: ["hr_documents_log"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("hr_documents_log" as any).select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as unknown as HrDocumentLog[];
    },
  });
  const log = useMutation({
    mutationFn: async (d: { employee_id: string; type: HrDocumentType; format: "pdf" | "word"; reference_id?: string | null }) => {
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase.from("hr_documents_log" as any).insert({ ...d, generated_by: user?.id } as any);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hr_documents_log"] }),
  });
  return { logs, log };
}
