import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import GhButton from "@/components/shared/GhButton";
import { CheckCircle2, Circle } from "lucide-react";

type Course = { id: string; title: string; description?: string | null; duration_hours?: number | null };
type Enrollment = { id: string; course_id: string; progress: number | null; completed_at: string | null };

/** Vue apprenant d'un cours : inscription, unités, progression (l'éditeur reste à l'équipe). */
export default function CourseViewerDialog({ open, onOpenChange, course, enrollment }: {
  open: boolean; onOpenChange: (v: boolean) => void; course: Course | null; enrollment: Enrollment | undefined;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data: modules } = useQuery({
    queryKey: ["course-modules-view", course?.id],
    enabled: open && !!course,
    queryFn: async () => {
      const { data, error } = await supabase.from("course_modules")
        .select("id, title, content, duration_minutes, module_order").eq("course_id", course!.id).order("module_order");
      if (error) throw error;
      return data ?? [];
    },
  });

  const total = modules?.length ?? 0;
  const progress = Number(enrollment?.progress ?? 0);
  const doneCount = total ? Math.round((progress / 100) * total) : 0;
  const refresh = () => qc.invalidateQueries({ queryKey: ["my-enrollments"] });

  const enroll = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("course_enrollments").insert({ course_id: course!.id, user_id: user!.id, progress: 0 } as never);
      if (error) throw error;
    },
    onSuccess: () => { refresh(); toast.success("Inscription confirmée"); },
    onError: (e) => toast.error((e as Error).message),
  });

  const advance = useMutation({
    mutationFn: async () => {
      const nextDone = Math.min(doneCount + 1, total);
      const pct = total ? Math.round((nextDone / total) * 100) : 100;
      const { error } = await supabase.from("course_enrollments")
        .update({ progress: pct, completed_at: pct >= 100 ? new Date().toISOString() : null } as never).eq("id", enrollment!.id);
      if (error) throw error;
      return pct;
    },
    onSuccess: (pct) => { refresh(); toast.success(pct >= 100 ? "Cours terminé : certificat disponible" : "Unité terminée"); },
    onError: (e) => toast.error((e as Error).message),
  });

  if (!course) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{course.title}</DialogTitle></DialogHeader>
        {course.description && <p className="text-sm text-muted-foreground">{course.description}</p>}
        {enrollment && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground"><span>Progression</span><span>{progress}%</span></div>
            <div className="h-2 rounded-full bg-secondary overflow-hidden"><div className="h-full bg-primary" style={{ width: `${progress}%` }} /></div>
          </div>
        )}
        <ol className="space-y-2">
          {(modules ?? []).map((m, idx) => {
            const done = !!enrollment && idx < doneCount;
            return (
              <li key={m.id} className="border border-border rounded-lg p-3">
                <div className="flex items-center gap-2">
                  {done ? <CheckCircle2 size={16} className="text-primary shrink-0" /> : <Circle size={16} className="text-muted-foreground shrink-0" />}
                  <span className="text-sm font-medium text-foreground">{idx + 1}. {m.title}</span>
                  {m.duration_minutes ? <span className="ml-auto text-[11px] text-muted-foreground">{m.duration_minutes} min</span> : null}
                </div>
                {enrollment && idx === doneCount && m.content && (
                  <p className="text-xs text-muted-foreground mt-2 whitespace-pre-wrap">{m.content}</p>
                )}
              </li>
            );
          })}
          {total === 0 && <li className="text-sm text-muted-foreground">Ce cours n'a pas encore d'unité.</li>}
        </ol>
        <div className="flex justify-end gap-2 pt-2">
          {!enrollment ? (
            <GhButton variant="primary" disabled={enroll.isPending} onClick={() => enroll.mutate()}>S'inscrire au cours</GhButton>
          ) : enrollment.completed_at ? (
            <span className="text-sm text-primary font-medium">✓ Cours terminé</span>
          ) : (
            <GhButton variant="primary" disabled={advance.isPending || total === 0} onClick={() => advance.mutate()}>
              {doneCount + 1 >= total ? "Terminer le cours" : "Marquer l'unité comme terminée"}
            </GhButton>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
