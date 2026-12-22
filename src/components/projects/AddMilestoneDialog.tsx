import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useProjects } from "@/hooks/useProjects";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import GhButton from "@/components/shared/GhButton";
import { friendlyError } from "@/lib/friendlyError";

/** Ajout rapide d'un jalon sur un projet accessible (chef de projet affecté, coordination). */
export default function AddMilestoneDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const { data: projects } = useProjects();
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");

  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("milestones").insert({
        project_id: projectId, title: title.trim(), due_date: dueDate || null, description: description.trim() || null,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["milestones"] });
      toast.success("Jalon ajouté");
      setTitle(""); setDueDate(""); setDescription(""); onOpenChange(false);
    },
    onError: (e) => toast.error(friendlyError(e)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Nouveau jalon</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Projet *</Label>
            <select value={projectId} onChange={e => setProjectId(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-secondary px-3 py-2 text-sm text-foreground">
              <option value="">— Choisir —</option>
              {(projects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5"><Label>Intitulé *</Label><Input value={title} onChange={e => setTitle(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Échéance</Label><Input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Description</Label><Textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} /></div>
        </div>
        <DialogFooter>
          <GhButton variant="ghost" onClick={() => onOpenChange(false)}>Annuler</GhButton>
          <GhButton variant="primary" disabled={!projectId || !title.trim() || add.isPending} onClick={() => add.mutate()}>Ajouter le jalon</GhButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
