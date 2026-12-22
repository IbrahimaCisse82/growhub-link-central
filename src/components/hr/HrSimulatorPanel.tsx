import { useMemo, useState } from "react";
import { toast } from "sonner";
import GhButton from "@/components/shared/GhButton";
import GhCard from "@/components/shared/GhCard";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { calculerPaie, fmtXOF, type HrEmployee, type PayrollParams } from "@/lib/payroll";
import { sursalairePourNet } from "@/lib/hrLegal";

type Scenario = { salaire_base: number; sursalaire: number; anciennete: number; situation_famille: string; enfants: number; femmes: number; conjoint_sans_revenu: boolean; statut: string; contrat: string };
const INIT: Scenario = { salaire_base: 250000, sursalaire: 0, anciennete: 0, situation_famille: "Célibataire", enfants: 0, femmes: 0, conjoint_sans_revenu: false, statut: "employés", contrat: "CDI" };

function versEmploye(s: Scenario, ref: Date): HrEmployee {
  const entree = new Date(ref.getFullYear() - s.anciennete, ref.getMonth(), 1);
  return {
    matricule: "SIM", prenom: "", nom: "", sexe: "M", date_naissance: "", lieu_naissance: "", nationalite: "", adresse: "", telephone: "", email: "",
    situation_famille: s.situation_famille, femmes: s.femmes, enfants: s.enfants, conjoint_sans_revenu: s.conjoint_sans_revenu,
    fonction: "", convention: "", categorie: "", statut: s.statut, contrat: s.contrat,
    date_entree: `${entree.getFullYear()}-${String(entree.getMonth() + 1).padStart(2, "0")}-01`,
    salaire_base: s.salaire_base, sursalaire: s.sursalaire, heures_absence: 0, heures_abs_maladie: 0, taux_maladie: 0, nb_paniers: 0,
    hs_115: 0, hs_140: 0, hs_160: 0, hs_200: 0, avance_tabaski: 0, avance_caisse: 0, avance_financiere: 0, ret_cooperative: 0, frais_medicaux: 0, ind_kilometrique: 0, is_active: true,
  };
}

