import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { EvaluationQuestion, FunnelSchema } from "@/lib/funnel";

export interface FunnelMessage { enabled?: boolean; subject: string; body: string }
export interface ApplicationFunnel {
  id: string;
  project_id: string;
  title: string;
  slug: string;
  description: string | null;
  thesis: string | null;
  form_schema: FunnelSchema;
  status: "draft" | "published" | "closed";
  opens_at: string | null;
  closes_at: string | null;
  allow_reapply: boolean;
  reapply_after_days: number | null;
  notifications_enabled: boolean;
  /** Envoi automatique de la file (tâche planifiée toutes les 5 minutes), sinon envoi manuel. */
  auto_send?: boolean;
  messages: Record<string, FunnelMessage>;
  public_base_url?: string | null;
  created_at: string;
  updated_at: string;
}
export interface FunnelStats {
  views: number; starts: number; submitted: number; pending: number; converted: number; accepted: number; rejected: number;
  rounds: { id: string; round_number: number; name: string; count: number; evaluations: number }[];
  sources?: { source: string; views: number; submitted: number; converted: number; accepted: number }[];
}
export interface ApplicationEmailJob { id: string; kind: string; recipient_email: string; subject: string; body: string; status: string; created_at: string; sent_at: string | null; error: string | null; opened_at?: string | null; open_count?: number }

const db = supabase as any;

export function useFunnels() {
  return useQuery({
    queryKey: ["application-funnels"],
    queryFn: async () => {
      const { data, error } = await db.from("application_funnels").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ApplicationFunnel[];
    },
  });
}

export function useSaveFunnel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (f: Partial<ApplicationFunnel>) => {
      const { id, created_at: _c, updated_at: _u, ...patch } = f;
      if (id) {
        const { data, error } = await db.from("application_funnels").update(patch).eq("id", id).select().single();
        if (error) throw error;
        return data as ApplicationFunnel;
      }
      const { data, error } = await db.from("application_funnels").insert(patch).select().single();
      if (error) throw error;
      return data as ApplicationFunnel;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["application-funnels"] }),
  });
}

export function useFunnelStats(funnelId?: string) {
  return useQuery({
    queryKey: ["funnel-stats", funnelId],
    enabled: !!funnelId,
    queryFn: async () => {
      const { data, error } = await db.rpc("funnel_stats", { _funnel: funnelId });
      if (error) throw error;
      return data as FunnelStats;
    },
  });
}

export function useFunnelEmailJobs(funnelId?: string) {
  const qc = useQueryClient();
  const key = ["funnel-email-jobs", funnelId];
  const jobs = useQuery({
    queryKey: key,
    enabled: !!funnelId,
    queryFn: async () => {
      const { data, error } = await db.from("application_email_jobs").select("id, kind, recipient_email, subject, body, status, created_at, sent_at, error, opened_at, open_count")
        .eq("funnel_id", funnelId).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as ApplicationEmailJob[];
    },
  });
  const cancel = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("application_email_jobs").update({ status: "cancelled" }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  /** Envoi réel des e-mails en attente (action manuelle d'un coordinateur). */
  const dispatch = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("dispatch-application-emails", { body: { funnel_id: funnelId } });
      if (error) throw error;
      return data as { sent: number; failed: number; processed: number };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  return { jobs, cancel, dispatch };
}

export interface RoundRow {
  id: string; project_id: string | null; round_number: number; name: string; round_type: string; is_active: boolean;
  peer_visibility: boolean; pass_threshold: number | null; instructions: string | null;
  /** Formulaire complémentaire demandé au candidat quand il entre dans ce tour */
  extra_form: FunnelSchema | null;
  /** Questions ouvertes posées aux évaluateurs de ce tour */
  evaluation_questions: EvaluationQuestion[];
}

/** Tours d'un appel (projectId) ou tours communs sans projet (projectId = null). */
export function useProjectRounds(projectId?: string | null) {
  return useQuery({
    queryKey: ["application-rounds", "project", projectId ?? "communs"],
    enabled: projectId !== undefined,
    queryFn: async () => {
      let q = db.from("application_rounds").select("*");
      q = projectId ? q.eq("project_id", projectId) : q.is("project_id", null);
      const { data, error } = await q.order("round_number");
      if (error) throw error;
      return (data ?? []) as RoundRow[];
    },
  });
}

export function useRoundEvaluators(roundIds: string[]) {
  const qc = useQueryClient();
  const key = ["round-evaluators", roundIds.join(",")];
  const list = useQuery({
    queryKey: key,
    enabled: roundIds.length > 0,
    queryFn: async () => {
      const { data, error } = await db.from("application_round_evaluators").select("id, round_id, user_id").in("round_id", roundIds);
      if (error) throw error;
      return (data ?? []) as { id: string; round_id: string; user_id: string }[];
    },
  });
  const add = useMutation({
    mutationFn: async ({ round_id, user_id }: { round_id: string; user_id: string }) => {
      const { error } = await db.from("application_round_evaluators").insert({ round_id, user_id });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("application_round_evaluators").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  return { list, add, remove };
}

export function useUpdateRound() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<RoundRow> }) => {
      const { error } = await db.from("application_rounds").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["application-rounds"] }),
  });
}

export function useCreateRound() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ project_id, name, round_type, round_number }: { project_id: string | null; name: string; round_type: string; round_number: number }) => {
      const { error } = await db.from("application_rounds").insert({ project_id, name, round_type, round_number, is_active: true });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["application-rounds"] }),
  });
}
