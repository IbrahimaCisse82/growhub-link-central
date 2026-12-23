import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarCheck2, RefreshCw, Unplug } from "lucide-react";
import GhButton from "@/components/shared/GhButton";
import { supabase } from "@/integrations/supabase/client";

type Fournisseur = "google" | "microsoft";
interface Connexion { provider: Fournisseur; account_email: string | null; status: string; last_sync_at: string | null; last_error: string | null; nb_elements: number }

const NOMS: Record<Fournisseur, string> = { google: "Google Agenda", microsoft: "Outlook / Microsoft 365" };
const MESSAGES_RETOUR: Record<string, [string, boolean]> = {
  connecte: ["Agenda connecté : vos éléments GROW HUB y sont ajoutés.", true],
  refuse: ["Connexion annulée : l'accès à l'agenda n'a pas été accordé.", false],
  non_configure: ["Ce fournisseur n'est pas encore configuré sur la plateforme.", false],
  sans_acces_hors_ligne: ["Le fournisseur n'a pas accordé l'accès permanent : retirez GROW HUB de votre compte puis reconnectez.", false],
  erreur: ["La connexion de l'agenda a échoué. Réessayez dans quelques minutes.", false],
};

const appeler = async (corps: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke("calendar-sync", { body: corps });
  if (error) {
    // Le corps de la réponse d'erreur porte le motif (ex. « non_configure »)
    const ctx = (error as { context?: Response }).context;
    const detail = ctx ? await ctx.json().catch(() => null) : null;
    throw new Error(detail?.error ?? error.message);
  }
  return data;
};