function Saisie({ s, set }: { s: Scenario; set: (p: Partial<Scenario>) => void }) {
  const N = (k: keyof Scenario, label: string) => (
    <div><Label className="text-[11px]">{label}</Label><Input type="number" min={0} className="h-8" value={s[k] as number} onChange={e => set({ [k]: Math.max(0, +e.target.value || 0) } as Partial<Scenario>)} /></div>
  );
  return (
    <div className="grid grid-cols-2 gap-2">
      {N("salaire_base", "Salaire de base")}{N("sursalaire", "Sursalaire")}{N("anciennete", "Ancienneté (ans)")}{N("enfants", "Enfants")}
      <div>
        <Label className="text-[11px]">Situation</Label>
        <Select value={s.situation_famille} onValueChange={v => set({ situation_famille: v, ...(v !== "Marié(e)" ? { conjoint_sans_revenu: false } : {}) })}>
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>{["Célibataire", "Marié(e)", "Divorcé(e)", "Veuf(ve)"].map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {N("femmes", "Épouses (TRIMF)")}
      <div>
        <Label className="text-[11px]">Statut</Label>
        <Select value={s.statut} onValueChange={v => set({ statut: v })}>
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>{["ouvriers", "employés", "agents de maîtrise", "cadres"].map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div>
        <Label className="text-[11px]">Contrat</Label>
        <Select value={s.contrat} onValueChange={v => set({ contrat: v })}>
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>{["CDI", "CDD", "Stage", "Prestation"].map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <label className="col-span-2 flex items-center gap-2 text-[11px]">
        <input type="checkbox" checked={s.conjoint_sans_revenu} disabled={s.situation_famille !== "Marié(e)"} onChange={e => set({ conjoint_sans_revenu: e.target.checked })} />
        Conjoint(e) sans revenus imposables (+ ½ part, CGI art. 174)
      </label>
    </div>
  );
}

/** Simulateur de paie G-SenPaie : détail ligne à ligne, calcul inverse (net → sursalaire), comparaison de deux scénarios. */
export default function HrSimulatorPanel({ params }: { params: PayrollParams }) {
  const ref = useMemo(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth() + 1, 0); }, []);
  const [a, setA] = useState<Scenario>(INIT);
  const [b, setB] = useState<Scenario>({ ...INIT, salaire_base: 300000 });
  const [comparer, setComparer] = useState(false);
  const [netVoulu, setNetVoulu] = useState(0);
  const pa = calculerPaie(versEmploye(a, ref), params, ref);
  const pb = calculerPaie(versEmploye(b, ref), params, ref);
  const inverse = netVoulu > 0 ? sursalairePourNet(versEmploye(a, ref), params, netVoulu, ref) : null;

  const lignes: [string, (p: typeof pa) => number, boolean?][] = [
    ["Salaire de base", p => p.salaireBase], ["Sursalaire", p => p.sursalaire], ["Prime d'ancienneté", p => p.primeAnc],
    ["Brut", p => p.brut, true],
    ["IR", p => -p.ir], ["TRIMF", p => -p.trimf], ["IPRES régime général", p => -p.ipresRG_s], ["IPRES cadres", p => -p.ipresRC_s],
    ["IPM", p => -p.ipm_s], ["BRS (prestataire)", p => -p.brs], ["Total des retenues", p => -p.totalRet, true],
    ["Indemnité de transport", p => p.transport], ["Net à payer", p => p.net, true],
    ["Charges patronales", p => p.chargesPat], ["Coût total employeur", p => p.masse, true],
  ];

  return (
    <div className="space-y-4">
      <div className="flex justify-end"><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={comparer} onChange={e => setComparer(e.target.checked)} />Comparer deux scénarios</label></div>
      <div className={`grid gap-4 ${comparer ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        <GhCard title={comparer ? "Scénario A" : "Données"}><Saisie s={a} set={p => setA(s => ({ ...s, ...p }))} /></GhCard>
        {comparer && <GhCard title="Scénario B"><Saisie s={b} set={p => setB(s => ({ ...s, ...p }))} /></GhCard>}
        <GhCard title="Bulletin simulé">
          <table className="w-full text-xs">
            <thead><tr className="text-muted-foreground"><th className="text-left py-1">Rubrique</th><th className="text-right py-1">{comparer ? "A" : "Montant"}</th>{comparer && <><th className="text-right py-1">B</th><th className="text-right py-1">Écart</th></>}</tr></thead>
            <tbody>
              {lignes.map(([l, f, fort]) => (
                <tr key={l} className={`border-t border-border/50 ${fort ? "font-bold" : ""}`}>
                  <td className="py-1">{l}</td>
                  <td className="py-1 text-right">{fmtXOF(f(pa))}</td>
                  {comparer && <><td className="py-1 text-right">{fmtXOF(f(pb))}</td><td className="py-1 text-right">{fmtXOF(f(pb) - f(pa))}</td></>}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[11px] text-muted-foreground mt-2">Parts d'IR : {pa.partsIR}{comparer ? ` / ${pb.partsIR}` : ""} · paramètres de cotisation de l'entreprise · moteur G-SenPaie.</p>
        </GhCard>
      </div>

      <GhCard title="Calcul inverse : quel sursalaire pour un net voulu ?">
        <div className="flex flex-wrap items-end gap-3">
          <div><Label className="text-xs">Net voulu (F)</Label><Input type="number" min={0} className="h-8 w-44" value={netVoulu || ""} onChange={e => setNetVoulu(Math.max(0, +e.target.value || 0))} /></div>
          {inverse && (inverse.ok ? (
            <div className="text-sm">
              {inverse.plancher
                ? <span className="text-amber-700">Sans sursalaire, le net est déjà de {fmtXOF(inverse.net)} F, au-dessus du net voulu.</span>
                : <>Sursalaire : <b>{fmtXOF(inverse.sursalaire)} F</b> → net {fmtXOF(inverse.net)} F (écart {fmtXOF(inverse.ecart)} F), brut {fmtXOF(inverse.brut)} F</>}
            </div>
          ) : <span className="text-sm text-destructive">{(inverse as { erreur: string }).erreur}</span>)}
          {inverse?.ok && !inverse.plancher && (
            <GhButton size="sm" variant="secondary" onClick={() => { setA(s => ({ ...s, sursalaire: inverse.sursalaire })); toast.success("Sursalaire appliqué au scénario"); }}>Appliquer ce sursalaire</GhButton>
          )}
        </div>
      </GhCard>
    </div>
  );
}
