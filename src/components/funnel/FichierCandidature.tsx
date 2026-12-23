import { useState } from "react";
import { FileDown, Upload, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cheminDepot, estFichier, lireFichier, PREFIXE_FICHIER, TAILLE_MAX_FICHIER, TYPES_FICHIER } from "@/lib/funnel";
import { tr, trf } from "@/lib/phrases";

const BUCKET = "application-files";

/** Dépôt d'un fichier par le candidat (compartiment privé : le candidat ne peut pas le relire, l'équipe oui). */
export function DepotFichier({ id, value, prefixe, disabled, onChange }: { id: string; value: unknown; prefixe?: string; disabled?: boolean; onChange: (v: string) => void }) {
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const actuel = estFichier(value) ? lireFichier(value) : null;
  if (!prefixe) return <p className="text-[12px] text-muted-foreground italic">{tr("Dépôt de fichier (actif sur le formulaire publié).")}</p>;
  const choisir = async (f: File | undefined) => {
    setErreur("");
    if (!f) return;
    if (f.size > TAILLE_MAX_FICHIER) { setErreur(tr("Fichier trop lourd : 10 Mo au maximum.")); return; }
    if (!TYPES_FICHIER.includes(f.type)) { setErreur(tr("Format non accepté : PDF, Word, Excel, PowerPoint ou image.")); return; }
    setEnvoi(true);
    const chemin = cheminDepot(prefixe, f.name);
    const { error } = await supabase.storage.from(BUCKET).upload(chemin, f, { upsert: false, contentType: f.type });
    setEnvoi(false);
    if (error) { setErreur(tr("Le dépôt a échoué. Réessayez.")); return; }
    onChange(`${PREFIXE_FICHIER}${chemin}|${f.name.replace(/\|/g, "-").slice(0, 120)}`);
  };
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={`inline-flex items-center gap-2 text-[12.5px] px-3 py-2 rounded-lg border border-dashed cursor-pointer ${disabled ? "opacity-60 pointer-events-none" : "hover:bg-muted/40"}`}>
        {envoi ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
        {envoi ? tr("Envoi…") : actuel ? trf("{nom} — remplacer", { nom: actuel.nom }) : tr("Choisir un fichier")}
      </label>
      <input id={id} type="file" className="sr-only" disabled={disabled || envoi} accept={TYPES_FICHIER.join(",")} onChange={e => choisir(e.target.files?.[0])} />
      {actuel && <p className="text-[11px] text-emerald-700">✓ {actuel.nom} déposé</p>}
      {erreur && <p className="text-[11px] text-destructive" role="alert">{erreur}</p>}
    </div>
  );
}

/** Ouverture d'un fichier déposé par l'équipe ou un évaluateur autorisé (lien signé de 5 minutes). */
export function LienFichier({ value }: { value: string }) {
  const { chemin, nom } = lireFichier(value);
  const [erreur, setErreur] = useState("");
  const ouvrir = async () => {
    setErreur("");
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(chemin, 300);
    if (error || !data?.signedUrl) { setErreur(tr("Accès refusé ou fichier introuvable.")); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={ouvrir} className="inline-flex items-center gap-1 text-primary underline"><FileDown size={12} />{nom}</button>
      {erreur && <span className="text-destructive text-[11px]">{erreur}</span>}
    </span>
  );
}

/** Valeur de réponse affichée : fichier, lien ou texte. */
export function ValeurReponse({ value }: { value: string }) {
  if (estFichier(value)) return <LienFichier value={value} />;
  if (/^https?:\/\//.test(value)) return <a href={value} target="_blank" rel="noreferrer noopener" className="text-primary underline break-all">{value}</a>;
  return <>{value}</>;
}
