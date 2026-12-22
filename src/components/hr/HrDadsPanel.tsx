import { useMemo, useState } from "react";
import GhCard from "@/components/shared/GhCard";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dadsGrowHub, type PayslipArchive } from "@/lib/hrLegal";
import { fmtXOF, MOIS, type HrEmployee } from "@/lib/payroll";

/** DADS annuelle : cumul des seuls bulletins clôturés de l'année, jamais d'extrapolation × 12 (EF-72). */
export default function HrDadsPanel({ runs, employees }: { runs: any[]; employees: HrEmployee[] }) {
  const annees = useMemo(() => [...new Set(runs.map(r => r.annee as number))].sort((a, b) => b - a), [runs]);
  const [annee, setAnnee] = useState<number>(annees[0] ?? new Date().getFullYear());
  const runsAnnee = runs.filter(r => r.annee === annee);
  const clotures = runsAnnee.filter(r => r.status === "closed");
  const nonClotures = runsAnnee.filter(r => r.status !== "closed").map(r => MOIS[r.mois]);
  const payslips: PayslipArchive[] = clotures.flatMap(r => (r.hr_payslips ?? []) as PayslipArchive[]);
  const lignes = useMemo(() => dadsGrowHub(payslips, employees, annee), [payslips, employees, annee]);
  const tot = lignes.reduce((t, l) => ({
    brut: t.brut + l.brutAnnuel, ir: t.ir + l.irAnnuel, trimf: t.trimf + l.trimfAnnuel, ipres: t.ipres + l.ipresAnnuel,
    css: t.css + l.cssAnnuel, cfce: t.cfce + l.cfceAnnuel, ipm: t.ipm + l.ipmAnnuel, brs: t.brs + l.brsAnnuel, net: t.net + l.netAnnuel,
  }), { brut: 0, ir: 0, trimf: 0, ipres: 0, css: 0, cfce: 0, ipm: 0, brs: 0, net: 0 });

  return (
    <GhCard title="DADS — déclaration annuelle des salaires">
      <div className="flex flex-wrap items-center gap-3 mb-3 text-xs">
        <Select value={String(annee)} onValueChange={v => setAnnee(+v)}>
          <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
          <SelectContent>{(annees.length ? annees : [annee]).map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
        </Select>
        <span className="text-muted-foreground">{clotures.length} mois clôturé(s) cumulé(s){nonClotures.length ? ` · non clôturés, exclus : ${nonClotures.join(", ")}` : ""}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted/40">
            <tr>{["Matricule", "Salarié", "Mois", "Brut", "IR", "TRIMF", "IPRES sal.", "CSS", "CFCE", "IPM", "BRS", "Net"].map(h => <th key={h} className={`p-2 ${["Matricule", "Salarié"].includes(h) ? "text-left" : "text-right"}`}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {lignes.length === 0 ? <tr><td colSpan={12} className="p-4 text-center text-muted-foreground">Aucun bulletin clôturé pour {annee}. Clôturez les mois pour alimenter la DADS.</td></tr> : lignes.map(l => (
              <tr key={l.emp.matricule} className="border-t">
                <td className="p-2 font-mono">{l.emp.matricule}</td>
                <td className="p-2">{l.emp.prenom} {l.emp.nom}</td>
                <td className="p-2 text-right">{l.moisPayes.length}</td>
                {[l.brutAnnuel, l.irAnnuel, l.trimfAnnuel, l.ipresAnnuel, l.cssAnnuel, l.cfceAnnuel, l.ipmAnnuel, l.brsAnnuel, l.netAnnuel].map((v, i) => <td key={i} className="p-2 text-right">{fmtXOF(v)}</td>)}
              </tr>
            ))}
            {lignes.length > 0 && (
              <tr className="border-t-2 font-bold">
                <td className="p-2" colSpan={3}>Total</td>
                {[tot.brut, tot.ir, tot.trimf, tot.ipres, tot.css, tot.cfce, tot.ipm, tot.brs, tot.net].map((v, i) => <td key={i} className="p-2 text-right">{fmtXOF(v)}</td>)}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </GhCard>
  );
}
