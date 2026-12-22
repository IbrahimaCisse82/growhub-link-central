import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import GhButton from "@/components/shared/GhButton";
import Pill from "@/components/shared/Pill";

const TEAM_ROLES = [
  { value: "project_manager", label: "Chef de projet", color: "blue" as const },
  { value: "funder", label: "Bailleur", color: "purple" as const },
];
const roleMeta = (r: string) => TEAM_ROLES.find(t => t.value === r) ?? { value: r, label: r, color: "gray" as const };

type Assignment = { id: string; user_id: string; role: string; granted_at: string | null };
type Candidate = { user_id: string; full_name: string | null; email: string | null };

/** Affectations au projet (chef de projet, bailleur) — gérées par l'administration et la coordination. */
export default function ProjectTeamCard({ projectId }: { projectId: string }) {
  const { user, isAdmin, roles } = useAuth();
  const canManage = isAdmin || roles.includes("coordinator");
  const qc = useQueryClient();
  const [role, setRole] = useState("project_manager");
  const [userId, setUserId] = useState("");

  const { data: team } = useQuery({
    queryKey: ["project-team", projectId],
    enabled: canManage,
    queryFn: async () => {
      const { data, error } = await supabase.from("role_assignments" as any)
        .select("id, user_id, role, granted_at").eq("scope_type", "project").eq("scope_id", projectId).order("granted_at");
      if (error) throw error;
      return (data ?? []) as unknown as Assignment[];
    },
  });

  const { data: names } = useQuery({
    queryKey: ["project-team-names", (team ?? []).map(t => t.user_id).join(",")],
    enabled: !!team?.length,
    queryFn: async () => {
      const { data } = await supabase.from("profiles_safe" as any).select("user_id, full_name").in("user_id", team!.map(t => t.user_id));
      return Object.fromEntries(((data ?? []) as any[]).map(p => [p.user_id, p.full_name])) as Record<string, string>;
    },
  });

  const { data: candidates } = useQuery({
    queryKey: ["assignable-users", role],
    enabled: canManage,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_assignable_users" as any, { _role: role });
      if (error) throw error;
      return (data ?? []) as Candidate[];
    },
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["project-team", projectId] });

  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("role_assignments" as any).insert({
        user_id: userId, role, scope_type: "project", scope_id: projectId, granted_by: user!.id,
      });
      if (error) throw error;
    },
    onSuccess: () => { invalidate(); setUserId(""); toast.success(`${roleMeta(role).label} affecté au projet`); },
    onError: (e) => toast.error((e as Error).message.includes("duplicate") ? "Déjà affecté à ce projet" : (e as Error).message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("role_assignments" as any).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { invalidate(); toast.success("Affectation retirée"); },
    onError: (e) => toast.error((e as Error).message),
  });

  if (!canManage) return null;
  const assigned = new Set((team ?? []).filter(t => t.role === role).map(t => t.user_id));

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <div>
        <div className="font-semibold text-sm text-foreground">Équipe du projet</div>
        <div className="text-xs text-muted-foreground">Le chef de projet affecté pilote le projet ; le bailleur affecté le suit en lecture.</div>
      </div>
      {!team?.length ? (
        <div className="text-xs text-muted-foreground">Personne n'est encore affecté à ce projet.</div>
      ) : (
        <ul className="divide-y divide-border">
          {team.map(t => (
            <li key={t.id} className="flex items-center justify-between py-2 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Pill color={roleMeta(t.role).color}>{roleMeta(t.role).label}</Pill>
                <span className="text-sm text-foreground truncate">{names?.[t.user_id] ?? "Utilisateur"}</span>
              </div>
              <GhButton size="sm" variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate(t.id)}>Retirer</GhButton>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2 pt-1">
        <select aria-label="Rôle" value={role} onChange={e => { setRole(e.target.value); setUserId(""); }}
          className="h-9 rounded-lg border border-input bg-secondary px-2 text-sm text-foreground">
          {TEAM_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
        <select aria-label="Personne" value={userId} onChange={e => setUserId(e.target.value)}
          className="h-9 flex-1 min-w-[180px] rounded-lg border border-input bg-secondary px-2 text-sm text-foreground">
          <option value="">— Choisir une personne —</option>
          {(candidates ?? []).filter(c => !assigned.has(c.user_id)).map(c => (
            <option key={c.user_id} value={c.user_id}>{c.full_name ?? c.email}</option>
          ))}
        </select>
        <GhButton size="sm" variant="primary" disabled={!userId || add.isPending} onClick={() => add.mutate()}>Affecter</GhButton>
      </div>
    </div>
  );
}
