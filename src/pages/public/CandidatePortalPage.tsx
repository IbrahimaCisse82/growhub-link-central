import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import FunnelFormRenderer from "@/components/funnel/FunnelFormRenderer";
import { cleanAnswers, validateAnswers, type Answers, type FunnelSchema } from "@/lib/funnel";
import { localeDate, tr, trf, trServeur } from "@/lib/phrases";
import PublicLanguageSwitcher from "@/components/shared/PublicLanguageSwitcher";

interface Portail {
  upload_key: string;
  startup_name: string; full_name: string; submitted_at: string; funnel_title: string | null; project_name: string | null;
  stage: "received" | "in_review" | "accepted" | "rejected";
  rounds: { name: string; round_number: number }[];
  current_round: { name: string; round_number: number; type: string } | null;
  extra_form: FunnelSchema | null; extra_form_done: boolean;
  interview: { scheduled_at: string; duration_minutes: number; location: string | null; meeting_url: string | null } | null;
}
const db = supabase as any;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Espace candidat : suivi du dossier, formulaire complémentaire du tour, entretien. Accès par lien personnel, sans compte. */
export default function CandidatePortalPage() {
  const { token = "" } = useParams();
  const [p, setP] = useState<Portail | null>(null);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState("");

  const charger = async () => {
    if (!UUID.test(token)) { setLoading(false); return; }
    const { data } = await db.rpc("get_candidate_portal", { _token: token });
    setP(data ?? null);
    setLoading(false);
  };
  useEffect(() => { charger(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [token]);

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!p?.extra_form) return;
    const errs = validateAnswers(p.extra_form, answers);
    setErrors(errs);
    if (Object.keys(errs).length) { setMessage(trf("{n} réponse(s) à corriger.", { n: Object.keys(errs).length })); return; }
    setEnvoi(true); setMessage("");
    const { error } = await db.rpc("submit_round_form", { _token: token, _answers: cleanAnswers(p.extra_form, answers) });
    setEnvoi(false);
    if (error) { setMessage(error.message ? trServeur(error.message) : tr("L'envoi a échoué.")); return; }
    setAnswers({});
    setMessage(tr("Merci, vos réponses ont été transmises à l'équipe."));
    charger();
  };

  const cadre = (c: React.ReactNode) => <div className="min-h-screen bg-muted/30 py-10 px-4"><div className="max-w-2xl mx-auto space-y-2"><PublicLanguageSwitcher /><div className="bg-card border border-border rounded-2xl shadow-sm p-6 md:p-8 space-y-6">{c}</div></div></div>;
  if (loading) return cadre(<p className="text-sm text-muted-foreground text-center">{tr("Chargement…")}</p>);
  if (!p) return cadre(<div className="text-center"><h1 className="text-lg font-semibold">{tr("Lien invalide")}</h1><p className="text-sm text-muted-foreground mt-1">{tr("Ce lien ne correspond à aucune candidature. Vérifiez l'adresse reçue après votre dépôt ou dans nos e-mails.")}</p></div>);

  const etapes = [
    { key: "received", label: tr("Candidature reçue"), fait: true },
    ...p.rounds.map(r => ({ key: `r${r.round_number}`, label: r.name, fait: p.stage === "accepted" || (!!p.current_round && r.round_number < p.current_round.round_number), courant: p.current_round?.round_number === r.round_number && p.stage === "in_review" })),
    { key: "decision", label: p.stage === "accepted" ? tr("Candidature retenue") : p.stage === "rejected" ? tr("Candidature non retenue") : tr("Décision"), fait: p.stage === "accepted" || p.stage === "rejected" },
  ];
  const statut = { received: tr("Votre candidature est en attente d'examen."), in_review: p.current_round ? trf("Votre candidature est à l'étape « {etape} ».", { etape: p.current_round.name }) : tr("Votre candidature est en cours d'examen."), accepted: tr("Félicitations : votre candidature est retenue. L'équipe vous contactera pour la suite."), rejected: tr("Votre candidature n'a pas été retenue. Merci de l'intérêt porté à cet appel.") }[p.stage];

  return cadre(<>
    <header className="space-y-1 border-b border-border pb-4">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{tr("Espace candidat")}{p.project_name ? ` · ${p.project_name}` : ""}</p>
      <h1 className="text-xl font-semibold">{p.startup_name}</h1>
      <p className="text-[12.5px] text-muted-foreground">{p.funnel_title ?? tr("Candidature")} · {trf("déposée le {date} par {nom}", { date: new Date(p.submitted_at).toLocaleDateString(localeDate()), nom: p.full_name })}</p>
    </header>

    <section className="space-y-3">
      <p className={`text-[13px] rounded-lg p-3 ${p.stage === "accepted" ? "bg-emerald-500/10 text-emerald-800" : p.stage === "rejected" ? "bg-muted" : "bg-primary/5"}`}>{statut}</p>
      <ol className="space-y-2">
        {etapes.map((e, i) => (
          <li key={e.key} className="flex items-center gap-3 text-[13px]">
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${e.fait ? "bg-emerald-600 text-white" : (e as any).courant ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{e.fait ? "✓" : i + 1}</span>
            <span className={(e as any).courant ? "font-semibold" : e.fait ? "" : "text-muted-foreground"}>{e.label}{(e as any).courant ? tr(" — en cours") : ""}</span>
          </li>
        ))}
      </ol>
    </section>

    {p.interview && (
      <section className="rounded-lg border border-border p-3 space-y-1 text-[13px]">
        <h2 className="font-semibold">{tr("Votre entretien")}</h2>
        <p>{new Date(p.interview.scheduled_at).toLocaleString(localeDate(), { dateStyle: "full", timeStyle: "short" })} · {p.interview.duration_minutes} min</p>
        {p.interview.location && <p>{trf("Lieu : {lieu}", { lieu: p.interview.location })}</p>}
        {p.interview.meeting_url && <p>{tr("Visio :")} <a className="text-primary underline" href={p.interview.meeting_url} target="_blank" rel="noreferrer noopener">{p.interview.meeting_url}</a></p>}
      </section>
    )}

    {p.extra_form ? (
      <form onSubmit={envoyer} noValidate className="space-y-4 border-t border-border pt-4">
        <div><h2 className="text-[15px] font-semibold">{tr("Complément demandé")}</h2><p className="text-[12px] text-muted-foreground">{trf("Pour l'étape « {etape} », l'équipe vous demande les informations suivantes. Un seul envoi possible.", { etape: p.current_round?.name ?? "" })}</p></div>
        <FunnelFormRenderer schema={p.extra_form} answers={answers} errors={errors} onChange={(id, v) => setAnswers(a => ({ ...a, [id]: v }))} uploadPrefix={`portail/${p.upload_key}`} />
        {message && <p className="text-[12.5px] text-destructive" role="alert">{message}</p>}
        <button type="submit" disabled={envoi} className="w-full bg-primary text-primary-foreground rounded-lg py-2.5 text-[13px] font-semibold disabled:opacity-60">{envoi ? tr("Envoi…") : tr("Envoyer mes réponses")}</button>
      </form>
    ) : (p.extra_form_done || message) && <p className="text-[12.5px] text-emerald-700">{message || tr("Le complément demandé pour cette étape a bien été reçu.")}</p>}

    <p className="text-[11px] text-muted-foreground">{tr("Ce lien est personnel : ne le partagez pas. Aucune note ni évaluation n'est communiquée ici.")}</p>
  </>);
}
