import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { LogOut, FileText, FileBadge } from "lucide-react";
import GhButton from "@/components/shared/GhButton";
import GhCard from "@/components/shared/GhCard";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useHrLeaveRequests } from "@/hooks/useHrLeaves";
import { useHrExits, useHrDocumentsLog, type HrExit } from "@/hooks/useHrLegal";
import { useOrgSettings } from "@/hooks/useOrgSettings";
import { useHrPayrollRuns } from "@/hooks/useHrEmployees";
import HrDocumentPreview from "./HrDocumentPreview";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { certificatGrowHub, calculerSoldeToutCompte, montantsDepuisResultat, montantsDepuisSortie, soldeToutCompteGrowHub, MOTIFS_SORTIE, type MotifSortie } from "@/lib/hrLegal";
import { fmtXOF, type HrEmployee, type PayrollParams } from "@/lib/payroll";

const r = (n: number) => Math.round(n || 0);

/** Sorties de salariés et solde de tout compte (règles G-SenPaie : CCNI 2019 art. 70, 72, 75, 80). */
export default function HrExitsPanel({ employees, params, canManage }: { employees: HrEmployee[]; params: PayrollParams; canManage: boolean }) {
  const { exits, record } = useHrExits(canManage);
  const { leaves } = useHrLeaveRequests(useMemo(() => ({ status: "approved" as const }), []));
  const [empId, setEmpId] = useState("");
  const [dateSortie, setDateSortie] = useState(new Date().toISOString().slice(0, 10));
  const [motif, setMotif] = useState<MotifSortie>("demission");
  const [dernierMoisPaye, setDernierMoisPaye] = useState(false);
  const [archiver, setArchiver] = useState(true);
  // Confirmation dans l'application (les fenêtres natives confirm() sont bloquées par certains navigateurs)
  const [aConfirmer, setAConfirmer] = useState(false);
  // Paie du mois de sortie déjà validée ou clôturée : le salaire de ce mois est déjà payé (évite un double paiement)
  const { runs } = useHrPayrollRuns();
  const moisDejaPaye = useMemo(() => {
    const d = new Date(dateSortie);
    if (Number.isNaN(d.getTime())) return false;
    return (runs as any[]).some(r => r.mois === d.getMonth() && r.annee === d.getFullYear() && (r.status === "validated" || r.status === "closed"));
  }, [runs, dateSortie]);
  useEffect(() => { if (moisDejaPaye) setDernierMoisPaye(true); }, [moisDejaPaye]);
  const [notes, setNotes] = useState("");
  const { data: org } = useOrgSettings();
  const { log } = useHrDocumentsLog(canManage);
  const [doc, setDoc] = useState<{ titre: string; html: string; fichier: string; employee_id: string; type: "solde_tout_compte" | "attestation_travail"; reference_id?: string } | null>(null);

  const actifs = employees.filter(e => e.is_active !== false && !e.archived_at);
  const emp = employees.find(e => e.id === empId);
  const res = useMemo(() => emp && dateSortie ? calculerSoldeToutCompte(emp, params, leaves, dateSortie, motif, dernierMoisPaye) : null, [emp, params, leaves, dateSortie, motif, dernierMoisPaye]);
  const empById = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);

  const mat = (e: HrEmployee) => e.matricule.replace(/[^A-Za-z0-9_-]/g, "");
  const recuCalcule = () => {
    if (!emp || !res) return;
    setDoc({ titre: "Reçu pour solde de tout compte", html: soldeToutCompteGrowHub(emp, org, dateSortie, motif, montantsDepuisResultat(res)), fichier: `STC_${mat(emp)}`, employee_id: emp.id!, type: "solde_tout_compte" });
  };
  const recuEnregistre = (x: HrExit) => {
    const e = empById.get(x.employee_id);
    if (!e) return;
    setDoc({ titre: "Reçu pour solde de tout compte", html: soldeToutCompteGrowHub(e, org, x.date_sortie, x.motif, montantsDepuisSortie(x)), fichier: `STC_${mat(e)}`, employee_id: e.id!, type: "solde_tout_compte", reference_id: x.id });
  };
  const certificat = (e: HrEmployee, dateFin: string) => {
    const a = certificatGrowHub(e, org, dateFin);
    setDoc({ titre: "Certificat de travail", html: a.html, fichier: `certificat_travail_${mat(e)}`, employee_id: e.id!, type: "attestation_travail" });
  };

  if (!canManage) return <GhCard title="Sorties"><p className="text-sm text-muted-foreground">Réservé aux gestionnaires RH.</p></GhCard>;

  const enregistrer = async () => {
    if (!emp || !res) return;
    try {
      await record.mutateAsync({
        archiver,
        exit: {
          employee_id: emp.id!, date_sortie: dateSortie, motif, dernier_mois_paye: dernierMoisPaye,
          jours_dernier_mois: res.net.joursTravaillesDernierMois, jours_conges_restants: Math.max(0, res.solde.solde),
          montants: {
            salaire_prorata: r(res.net.salaireProrata), preavis_mois: res.stc.preavisMois, ind_preavis: r(res.stc.indPreavis),
            ind_conges: r(res.stc.indCongesNonPris), jours_conges: Math.max(0, res.stc.joursCongesAcquis - res.stc.joursCongesPris), ind_licenciement: r(res.stc.indLicenciement), brut_soumis: r(res.net.brutSoumis),
            ir: r(res.net.ir), trimf: r(res.net.trimf), ipres: r(res.net.ipres), ipm: r(res.net.ipm), total_retenues: r(res.net.totalRetenues),
            anciennete: res.stc.anciennete, salaire_reference: r(res.stc.salaireMoyenMensuel),
          },
          net_a_payer: res.net.netAPayer, notes: notes || null,
        },
      });
      toast.success(`Sortie enregistrée — net du solde de tout compte : ${fmtXOF(res.net.netAPayer)} F`);
      setEmpId(""); setNotes("");
    } catch (e: any) { toast.error(e?.message ?? "Enregistrement impossible"); }
  };

  const L = ({ l, v, strong, neg }: { l: string; v: number; strong?: boolean; neg?: boolean }) => (
    <div className={`flex justify-between py-1 border-b border-border/50 ${strong ? "font-bold" : ""}`}><span>{l}</span><span>{neg && v > 0 ? "−" : ""}{fmtXOF(v)} F</span></div>
  );

  return (
    <div className="space-y-4">
      <GhCard title="Nouvelle sortie et solde de tout compte">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <Label className="text-xs">Salarié</Label>
            <Select value={empId} onValueChange={setEmpId}>
              <SelectTrigger className="h-8"><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
              <SelectContent>{actifs.map(e => <SelectItem key={e.id} value={e.id!}>{e.prenom} {e.nom} · {e.matricule}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label className="text-xs">Date de sortie</Label><Input type="date" className="h-8" value={dateSortie} onChange={e => setDateSortie(e.target.value)} /></div>
          <div>
            <Label className="text-xs">Motif</Label>
            <Select value={motif} onValueChange={v => setMotif(v as MotifSortie)}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>{MOTIFS_SORTIE.map(m => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap gap-6 mt-3 text-xs">
          <label className="flex items-center gap-2"><input type="checkbox" checked={dernierMoisPaye} onChange={e => setDernierMoisPaye(e.target.checked)} />Salaire du dernier mois déjà payé par la paie mensuelle{moisDejaPaye && <span className="text-[11px] text-primary">(paie de ce mois déjà validée)</span>}</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={archiver} onChange={e => setArchiver(e.target.checked)} />Archiver la fiche après enregistrement</label>
        </div>

        {res && emp && (
          <div className="grid md:grid-cols-2 gap-4 mt-4 text-sm">
            <div>
              <h4 className="text-xs font-bold text-muted-foreground mb-1">Éléments</h4>
              <div className="text-xs text-muted-foreground mb-2">Ancienneté {res.stc.anciennete} an(s) · statut {emp.statut || "—"} · salaire de référence {fmtXOF(res.stc.salaireMoyenMensuel)} F</div>
              <L l={`Salaire du dernier mois (${res.net.joursTravaillesDernierMois} j / 30)`} v={r(res.net.salaireProrata)} />
              <L l={`Préavis (${res.stc.preavisMois} mois${motif === "demission" ? ", non dû en cas de démission" : ""})`} v={r(res.stc.indPreavis)} />
              <L l={`Congés non pris (${res.solde.acquis} acquis − ${res.solde.pris} pris)`} v={r(res.stc.indCongesNonPris)} />
              <L l="Brut soumis à l'IR et aux cotisations" v={r(res.net.brutSoumis)} strong />
              <L l="Indemnité de licenciement / retraite (25 %, 30 %, 40 %)" v={r(res.stc.indLicenciement)} />
            </div>
            <div>
              <h4 className="text-xs font-bold text-muted-foreground mb-1">Retenues et net</h4>
              <L l="IR" v={r(res.net.ir)} neg />
              <L l="TRIMF" v={r(res.net.trimf)} neg />
              <L l="IPRES salarié" v={r(res.net.ipres)} neg />
              <L l="IPM salarié" v={r(res.net.ipm)} neg />
              <L l="Net du solde de tout compte" v={res.net.netAPayer} strong />
              <p className="text-[11px] text-muted-foreground mt-2">
                Étalement sur {res.net.moisEquivalents.toFixed(2)} mois équivalents. L'indemnité de licenciement est ajoutée hors IR et cotisations.
                Indemnité de congés au 1/24 du salaire par jour (CCNI : 1/12 de la rémunération, à réaligner). Traitement fiscal à faire valider par un expert-comptable.
              </p>
            </div>
            <div className="md:col-span-2"><Label className="text-xs">Notes</Label><Textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></div>
            <div className="md:col-span-2 flex flex-wrap justify-end gap-2">
              <GhButton variant="secondary" onClick={recuCalcule}><FileText size={14} className="mr-1" />Reçu pour solde de tout compte</GhButton>
              <GhButton variant="secondary" onClick={() => certificat(emp, dateSortie)}><FileBadge size={14} className="mr-1" />Certificat de travail</GhButton>
              <GhButton onClick={() => emp && res && setAConfirmer(true)} disabled={record.isPending || !emp || !res}><LogOut size={14} className="mr-1" />Enregistrer la sortie</GhButton>
            </div>
          </div>
        )}
      </GhCard>

      <GhCard title={`Sorties enregistrées (${exits.length})`}>
        <table className="w-full text-xs">
          <thead className="bg-muted/40"><tr><th className="text-left p-2">Salarié</th><th className="text-left p-2">Date</th><th className="text-left p-2">Motif</th><th className="text-right p-2">Préavis</th><th className="text-right p-2">Congés</th><th className="text-right p-2">Licenciement</th><th className="text-right p-2">Net</th><th className="p-2" /></tr></thead>
          <tbody>
            {exits.length === 0 ? <tr><td colSpan={8} className="p-4 text-center text-muted-foreground">Aucune sortie</td></tr> : exits.map(x => {
              const e = empById.get(x.employee_id);
              return (
                <tr key={x.id} className="border-t">
                  <td className="p-2">{e ? `${e.prenom} ${e.nom}` : "—"}</td>
                  <td className="p-2">{new Date(x.date_sortie).toLocaleDateString("fr-FR")}</td>
                  <td className="p-2">{MOTIFS_SORTIE.find(m => m.id === x.motif)?.label}</td>
                  <td className="p-2 text-right">{fmtXOF(x.montants?.ind_preavis ?? 0)}</td>
                  <td className="p-2 text-right">{fmtXOF(x.montants?.ind_conges ?? 0)}</td>
                  <td className="p-2 text-right">{fmtXOF(x.montants?.ind_licenciement ?? 0)}</td>
                  <td className="p-2 text-right font-semibold">{fmtXOF(x.net_a_payer)}</td>
                  <td className="p-2 text-right whitespace-nowrap">
                    {e && <>
                      <GhButton variant="ghost" size="sm" title="Reçu pour solde de tout compte" aria-label="Reçu pour solde de tout compte" onClick={() => recuEnregistre(x)}><FileText size={14} /></GhButton>
                      <GhButton variant="ghost" size="sm" title="Certificat de travail" aria-label="Certificat de travail" onClick={() => certificat(e, x.date_sortie)}><FileBadge size={14} /></GhButton>
                    </>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </GhCard>
      <AlertDialog open={aConfirmer} onOpenChange={setAConfirmer}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enregistrer la sortie ?</AlertDialogTitle>
            <AlertDialogDescription>
              {emp ? `${emp.prenom} ${emp.nom} — sortie au ${new Date(dateSortie).toLocaleDateString("fr-FR")}, net du solde de tout compte ${fmtXOF(res?.net.netAPayer ?? 0)} F.` : ""}
              {archiver ? " Sa fiche sera archivée : elle sortira des calculs de paie." : " Sa fiche reste active."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setAConfirmer(false); void enregistrer(); }}>Enregistrer la sortie</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <HrDocumentPreview doc={doc} onClose={() => setDoc(null)}
        onGenerated={format => doc && log.mutate({ employee_id: doc.employee_id, type: doc.type, format, reference_id: doc.reference_id ?? null })} />
    </div>
  );
}
