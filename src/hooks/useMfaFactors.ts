import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface MfaFactor {
  id: string;
  factor_type: string;
  status: string;
  friendly_name?: string;
  created_at: string;
}

// Toutes les instances du hook (page Sécurité, carte 2FA, garde des écrans d'administration)
// se rechargent dès qu'un facteur est ajouté ou retiré, pour ne pas afficher un état périmé.
const MFA_CHANGED = "gh-mfa-changed";
const notifyMfaChanged = () => window.dispatchEvent(new Event(MFA_CHANGED));

export function useMfaFactors() {
  const [factors, setFactors] = useState<MfaFactor[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (!error && data) {
      setFactors([...(data.totp ?? [])] as MfaFactor[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    window.addEventListener(MFA_CHANGED, load);
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "MFA_CHALLENGE_VERIFIED" || event === "SIGNED_IN") load();
    });
    return () => { window.removeEventListener(MFA_CHANGED, load); sub.subscription.unsubscribe(); };
  }, [load]);

  const enroll = useCallback(async (friendlyName: string) => {
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName,
    });
    if (error) throw error;
    return data;
  }, []);

  const challenge = useCallback(async (factorId: string) => {
    const { data, error } = await supabase.auth.mfa.challenge({ factorId });
    if (error) throw error;
    return data;
  }, []);

  const verify = useCallback(async (factorId: string, challengeId: string, code: string) => {
    const { data, error } = await supabase.auth.mfa.verify({ factorId, challengeId, code });
    if (error) throw error;
    await load();
    notifyMfaChanged();
    return data;
  }, [load]);

  const unenroll = useCallback(async (factorId: string) => {
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) throw error;
    await load();
    notifyMfaChanged();
  }, [load]);

  const hasActiveFactor = factors.some((f) => f.status === "verified");

  return { factors, loading, hasActiveFactor, enroll, challenge, verify, unenroll, reload: load };
}
