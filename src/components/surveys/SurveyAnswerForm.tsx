import { useState } from "react";
import GhButton from "@/components/shared/GhButton";
import { Textarea } from "@/components/ui/textarea";
import { useSubmitSurveyResponse } from "@/hooks/useSurveys";

/** Formulaire de réponse : note de 1 à 5 et commentaire libre (modèle de données des enquêtes). */
export default function SurveyAnswerForm({ surveyId, userId }: { surveyId: string; userId: string }) {
  const submit = useSubmitSurveyResponse();
  const [rating, setRating] = useState(0);
  const [feedback, setFeedback] = useState("");

  return (
    <div className="mb-4 p-3 rounded-lg border border-primary/30 bg-primary/5">
      <div className="text-[12px] font-semibold text-foreground mb-2">Votre réponse</div>
      <div className="flex items-center gap-1 mb-2" role="radiogroup" aria-label="Note sur 5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} sur 5`}
            onClick={() => setRating(n)}
            className={`text-xl leading-none ${n <= rating ? "text-amber-500" : "text-muted-foreground/40"} hover:scale-110 transition-transform`}>
            ★
          </button>
        ))}
        <span className="ml-2 text-[11px] text-muted-foreground">{rating ? `${rating}/5` : "Choisissez une note"}</span>
      </div>
      <Textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={3} placeholder="Votre commentaire (facultatif)" />
      <div className="mt-2 flex justify-end">
        <GhButton disabled={!rating || submit.isPending}
          onClick={() => submit.mutate({ survey_id: surveyId, respondent_id: userId, rating, feedback: feedback.trim() || undefined })}>
          {submit.isPending ? "Envoi…" : "Envoyer ma réponse"}
        </GhButton>
      </div>
    </div>
  );
}
