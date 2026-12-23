-- Agenda par abonnement : chaque utilisateur obtient un lien privé (jeton) qu'il ajoute dans
-- Google Agenda (« À partir de l'URL ») ou Outlook (« S'abonner à partir du web »). Mise à jour automatique.
CREATE TABLE IF NOT EXISTS public.calendar_feed_tokens (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(24), 'hex'),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
ALTER TABLE public.calendar_feed_tokens ENABLE ROW LEVEL SECURITY;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='calendar_feed_tokens' AND policyname='calendar_token_own') THEN
    CREATE POLICY calendar_token_own ON public.calendar_feed_tokens FOR SELECT TO authenticated USING (user_id = auth.uid());
  END IF;
END $do$;

-- Créer (ou régénérer, ce qui invalide l'ancien lien) son jeton d'agenda
CREATE OR REPLACE FUNCTION public.my_calendar_token(_regenerate boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF _regenerate THEN DELETE FROM public.calendar_feed_tokens WHERE user_id = auth.uid(); END IF;
  INSERT INTO public.calendar_feed_tokens(user_id) VALUES (auth.uid()) ON CONFLICT (user_id) DO NOTHING;
  SELECT token INTO t FROM public.calendar_feed_tokens WHERE user_id = auth.uid();
  RETURN t;
END $$;
REVOKE EXECUTE ON FUNCTION public.my_calendar_token(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_calendar_token(boolean) TO authenticated;

-- Éléments datés de l'utilisateur (60 jours passés → 1 an à venir), lus par la fonction serveur calendar-feed
CREATE OR REPLACE FUNCTION public.calendar_feed_items(_token text)
RETURNS TABLE (uid text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean, location text, url text, description text, updated_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid; debut date := current_date - 60; fin date := current_date + 365;
BEGIN
  SELECT user_id INTO u FROM public.calendar_feed_tokens WHERE token = _token;
  IF u IS NULL THEN RETURN; END IF;
  UPDATE public.calendar_feed_tokens SET last_used_at = now() WHERE user_id = u;

  RETURN QUERY
  -- Entretiens de candidature (membres du jury ou planificateur)
  SELECT 'interview-' || i.id, 'Entretien : ' || COALESCE(st.name, pa.startup_name, 'candidature'), i.scheduled_at,
         i.scheduled_at + make_interval(mins => COALESCE(i.duration_minutes, 60)), false, i.location, i.meeting_url,
         'Entretien de sélection', i.updated_at
  FROM public.application_interviews i
  LEFT JOIN public.applications a ON a.id = i.application_id
  LEFT JOIN public.startups st ON st.id = a.startup_id
  LEFT JOIN public.public_applications pa ON pa.id = a.public_application_id
  WHERE (u = ANY (COALESCE(i.interviewers, '{}')) OR i.created_by = u)
    AND COALESCE(i.status, '') NOT IN ('cancelled', 'annule')
    AND i.scheduled_at::date BETWEEN debut AND fin
  UNION ALL
  -- Séances de coaching (mentor, fondateur ou membre de la startup)
  SELECT 'coaching-' || c.id, 'Coaching : ' || c.title, c.scheduled_at,
         c.scheduled_at + make_interval(mins => COALESCE(c.duration_minutes, 60)), false, NULL, c.meeting_url, c.description, c.updated_at
  FROM public.coaching_sessions c LEFT JOIN public.startups s ON s.id = c.startup_id
  WHERE (c.mentor_id = u OR s.founder_id = u OR public.is_startup_member(u, c.startup_id))
    AND c.status::text NOT IN ('cancelled', 'annule', 'canceled')
    AND c.scheduled_at::date BETWEEN debut AND fin
  UNION ALL
  -- Événements (inscrit ou organisateur)
  SELECT 'event-' || e.id, e.title, e.start_at, COALESCE(e.end_at, e.start_at + interval '1 hour'), false, e.location, e.meeting_url, e.description, e.updated_at
  FROM public.events e
  WHERE (e.organizer_id = u OR EXISTS (SELECT 1 FROM public.event_registrations r WHERE r.event_id = e.id AND r.user_id = u))
    AND e.start_at::date BETWEEN debut AND fin
  UNION ALL
  -- Tâches assignées (journée entière à l'échéance)
  SELECT 'task-' || t.id, CASE WHEN t.status::text IN ('done', 'termine', 'completed') THEN '✓ ' ELSE '' END || 'Tâche : ' || t.title,
         t.due_date::timestamptz, (t.due_date + 1)::timestamptz, true, NULL, NULL, t.description, t.updated_at
  FROM public.tasks t
  WHERE t.assignee_id = u AND t.due_date BETWEEN debut AND fin
  UNION ALL
  -- Jalons des projets que l'utilisateur pilote
  SELECT 'milestone-' || m.id, 'Jalon : ' || m.title, m.due_date::timestamptz, (m.due_date + 1)::timestamptz, true, NULL, NULL, m.description, m.created_at
  FROM public.milestones m
  WHERE m.due_date BETWEEN debut AND fin AND m.completed_at IS NULL
    AND (public.can_edit_project(u, m.project_id) OR public.is_admin_or_coordinator(u));
END $$;
REVOKE EXECUTE ON FUNCTION public.calendar_feed_items(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calendar_feed_items(text) TO service_role;
