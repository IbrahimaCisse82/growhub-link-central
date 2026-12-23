import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import FunnelFormRenderer from "@/components/funnel/FunnelFormRenderer";
import { cleanAnswers, coreValues, libelle, validateAnswers, type Answers, type FunnelSchema } from "@/lib/funnel";
import { localeDate, tr, trf, trServeur } from "@/lib/phrases";
import { useTranslation } from "@/lib/i18n";
import PublicLanguageSwitcher from "@/components/shared/PublicLanguageSwitcher";

interface PublicFunnel { id: string; slug: string; title: string; description: string | null; form_schema: FunnelSchema; opens_at: string | null; closes_at: string | null; project_name: string; is_open: boolean }

const db = supabase as any;

/** Provenance : paramètres UTM de l'adresse, sinon site d'origine (conservée pour la session). */
function provenance(): { utm_source?: string; utm_medium?: string; utm_campaign?: string; referrer?: string } {
  try {
    const k = "gh_funnel_source";
    const q = new URLSearchParams(window.location.search);
    // Un lien de canal (utm_source) l'emporte toujours ; sinon on garde la provenance déjà connue de la session
    const deja = sessionStorage.getItem(k);
    if (deja && !q.get("utm_source")) return JSON.parse(deja);
    let referrer: string | undefined;
    try { const h = document.referrer ? new URL(document.referrer).hostname : ""; if (h && h !== window.location.hostname) referrer = h.replace(/^www\./, ""); } catch { /* référent illisible */ }
    const src = { utm_source: q.get("utm_source") || undefined, utm_medium: q.get("utm_medium") || undefined, utm_campaign: q.get("utm_campaign") || undefined, referrer };
    sessionStorage.setItem(k, JSON.stringify(src));
    return src;
  } catch { return {}; }
}

function sessionId(): string {
  try {
    const k = "gh_funnel_session";
    let s = localStorage.getItem(k);
    if (!s) { s = crypto.randomUUID().replace(/-/g, "").slice(0, 24); localStorage.setItem(k, s); }
    return s;
  } catch { return Math.random().toString(36).slice(2, 14).padEnd(12, "0"); }
}

