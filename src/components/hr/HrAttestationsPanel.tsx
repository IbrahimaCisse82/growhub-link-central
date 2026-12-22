import { useMemo, useState } from "react";
import { FileBadge } from "lucide-react";
import GhButton from "@/components/shared/GhButton";
import GhCard from "@/components/shared/GhCard";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOrgSettings } from "@/hooks/useOrgSettings";
import { useHrDocumentsLog, type HrDocumentType } from "@/hooks/useHrLegal";
import { attestationGrowHub, TITRES_ATTESTATION, type TypeAttestation } from "@/lib/hrLegal";
import type { HrEmployee, PayrollParams } from "@/lib/payroll";
import HrDocumentPreview from "./HrDocumentPreview";

const LIBELLES: Record<HrDocumentType, string> = {
  attestation_travail: "Attestation de travail", attestation_salaire: "Attestation de salaire", attestation_presence: "Attestation de présence",
  solde_tout_compte: "Solde de tout compte", contrat: "Contrat",
};

/** Attestations de travail, de salaire et de présence (modèles G-SenPaie) avec journal d'émission. */
export default function HrAttestationsPanel({ employees, params, canManage }: { employees: HrEmployee[]; params: PayrollParams; canManage: boolean }) {
  const { data: org } = useOrgSettings();
  const { logs, log } = useHrDocumentsLog(canManage);
  const [empId, setEmpId] = useState("");
  const [doc, setDoc] = useState<{ titre: string; html: string; fichier: string; type: TypeAttestation; employee_id: string } | null>(null);
  const empById = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);
  if (!canManage) return null;

  const ouvrir = (type: TypeAttestation) => {
    const emp = empById.get(empId);
    if (!emp) return;
    const a = attestationGrowHub(type, emp, params, org);
    setDoc({ titre: a.titre, html: a.html, fichier: `attestation_${type}_${emp.matricule.replace(/[^A-Za-z0-9_-]/g, "")}`, type, employee_id: emp.id! });
  };

  return (
    <GhCard title="Attestations">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-64">
          <Label className="text-xs">Salarié</Label>
          <Select value={empId} onValueChange={setEmpId}>
            <SelectTrigger className="h-8"><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
            <SelectContent>{employees.map(e => <SelectItem key={e.id} value={e.id!}>{e.prenom} {e.nom} · {e.matricule}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {(Object.keys(TITRES_ATTESTATION) as TypeAttestation[]).map(t => (
          <GhButton key={t} size="sm" variant="secondary" disabled={!empId} onClick={() => ouvrir(t)}>
            <FileBadge size={14} className="mr-1" />{LIBELLES[`attestation_${t}` as HrDocumentType]}
          </GhButton>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground mt-2">L'attestation de salaire reprend le brut et le net du salaire contractuel du mois (sans heures supplémentaires ni retenues ponctuelles).</p>
      {logs.length > 0 && (
        <div className="mt-3">
          <h4 className="text-xs font-bold text-muted-foreground mb-1">Journal d'émission</h4>
          <table className="w-full text-xs">
            <tbody>
              {logs.slice(0, 10).map(l => { const e = empById.get(l.employee_id); return (
                <tr key={l.id} className="border-t">
                  <td className="p-1.5">{new Date(l.created_at).toLocaleString("fr-FR")}</td>
                  <td className="p-1.5">{LIBELLES[l.type]}</td>
                  <td className="p-1.5">{e ? `${e.prenom} ${e.nom}` : "—"}</td>
                  <td className="p-1.5 uppercase text-muted-foreground">{l.format}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      )}
      <HrDocumentPreview doc={doc} onClose={() => setDoc(null)}
        onGenerated={format => doc && log.mutate({ employee_id: doc.employee_id, type: `attestation_${doc.type}` as HrDocumentType, format })} />
    </GhCard>
  );
}
