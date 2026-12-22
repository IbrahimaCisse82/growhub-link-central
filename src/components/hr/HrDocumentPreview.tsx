import { useState } from "react";
import { toast } from "sonner";
import { FileDown, FileText } from "lucide-react";
import GhButton from "@/components/shared/GhButton";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { exportBlocsToPdf } from "@/lib/senpaie/pdfExport";
import { telechargerContratWord } from "@/lib/senpaie/contratTemplates";

/** Aperçu d'un document RH (HTML produit par les modèles G-SenPaie, valeurs échappées) avec export PDF et Word. */
export default function HrDocumentPreview({ doc, onClose, onGenerated }: {
  doc: { titre: string; html: string; fichier: string; avertissement?: string } | null;
  onClose: () => void;
  onGenerated?: (format: "pdf" | "word") => void;
}) {
  const [busy, setBusy] = useState(false);
  const pdf = async () => {
    if (!doc) return;
    setBusy(true);
    try { await exportBlocsToPdf(doc.html, `${doc.fichier}.pdf`); onGenerated?.("pdf"); toast.success(`${doc.titre} : PDF généré`); }
    catch (e: any) { toast.error(e?.message ?? "Génération impossible"); }
    finally { setBusy(false); }
  };
  const word = () => {
    if (!doc) return;
    telechargerContratWord(doc.html, `${doc.fichier}.doc`);
    onGenerated?.("word");
    toast.success(`${doc.titre} : document Word généré (modifiable)`);
  };
  return (
    <Dialog open={!!doc} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{doc?.titre}</DialogTitle></DialogHeader>
        {doc?.avertissement && <div className="text-xs rounded border border-amber-500/40 bg-amber-500/5 p-2">{doc.avertissement}</div>}
        {doc && <div className="border rounded bg-white overflow-x-auto"><div className="mx-auto" style={{ width: 794 }} dangerouslySetInnerHTML={{ __html: doc.html }} /></div>}
        <DialogFooter>
          <GhButton variant="ghost" onClick={onClose}>Fermer</GhButton>
          <GhButton variant="secondary" onClick={word}><FileText size={14} className="mr-1" />Word</GhButton>
          <GhButton disabled={busy} onClick={pdf}><FileDown size={14} className="mr-1" />PDF</GhButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