/** Formulaire public d'un appel à candidatures (funnel publié), avec enregistrement automatique du brouillon. */
export default function PublicFunnelPage() {
  const { slug = "" } = useParams();
  const [funnel, setFunnel] = useState<PublicFunnel | null>(null);
  const { locale } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [erreur, setErreur] = useState("");
  const [lienSuivi, setLienSuivi] = useState("");
  const started = useRef(false);
  const sid = useMemo(sessionId, []);
  const source = useMemo(provenance, []);
  const libelleSource = (source.utm_source || source.referrer || "direct").toLowerCase().slice(0, 80);
  const brouillon = `gh_funnel_draft_${slug}`;

  const track = (event: "view" | "start" | "submit", funnelId: string) => {
    db.from("funnel_events").insert({ funnel_id: funnelId, event, session_id: sid, source: libelleSource }).then(() => undefined, () => undefined);
  };

  useEffect(() => {
    (async () => {
      const { data } = await db.rpc("get_public_funnel", { _slug: slug });
      setFunnel(data ?? null);
      setLoading(false);
      if (data?.is_open) {
        track("view", data.id);
        try { const d = localStorage.getItem(brouillon); if (d) { setAnswers(JSON.parse(d)); started.current = true; } } catch { /* brouillon illisible */ }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const change = (id: string, v: Answers[string]) => {
    setAnswers(prev => {
      const next = { ...prev, [id]: v };
      try { localStorage.setItem(brouillon, JSON.stringify(next)); } catch { /* stockage indisponible */ }
      return next;
    });
    if (errors[id]) setErrors(e => { const n = { ...e }; delete n[id]; return n; });
    if (!started.current && funnel) { started.current = true; track("start", funnel.id); }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!funnel) return;
    const errs = validateAnswers(funnel.form_schema, answers);
    setErrors(errs);
    if (Object.keys(errs).length) {
      setErreur(trf("{n} réponse(s) à corriger.", { n: Object.keys(errs).length }));
      document.getElementById(`q_${Object.keys(errs)[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSubmitting(true); setErreur("");
    const core = coreValues(funnel.form_schema, answers);
    // La fonction renvoie le lien personnel du candidat (espace de suivi)
    const { data: jeton, error } = await db.rpc("submit_public_application", { _payload: {
      funnel_id: funnel.id,
      full_name: core.full_name, email: core.email, startup_name: core.startup_name,
      phone: core.phone ?? "", sector: core.sector ?? "", stage: core.stage ?? "", website: core.website ?? "",
      pitch: core.pitch ?? "", motivation: core.motivation ?? "",
      answers: cleanAnswers(funnel.form_schema, answers),
      source,
    } });
    setSubmitting(false);
    if (error) { setErreur(error.message?.includes("déjà") || error.message?.includes("partir du") || error.message?.includes("ouvert") ? trServeur(error.message) : tr("L'envoi a échoué. Réessayez dans un instant.")); return; }
    track("submit", funnel.id);
    try { localStorage.removeItem(brouillon); } catch { /* rien */ }
    setLienSuivi(jeton ? `${window.location.origin}${(import.meta.env.BASE_URL ?? "/").replace(/\/$/, "")}/candidature/${jeton}` : "");
    setSubmitted(true);
  };

  const cadre = (contenu: React.ReactNode) => (
    <div className="min-h-screen bg-muted/30 py-10 px-4">
      <div className="max-w-2xl mx-auto space-y-2">
        <PublicLanguageSwitcher />
        <div className="bg-card border border-border rounded-2xl shadow-sm p-6 md:p-8">{contenu}</div>
      </div>
    </div>
  );

  if (loading) return cadre(<p className="text-sm text-muted-foreground text-center">{tr("Chargement…")}</p>);
  if (!funnel) return cadre(<div className="text-center"><h1 className="text-lg font-semibold">{tr("Appel introuvable")}</h1><p className="text-sm text-muted-foreground mt-1">{tr("Ce lien n'existe pas ou l'appel n'est plus publié.")}</p></div>);
  const titre = libelle(locale, funnel.title, funnel.form_schema?.en?.title);
  const presentation = funnel.description ? libelle(locale, funnel.description, funnel.form_schema?.en?.description) : "";
  if (submitted) return cadre(
    <div className="text-center space-y-2">
      <div className="text-4xl">✓</div>
      <h1 className="text-lg font-semibold">{tr("Candidature envoyée")}</h1>
      <p className="text-sm text-muted-foreground">{trf("Merci. Votre candidature à « {appel} » a bien été reçue. L'équipe vous recontactera à chaque étape de la sélection.", { appel: titre })}</p>
      {lienSuivi && (
        <div className="text-left mt-4 rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
          <p className="text-[13px] font-semibold">{tr("Votre espace candidat")}</p>
          <p className="text-[12px] text-muted-foreground">{tr("Conservez ce lien personnel : il vous permet de suivre votre dossier, de compléter les documents demandés et de voir vos rendez-vous. Ne le partagez pas.")}</p>
          <div className="flex gap-2">
            <input readOnly value={lienSuivi} className="flex-1 text-[12px] bg-background border border-border rounded-lg px-2 py-1.5" onFocus={e => e.target.select()} aria-label={tr("Lien de votre espace candidat")} />
            <button type="button" className="text-[12px] px-3 rounded-lg bg-primary text-primary-foreground" onClick={() => { navigator.clipboard?.writeText(lienSuivi); }}>{tr("Copier")}</button>
          </div>
          <a href={lienSuivi} className="text-[12px] text-primary underline">{tr("Ouvrir mon espace")}</a>
        </div>
      )}
    </div>
  );
  const fmt = (d: string | null) => d ? new Date(d).toLocaleDateString(localeDate(), { day: "2-digit", month: "long", year: "numeric" }) : null;

  return cadre(
    <form onSubmit={submit} noValidate className="space-y-6">
      <header className="space-y-1 border-b border-border pb-4">
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{funnel.project_name}</p>
        <h1 className="text-xl font-semibold text-foreground">{titre}</h1>
        {presentation && <p className="text-[13px] text-muted-foreground whitespace-pre-line">{presentation}</p>}
        {(funnel.opens_at || funnel.closes_at) && (
          <p className="text-[12px] text-muted-foreground">{funnel.opens_at && trf("Ouvert le {date}", { date: fmt(funnel.opens_at) ?? "" })}{funnel.opens_at && funnel.closes_at && " · "}{funnel.closes_at && trf("Clôture le {date}", { date: fmt(funnel.closes_at) ?? "" })}</p>
        )}
      </header>
      {!funnel.is_open ? (
        <p className="text-sm text-amber-700 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">{tr("Cet appel n'est pas ouvert aux candidatures en ce moment.")}</p>
      ) : (
        <>
          <FunnelFormRenderer schema={funnel.form_schema} answers={answers} onChange={change} errors={errors} uploadPrefix={`funnel/${funnel.id}`} />
          <p className="text-[11px] text-muted-foreground">{tr("Vos réponses sont enregistrées sur cet appareil au fur et à mesure : vous pouvez revenir plus tard pour terminer.")}</p>
          {erreur && <p className="text-[12.5px] text-destructive" role="alert">{erreur}</p>}
          <button type="submit" disabled={submitting} className="w-full bg-primary text-primary-foreground rounded-lg py-2.5 text-[13px] font-semibold disabled:opacity-60">
            {submitting ? tr("Envoi…") : tr("Envoyer ma candidature")}
          </button>
        </>
      )}
    </form>
  );
}
