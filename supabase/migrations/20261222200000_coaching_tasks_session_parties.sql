-- Coaching : les tâches de suivi d'une séance sont visibles par les deux parties
-- (mentor de la séance et entreprise accompagnée), qui peuvent les cocher.
-- Avant : seuls le créateur et l'assigné les voyaient ; l'écran ne renseignant pas d'assigné,
-- l'entreprise ne voyait jamais les tâches que son mentor lui fixait.
CREATE OR REPLACE FUNCTION public.is_coaching_session_party(_uid uuid, _session_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.coaching_sessions s
    WHERE s.id = _session_id
      AND (s.mentor_id = _uid OR public.is_startup_founder(_uid, s.startup_id))
  );
$fn$;

DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='coaching_tasks' AND policyname='Session parties view coaching tasks') THEN
    CREATE POLICY "Session parties view coaching tasks" ON public.coaching_tasks FOR SELECT TO authenticated
      USING (session_id IS NOT NULL AND public.is_coaching_session_party(auth.uid(), session_id));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='coaching_tasks' AND policyname='Session parties update coaching tasks') THEN
    CREATE POLICY "Session parties update coaching tasks" ON public.coaching_tasks FOR UPDATE TO authenticated
      USING (session_id IS NOT NULL AND public.is_coaching_session_party(auth.uid(), session_id))
      WITH CHECK (session_id IS NOT NULL AND public.is_coaching_session_party(auth.uid(), session_id));
  END IF;
END $do$;
