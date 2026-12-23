import { useState } from "react";
import { toast } from "sonner";
import { CalendarDays, Copy, RefreshCw } from "lucide-react";
import GhButton from "@/components/shared/GhButton";
import { supabase } from "@/integrations/supabase/client";

/** Lien d'agenda par abonnement : entretiens, coachings, événements, tâches et jalons dans Google, Outlook ou Apple. */
export default function CalendarSubscriptionCard() {
  const [lien, setLien] = useState<string | null>(null);
  const [charge, setCharge] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const base = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/calendar-feed?t=`;

  const obtenir = async (regenerer = false) => {
    // Confirmation dans la page (les fenêtres natives confirm() sont bloquées par certains navigateurs)
    if (regenerer && !confirmer) { setConfirmer(true); return; }
    setConfirmer(false);
    setCharge(true);
    const { data, error } = await (supabase as any).rpc("my_calendar_token", { _regenerate: regenerer });
    setCharge(false);
    if (error || !data) { toast.error(error?.message ?? "Lien indisponible"); return; }
    setLien(base + data);
    if (regenerer) toast.success("Nouveau lien généré");
  };
  const copier = async () => { if (lien) { await navigator.clipboard.writeText(lien); toast.success("Lien copié"); } };

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground"><CalendarDays size={16} /> Mon agenda dans Google, Outlook ou Apple</div>
      <p className="text-[12px] text-muted-foreground">Vos entretiens de sélection, séances de coaching, événements, tâches et jalons apparaissent dans votre agenda habituel et se mettent à jour automatiquement (en général toutes les quelques heures, selon l'agenda).</p>
      {!lien ? (
        <GhButton size="sm" onClick={() => obtenir(false)} disabled={charge}>Obtenir mon lien d'agenda</GhButton>
      ) : (
        <>
          <div className="flex gap-2">
            <input readOnly value={lien} className="flex-1 rounded-lg border border-input bg-background px-2 py-1.5 text-[11px] font-mono" onFocus={e => e.target.select()} />
            <GhButton size="sm" onClick={copier}><Copy size={13} className="mr-1" />Copier</GhButton>
          </div>
          <ul className="text-[12px] text-muted-foreground list-disc pl-5 space-y-1">
            <li><b>Google Agenda</b> (sur ordinateur) : à gauche, « Autres agendas » › « + » › « À partir de l'URL », collez le lien.</li>
            <li><b>Outlook</b> : « Ajouter un calendrier » › « S'abonner à partir du web », collez le lien.</li>
            <li><b>iPhone / Apple Calendrier</b> : Réglages › Calendrier › Comptes › Ajouter un compte › Autre › « Ajouter un calendrier avec abonnement ».</li>
          </ul>
          <p className="text-[11px] text-amber-700">Ce lien est personnel : toute personne qui l'a peut voir vos rendez-vous. En cas de doute, régénérez-le.</p>
          <div className="flex flex-wrap items-center gap-2">
            <GhButton size="sm" variant={confirmer ? "secondary" : "ghost"} onClick={() => obtenir(true)} disabled={charge}><RefreshCw size={13} className="mr-1" />{confirmer ? "Confirmer : générer un nouveau lien" : "Régénérer le lien"}</GhButton>
            {confirmer && <><span className="text-[11px] text-muted-foreground">L'ancien lien cessera de fonctionner : il faudra le remplacer dans vos agendas.</span>
              <GhButton size="sm" variant="ghost" onClick={() => setConfirmer(false)}>Annuler</GhButton></>}
          </div>
        </>
      )}
    </div>
  );
}
