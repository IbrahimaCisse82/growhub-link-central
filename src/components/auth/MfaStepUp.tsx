import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/** Validation du second facteur (TOTP) sur la session en cours, sans se reconnecter (passage en aal2). */
export default function MfaStepUp({ onVerified }: { onVerified?: () => void }) {
  const [defi, setDefi] = useState<{ factorId: string; challengeId: string } | null>(null);
  const [code, setCode] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  const lancer = async () => {
    setErreur("");
    const { data: factors, error } = await supabase.auth.mfa.listFactors();
    const facteur = (factors?.totp ?? []).find(f => f.status === "verified");
    if (error || !facteur) { setErreur(error?.message ?? "Aucun facteur TOTP actif sur ce compte."); return; }
    const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: facteur.id });
    if (chErr || !ch) { setErreur(chErr?.message ?? "Défi indisponible"); return; }
    setDefi({ factorId: facteur.id, challengeId: ch.id });
  };
  useEffect(() => { lancer(); }, []);

  const verifier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!defi) return;
    setEnvoi(true); setErreur("");
    const { error } = await supabase.auth.mfa.verify({ factorId: defi.factorId, challengeId: defi.challengeId, code: code.trim() });
    setEnvoi(false);
    if (error) { setErreur(error.message.includes("Invalid") ? "Code incorrect ou expiré : saisissez le code actuel." : error.message); setCode(""); lancer(); return; }
    onVerified?.();
  };

  return (
    <form onSubmit={verifier} className="w-full max-w-xs space-y-3 text-left">
      <label htmlFor="mfa-code" className="text-sm font-medium text-foreground">Code de vérification (TOTP)</label>
      <input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} autoFocus
        value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456"
        className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-center tracking-[0.4em] text-lg font-mono" />
      <p className="text-xs text-muted-foreground">Saisissez le code à 6 chiffres de votre application d'authentification.</p>
      {erreur && <p className="text-xs text-destructive" role="alert">{erreur}</p>}
      <button type="submit" disabled={envoi || code.length !== 6 || !defi} className="w-full h-10 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50">
        {envoi ? "Vérification…" : "Valider"}
      </button>
    </form>
  );
}