/** Synchronisation dans les deux sens avec Google Agenda et Outlook (connexion du compte). */
export default function CalendarSyncCard() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [occupe, setOccupe] = useState<string | null>(null);
  const [aDeconnecter, setADeconnecter] = useState<Fournisseur | null>(null);

  const { data: config } = useQuery({ queryKey: ["calendar-sync-config"], queryFn: () => appeler({ action: "config" }) as Promise<{ fournisseurs: Fournisseur[] }>, staleTime: 600_000 });
  const { data: connexions = [] } = useQuery({
    queryKey: ["calendar-connections"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("my_calendar_connections");
      if (error) throw error;
      return (data ?? []) as Connexion[];
    },
  });
  const { data: occupes = [] } = useQuery({
    queryKey: ["calendar-busy"],
    enabled: connexions.length > 0,
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      const debut = new Date(); const fin = new Date(Date.now() + 7 * 86_400_000);
      const { data, error } = await (supabase as any).rpc("external_busy_slots", { _user: user!.id, _from: debut.toISOString(), _to: fin.toISOString() });
      if (error) throw error;
      return (data ?? []) as { starts_at: string; ends_at: string }[];
    },
  });

  // Message au retour de Google / Microsoft (?agenda=…)
  useEffect(() => {
    const etat = params.get("agenda");
    if (!etat) return;
    const [texte, ok] = MESSAGES_RETOUR[etat] ?? [`Connexion de l'agenda : ${etat}`, false];
    if (ok) toast.success(texte); else toast.error(texte);
    params.delete("agenda"); setParams(params, { replace: true });
    qc.invalidateQueries({ queryKey: ["calendar-connections"] });
  }, [params, setParams, qc]);

  const rafraichir = () => { qc.invalidateQueries({ queryKey: ["calendar-connections"] }); qc.invalidateQueries({ queryKey: ["calendar-busy"] }); };

  const connecter = async (p: Fournisseur) => {
    setOccupe(p);
    try {
      const r = await appeler({ action: "start", provider: p, return_to: window.location.href.split("?")[0] }) as { url: string };
      window.location.assign(r.url);
    } catch (e) {
      setOccupe(null);
      toast.error(e instanceof Error && e.message === "non_configure" ? `${NOMS[p]} n'est pas encore configuré sur la plateforme (voir docs/integrations/agendas.md).` : (e as Error).message);
    }
  };
  const synchroniser = async () => {
    setOccupe("sync");
    try {
      const r = await appeler({ action: "sync" }) as { resultats: { provider: Fournisseur; ok: boolean; crees: number; modifies: number; retires: number; erreur?: string }[] };
      for (const x of r.resultats) {
        if (x.ok) toast.success(`${NOMS[x.provider]} : ${x.crees} ajouté(s), ${x.modifies} modifié(s), ${x.retires} retiré(s)`);
        else toast.error(`${NOMS[x.provider]} : ${x.erreur === "acces_revoque" ? "accès retiré, reconnectez l'agenda" : x.erreur}`);
      }
    } catch (e) { toast.error((e as Error).message); }
    setOccupe(null); rafraichir();
  };
  const deconnecter = async (p: Fournisseur) => {
    setADeconnecter(null); setOccupe(p);
    try { await appeler({ action: "disconnect", provider: p }); toast.success(`${NOMS[p]} déconnecté`); } catch (e) { toast.error((e as Error).message); }
    setOccupe(null); rafraichir();
  };

  const disponibles = config?.fournisseurs ?? [];
  const heure = (iso: string) => new Date(iso).toLocaleString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground"><CalendarCheck2 size={16} /> Synchronisation automatique (deux sens)</div>
      <p className="text-[12px] text-muted-foreground">
        Connectez votre compte : GROW HUB ajoute, modifie et retire vos rendez-vous dans un agenda « GROW HUB » à part (toutes les 15 minutes),
        et récupère vos créneaux occupés (heures seulement, sans les titres) pour éviter les conflits lors des planifications.
        Si vous supprimez un élément dans votre agenda, il n'est pas recréé.
      </p>
      <div className="space-y-2">
        {(["google", "microsoft"] as Fournisseur[]).map((p) => {
          const c = connexions.find((x) => x.provider === p);
          const configure = disponibles.includes(p);
          return (
            <div key={p} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2">
              <div className="flex-1 min-w-[180px]">
                <div className="text-[13px] font-medium">{NOMS[p]}</div>
                {c ? (
                  <div className="text-[11px] text-muted-foreground">
                    {c.account_email ?? "compte connecté"} · {c.nb_elements} élément(s)
                    {c.last_sync_at && <> · synchronisé le {new Date(c.last_sync_at).toLocaleString("fr-FR")}</>}
                    {c.status !== "active" && <span className="block text-destructive">{c.last_error ?? "Erreur de synchronisation"}</span>}
                  </div>
                ) : (
                  <div className="text-[11px] text-muted-foreground">{configure ? "Non connecté" : "Pas encore configuré sur la plateforme"}</div>
                )}
              </div>
              {c ? (
                aDeconnecter === p ? (
                  <>
                    <span className="text-[11px] text-muted-foreground">L'agenda « GROW HUB » sera retiré de ce compte.</span>
                    <GhButton size="sm" variant="secondary" onClick={() => deconnecter(p)} disabled={!!occupe}>Confirmer</GhButton>
                    <GhButton size="sm" variant="ghost" onClick={() => setADeconnecter(null)}>Annuler</GhButton>
                  </>
                ) : (
                  <>
                    {c.status === "revoque" && <GhButton size="sm" onClick={() => connecter(p)} disabled={!!occupe || !configure}>Reconnecter</GhButton>}
                    <GhButton size="sm" variant="ghost" onClick={() => setADeconnecter(p)} disabled={!!occupe}><Unplug size={13} className="mr-1" />Déconnecter</GhButton>
                  </>
                )
              ) : (
                <GhButton size="sm" onClick={() => connecter(p)} disabled={!!occupe || !configure}>{occupe === p ? "Ouverture…" : "Connecter"}</GhButton>
              )}
            </div>
          );
        })}
      </div>
      {connexions.length > 0 && (
        <>
          <GhButton size="sm" variant="ghost" onClick={synchroniser} disabled={!!occupe}><RefreshCw size={13} className="mr-1" />{occupe === "sync" ? "Synchronisation…" : "Synchroniser maintenant"}</GhButton>
          <div className="text-[12px]">
            <div className="font-medium text-foreground mb-1">Créneaux occupés importés (7 prochains jours) : {occupes.length}</div>
            <ul className="text-[11px] text-muted-foreground space-y-0.5">
              {occupes.slice(0, 8).map((o) => <li key={o.starts_at}>{heure(o.starts_at)} → {new Date(o.ends_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</li>)}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
