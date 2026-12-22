import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const ROLE_FR: Record<string, string> = {
  super_admin: "Administrateur", coordinator: "Coordinateur", staff: "Staff",
  project_manager: "Chef de projet", mentor: "Mentor", consultant_coach: "Coach",
  consultant_expert: "Expert", entrepreneur: "Entreprise", funder: "Bailleur",
  investor: "Investisseur", evaluator: "Évaluateur",
};

type Contact = { user_id: string; full_name: string; role_label: string | null };

/** Démarre (ou rouvre) une conversation directe avec un contact autorisé. */
export default function NewDirectMessageDialog({ open, onOpenChange, onOpened }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onOpened: (channelId: string) => void;
}) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const { data: contacts = [], isLoading } = useQuery({
    queryKey: ["dm-contacts"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_dm_contacts" as never);
      if (error) throw error;
      return (data ?? []) as unknown as Contact[];
    },
  });
  const filtered = useMemo(
    () => contacts.filter((c) => c.full_name.toLowerCase().includes(q.trim().toLowerCase())),
    [contacts, q],
  );

  const start = async (c: Contact) => {
    setBusy(c.user_id);
    const { data, error } = await supabase.rpc("open_direct_channel" as never, { _other: c.user_id } as never);
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["channels"] });
    onOpenChange(false);
    setQ("");
    onOpened(data as unknown as string);
  };

  const roles = (label: string | null) =>
    (label ?? "").split(",").filter(Boolean).map((r) => ROLE_FR[r]).filter(Boolean).slice(0, 2).join(" · ");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border max-w-md">
        <DialogHeader><DialogTitle className="text-foreground">Nouveau message direct</DialogTitle></DialogHeader>
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un contact…" />
        <div className="max-h-72 overflow-y-auto -mx-1">
          {isLoading && <div className="text-[12px] text-muted-foreground px-2 py-3">Chargement…</div>}
          {!isLoading && filtered.length === 0 && (
            <div className="text-[12px] text-muted-foreground px-2 py-3">Aucun contact joignable.</div>
          )}
          {filtered.map((c) => (
            <button key={c.user_id} type="button" disabled={busy !== null} onClick={() => start(c)}
              className="w-full flex items-center justify-between gap-2 px-2 py-2 rounded-md text-left hover:bg-secondary disabled:opacity-60">
              <span className="text-[13px] text-foreground truncate">{c.full_name}</span>
              <span className="text-[10px] text-muted-foreground flex-shrink-0">{busy === c.user_id ? "Ouverture…" : roles(c.role_label)}</span>
            </button>
          ))}
        </div>
        <p className="text-[10px] text-muted-foreground">
          Vous pouvez écrire à l'équipe du programme et aux mentors ou entreprises avec qui vous êtes apparié.
        </p>
      </DialogContent>
    </Dialog>
  );
}
