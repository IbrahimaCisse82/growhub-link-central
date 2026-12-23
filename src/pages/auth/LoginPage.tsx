import { useState } from "react";
import { assetUrl } from "@/lib/appUrl";
import { Link, Navigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import logo from "@/assets/logo-growhublink.png";
import { tr } from "@/lib/phrases";
import PublicLanguageSwitcher from "@/components/shared/PublicLanguageSwitcher";

export default function LoginPage() {
  const { session, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // RG-AUTH-03 : étape de vérification du second facteur TOTP
  const [mfaStep, setMfaStep] = useState<{ factorId: string; challengeId: string } | null>(null);
  const [totpCode, setTotpCode] = useState("");

  if (loading) return null;
  // Pendant la connexion, attendre la vérification du second facteur avant de rediriger
  // (sinon la session ouverte redirige avant l'étape TOTP et le compte reste en aal1)
  if (session && !mfaStep && !submitting) return <Navigate to="/app/accueil" replace />;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(error.message);
      setSubmitting(false);
      return;
    }
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const factor = (factors?.totp ?? []).find((f) => f.status === "verified");
      if (factor) {
        const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: factor.id });
        if (chErr) setError(chErr.message);
        else setMfaStep({ factorId: factor.id, challengeId: ch.id });
      }
    }
    setSubmitting(false);
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaStep) return;
    setError("");
    setSubmitting(true);
    const { error } = await supabase.auth.mfa.verify({
      factorId: mfaStep.factorId,
      challengeId: mfaStep.challengeId,
      code: totpCode.trim(),
    });
    if (error) setError(error.message);
    else setMfaStep(null);
    setSubmitting(false);
  };


  return (
    <div
      className="min-h-screen flex items-center justify-center px-4 bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: `url('${assetUrl("images/login-bg.jpg")}')` }}
    >
      <div className="absolute inset-0 bg-background/60 backdrop-blur-sm" />
      <div className="relative w-full max-w-[400px] space-y-8 bg-card/90 backdrop-blur-md rounded-2xl p-8 shadow-2xl border border-border">
        <PublicLanguageSwitcher />
        <div className="flex flex-col items-center gap-4">
          <img src={logo} alt="Grow Hub Management System" className="h-10 w-auto" />
          <div className="text-center">
            <h1 className="text-xl font-display font-bold text-foreground">{tr("Connexion")}</h1>
            <p className="text-sm text-muted-foreground mt-1">{tr("Accédez à votre espace Grow Hub Management System")}</p>
          </div>
        </div>

        {mfaStep ? (
          <form onSubmit={handleVerifyTotp} className="space-y-4">
            {error && (
              <div className="bg-destructive/10 border border-destructive/20 text-destructive text-sm rounded-lg px-4 py-3">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">{tr("Code de vérification (TOTP)")}</label>
              <input
                type="text"
                inputMode="numeric"
                autoFocus
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                required
                maxLength={6}
                className="flex h-10 w-full rounded-lg border border-input bg-surface-2 px-3 py-2 text-sm text-foreground tracking-[0.4em] text-center placeholder:tracking-normal placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent transition-colors"
                placeholder="123456"
              />
              <p className="text-xs text-muted-foreground">{tr("Saisissez le code à 6 chiffres de votre application d'authentification.")}</p>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full h-10 rounded-lg bg-primary text-primary-foreground font-semibold text-sm hover:brightness-110 transition-all disabled:opacity-50"
            >
              {submitting ? tr("Vérification…") : tr("Vérifier")}
            </button>
          </form>
        ) : (
        <form onSubmit={handleLogin} className="space-y-4">

          {error && (
            <div className="bg-destructive/10 border border-destructive/20 text-destructive text-sm rounded-lg px-4 py-3">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">{tr("Email")}</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="flex h-10 w-full rounded-lg border border-input bg-surface-2 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent transition-colors"
              placeholder={tr("vous@exemple.com")}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-foreground">{tr("Mot de passe")}</label>
              <a href="/forgot-password" className="text-xs text-primary hover:underline">
                {tr("Mot de passe oublié ?")}
              </a>
            </div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="flex h-10 w-full rounded-lg border border-input bg-surface-2 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent transition-colors"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-10 rounded-lg bg-primary text-primary-foreground font-semibold text-sm hover:brightness-110 transition-all disabled:opacity-50"
          >
            {submitting ? tr("Connexion…") : tr("Se connecter")}
          </button>
        </form>
        )}


        <p className="text-center text-xs text-muted-foreground">
          {tr("L'accès se fait sur invitation ou via un")}{" "}
          <Link to="/postuler" className="text-primary hover:underline font-medium">{tr("appel à candidature →")}</Link>
        </p>

        <div className="text-center text-[10px] text-muted-foreground space-x-3 pt-2 border-t border-border">
          <Link to="/politique-confidentialite" className="hover:text-foreground">{tr("Politique de confidentialité")}</Link>
          <span>·</span>
          <Link to="/mentions-legales" className="hover:text-foreground">{tr("Mentions légales")}</Link>
        </div>
      </div>
    </div>
  );
}
