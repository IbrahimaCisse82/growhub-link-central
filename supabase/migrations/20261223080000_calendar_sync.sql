-- Synchronisation dans les deux sens avec Google Agenda et Microsoft Outlook / 365.
-- GROW HUB → agenda : les éléments datés de l'utilisateur sont créés, modifiés et retirés dans un agenda « GROW HUB » dédié.
-- Agenda → GROW HUB : les créneaux occupés (sans titre) sont importés ; un élément supprimé dans l'agenda n'est pas recréé.
-- Les jetons d'accès sont chiffrés par la fonction serveur (AES-GCM) et ne sont jamais lisibles depuis l'application.

-- 1. Éléments datés d'un utilisateur (factorisé : lien d'abonnement et synchronisation lisent la même liste)
CREATE OR REPLACE FUNCTION public.calendar_items_for_user(_user uuid)
RETURNS TABLE (uid text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean, location text, url text, description text, updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid := _user; debut date := current_date - 60; fin date := current_date + 365;
BEGIN
  IF u IS NULL THEN RETURN; END IF;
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
REVOKE EXECUTE ON FUNCTION public.calendar_items_for_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calendar_items_for_user(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.calendar_feed_items(_token text)
RETURNS TABLE (uid text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean, location text, url text, description text, updated_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT user_id INTO u FROM public.calendar_feed_tokens WHERE token = _token;
  IF u IS NULL THEN RETURN; END IF;
  UPDATE public.calendar_feed_tokens SET last_used_at = now() WHERE user_id = u;
  RETURN QUERY SELECT * FROM public.calendar_items_for_user(u);
END $$;
REVOKE EXECUTE ON FUNCTION public.calendar_feed_items(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calendar_feed_items(text) TO service_role;

-- 2. Connexions aux agendas (une par fournisseur et par utilisateur)
CREATE TABLE IF NOT EXISTS public.calendar_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google', 'microsoft')),
  account_email text,
  refresh_token_enc text NOT NULL,
  access_token_enc text,
  token_expires_at timestamptz,
  external_calendar_id text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'erreur', 'revoque')),
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);
ALTER TABLE public.calendar_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.calendar_connections FROM anon, authenticated;

-- États OAuth en attente (10 minutes), éléments synchronisés, créneaux occupés importés
CREATE TABLE IF NOT EXISTS public.calendar_oauth_states (
  state text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google', 'microsoft')),
  return_to text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.calendar_oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.calendar_oauth_states FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.calendar_sync_items (
  connection_id uuid NOT NULL REFERENCES public.calendar_connections(id) ON DELETE CASCADE,
  item_uid text NOT NULL,
  external_id text NOT NULL,
  content_hash text NOT NULL,
  deleted_externally boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (connection_id, item_uid)
);
ALTER TABLE public.calendar_sync_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.calendar_sync_items FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.calendar_external_busy (
  connection_id uuid NOT NULL REFERENCES public.calendar_connections(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  PRIMARY KEY (connection_id, starts_at, ends_at)
);
CREATE INDEX IF NOT EXISTS calendar_external_busy_user_idx ON public.calendar_external_busy (user_id, starts_at);
ALTER TABLE public.calendar_external_busy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.calendar_external_busy FROM anon, authenticated;

-- 3. Lecture côté application (sans les jetons)
CREATE OR REPLACE FUNCTION public.my_calendar_connections()
RETURNS TABLE (provider text, account_email text, status text, last_sync_at timestamptz, last_error text, created_at timestamptz, nb_elements bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.provider, c.account_email, c.status, c.last_sync_at, c.last_error, c.created_at,
         (SELECT count(*) FROM public.calendar_sync_items s WHERE s.connection_id = c.id AND NOT s.deleted_externally)
  FROM public.calendar_connections c WHERE c.user_id = auth.uid() ORDER BY c.provider
$$;
REVOKE EXECUTE ON FUNCTION public.my_calendar_connections() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_calendar_connections() TO authenticated;

-- Créneaux occupés : les siens, ou ceux d'un autre utilisateur pour planifier (équipe GROW HUB et mentors), sans titre
CREATE OR REPLACE FUNCTION public.external_busy_slots(_user uuid, _from timestamptz, _to timestamptz)
RETURNS TABLE (starts_at timestamptz, ends_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF _user <> auth.uid() AND NOT (public.is_admin_or_coordinator(auth.uid())
       OR public.has_role(auth.uid(), 'project_manager'::app_role) OR public.has_role(auth.uid(), 'staff'::app_role)
       OR public.has_role(auth.uid(), 'mentor'::app_role)) THEN
    RAISE EXCEPTION 'Accès refusé';
  END IF;
  IF _to - _from > interval '93 days' THEN RAISE EXCEPTION 'Période limitée à 3 mois'; END IF;
  RETURN QUERY SELECT DISTINCT b.starts_at, b.ends_at FROM public.calendar_external_busy b
    WHERE b.user_id = _user AND b.ends_at > _from AND b.starts_at < _to ORDER BY 1;
END $$;
REVOKE EXECUTE ON FUNCTION public.external_busy_slots(uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.external_busy_slots(uuid, timestamptz, timestamptz) TO authenticated;

-- 4. Synchronisation automatique toutes les 15 minutes
-- À lancer une fois par environnement : select public.setup_calendar_sync_cron('https://<projet>.supabase.co/functions/v1');
CREATE OR REPLACE FUNCTION public.setup_calendar_sync_cron(_functions_url text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE entete text;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_or_coordinator(auth.uid()) THEN RAISE EXCEPTION 'Réservé à l''administration'; END IF;
  IF to_regnamespace('cron') IS NULL OR to_regnamespace('net') IS NULL THEN RETURN 'pg_cron ou pg_net absent'; END IF;
  IF EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'application_email_cron_secret') THEN
    entete := 'jsonb_build_object(''Content-Type'',''application/json'',''x-cron-secret'',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name=''application_email_cron_secret''))';
  ELSE
    RETURN 'Aucun secret dans le coffre (application_email_cron_secret)';
  END IF;
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'calendar-sync';
  PERFORM cron.schedule('calendar-sync', '*/15 * * * *', format(
    $c$SELECT net.http_post(url := %L, headers := %s, body := '{"action":"sync"}'::jsonb)
       WHERE EXISTS (SELECT 1 FROM public.calendar_connections WHERE status <> 'revoque')$c$,
    rtrim(_functions_url, '/') || '/calendar-sync', entete));
  DELETE FROM public.calendar_oauth_states WHERE created_at < now() - interval '1 day';
  RETURN 'Synchronisation des agendas planifiée toutes les 15 minutes';
END $$;
REVOKE EXECUTE ON FUNCTION public.setup_calendar_sync_cron(text) FROM PUBLIC, anon;
