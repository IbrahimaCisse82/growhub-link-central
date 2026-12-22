import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Ban } from "lucide-react";
import GhButton from "@/components/shared/GhButton";
import GhCard from "@/components/shared/GhCard";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useHrAdvances } from "@/hooks/useHrLegal";
import { capitalRestant, echeancier } from "@/lib/hrLegal";
import { fmtXOF, MOIS, type HrEmployee } from "@/lib/payroll";

const STATUT: Record<string, { label: string; cls: string }> = {
  en_cours: { label: "En cours", cls: "text-blue-700 border-blue-500/30" },
  solde: { label: "Soldé", cls: "text-emerald-700 border-emerald-500/30" },
  annule: { label: "Annulé", cls: "text-muted-foreground" },
};

/** Avances et prêts : l'échéance du mois est retenue sur le net et passe « payée » à la clôture (EF-60 à 63). */
export default function HrAdvancesPanel({ employees, canManage, mois, annee }: { employees: HrEmployee[]; canManage: boolean; mois: number; annee: number }) {
  const { advances, create, cancel } = useHrAdvances(canManage);
  const [f, setF] = useState({ employee_id: "", type: "avance" as "avance" | "pret", montant: 0, nb_mensualites: 1, date_octroi: new Date().toISOString().slice(0, 10), motif: "" });
  const empById = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);
  const apercu = f.montant > 0 && f.nb_mensualites > 0 ? echeancier(f.montant, f.nb_mensualites, f.date_octroi) : [];
  const parSalarie = useMemo(() => {
    const m = new Map<string, number>();
    advances.forEach(a => m.set(a.employee_id, (m.get(a.employee_id) ?? 0) + capitalRestant(a)));
    return [...m.entries()].filter(([, v]) => v > 0);
  }, [advances]);

  if (!canManage) return <GhCard title="Avances et prêts"><p className="text-sm text-muted-foreground">Réservé aux gestionnaires RH.</p></GhCard>;

  const enregistrer = async () => {
    if (!f.employee_id || !(f.montant > 0) || !(f.nb_mensualites >= 1)) { toast.error("Salarié, montant et nombre d'échéances requis"); return; }
    try {
      await create.mutateAsync({ ...f, motif: f.motif || undefined });
      toast.success(`${f.type === "pret" ? "Prêt" : "Avance"} enregistré(e) : ${f.nb_mensualites} échéance(s)`);
      setF(p => ({ ...p, montant: 0, nb_mensualites: 1, motif: "" }));
    } catch (e: any) { toast.error(e?.message ?? "Enregistrement impossible"); }
  };

  return (
    <div className="space-y-4">
      <GhCard title="Nouvelle avance ou nouveau prêt">
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <div className="col-span-2">
            <Label className="text-xs">Salarié</Label>
            <Select value={f.employee_id} onValueChange={v => setF(p => ({ ...p, employee_id: v }))}>
              <SelectTrigger className="h-8"><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
              <SelectContent>{employees.map(e => <SelectItem key={e.id} value={e.id!}>{e.prenom} {e.nom}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Type</Label>
            <Select value={f.type} onValueChange={v => setF(p => ({ ...p, type: v as "avance" | "pret" }))}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="avance">Avance</SelectItem><SelectItem value="pret">Prêt</SelectItem></SelectContent>
            </Select>
          </div>
          <div><Label className="text-xs">Montant (F)</Label><Input type="number" min={0} className="h-8" value={f.montant || ""} onChange={e => setF(p => ({ ...p, montant: Math.max(0, +e.target.value || 0) }))} /></div>
          <div><Label className="text-xs">Échéances</Label><Input type="number" min={1} max={120} className="h-8" value={f.nb_mensualites} onChange={e => setF(p => ({ ...p, nb_mensualites: Math.min(120, Math.max(1, Math.floor(+e.target.value || 1))) }))} /></div>
          <div><Label className="text-xs">Date d'octroi</Label><Input type="date" className="h-8" value={f.date_octroi} onChange={e => setF(p => ({ ...p, date_octroi: e.target.value }))} /></div>
          <div className="col-span-2 md:col-span-5"><Label className="text-xs">Motif</Label><Input className="h-8" value={f.motif} onChange={e => setF(p => ({ ...p, motif: e.target.value }))} /></div>
          <div className="flex items-end"><GhButton size="sm" onClick={enregistrer} disabled={create.isPending}><Plus size={14} className="mr-1" />Enregistrer</GhButton></div>
        </div>
        {apercu.length > 0 && (
          <p className="text-[11px] text-muted-foreground mt-2">
            Échéancier : {apercu.slice(0, 6).map(e => `${MOIS[e.mois].slice(0, 3)} ${e.annee} : ${fmtXOF(e.montant)} F`).join(" · ")}{apercu.length > 6 ? ` … (${apercu.length} échéances)` : ""}.
            Première échéance le mois suivant l'octroi, retenue sur le net (ni sur le brut ni sur les cotisations).
          </p>
        )}
      </GhCard>

      {parSalarie.length > 0 && (
        <GhCard title="Capital restant dû par salarié">
          <div className="flex flex-wrap gap-3 text-xs">{parSalarie.map(([id, v]) => { const e = empById.get(id); return <span key={id} className="rounded border px-2 py-1">{e ? `${e.prenom} ${e.nom}` : "—"} : <b>{fmtXOF(v)} F</b></span>; })}</div>
        </GhCard>
      )}

      <GhCard title={`Avances et prêts (${advances.length})`}>
        <table className="w-full text-xs">
          <thead className="bg-muted/40"><tr><th className="text-left p-2">Salarié</th><th className="text-left p-2">Type</th><th className="text-left p-2">Octroi</th><th className="text-right p-2">Montant</th><th className="text-right p-2">Échéance {MOIS[mois]}</th><th className="text-right p-2">Restant dû</th><th className="text-left p-2">Statut</th><th /></tr></thead>
          <tbody>
            {advances.length === 0 ? <tr><td colSpan={8} className="p-4 text-center text-muted-foreground">Aucune avance</td></tr> : advances.map(a => {
              const e = empById.get(a.employee_id);
              const duMois = (a.hr_advance_installments ?? []).filter(x => x.mois === mois && x.annee === annee).reduce((s, x) => s + Number(x.montant), 0);
              const aucunePayee = !(a.hr_advance_installments ?? []).some(x => x.statut === "paye");
              return (
                <tr key={a.id} className="border-t">
                  <td className="p-2">{e ? `${e.prenom} ${e.nom}` : "—"}</td>
                  <td className="p-2">{a.type === "pret" ? "Prêt" : "Avance"}{a.motif ? ` · ${a.motif}` : ""}</td>
                  <td className="p-2">{new Date(a.date_octroi).toLocaleDateString("fr-FR")}</td>
                  <td className="p-2 text-right">{fmtXOF(a.montant)}</td>
                  <td className="p-2 text-right">{duMois ? fmtXOF(duMois) : "—"}</td>
                  <td className="p-2 text-right font-semibold">{fmtXOF(capitalRestant(a))}</td>
                  <td className="p-2"><Badge variant="outline" className={STATUT[a.statut]?.cls}>{STATUT[a.statut]?.label}</Badge></td>
                  <td className="p-2 text-right">
                    {a.statut === "en_cours" && aucunePayee && (
                      <GhButton variant="ghost" size="sm" title="Annuler (aucune échéance retenue)" aria-label="Annuler l'avance" onClick={() => { if (confirm("Annuler cette avance ? Aucune échéance ne sera retenue.")) cancel.mutate(a.id, { onSuccess: () => toast.success("Avance annulée") }); }}><Ban size={14} /></GhButton>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </GhCard>
    </div>
  );
}
