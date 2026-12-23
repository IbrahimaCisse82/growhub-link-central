-- E-mails candidats : envoi automatique (par funnel, au choix) et suivi d'ouverture
ALTER TABLE public.application_funnels ADD COLUMN IF NOT EXISTS auto_send boolean NOT NULL DEFAULT false;

ALTER TABLE public.application_email_jobs
  ADD COLUMN IF NOT EXISTS tracking_token text NOT NULL DEFAULT encode(gen_random_bytes(16), 'hex'),
  ADD COLUMN IF NOT EXISTS opened_at timestamptz,
  ADD COLUMN IF NOT EXISTS open_count integer NOT NULL DEFAULT 0;

-- Ouverture signalée par le pixel (fonction serveur email-open) : jeton propre à chaque e-mail
CREATE OR REPLACE FUNCTION public.record_application_email_open(_job uuid, _token text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  UPDATE public.application_email_jobs
     SET opened_at = COALESCE(opened_at, now()), open_count = open_count + 1
   WHERE id = _job AND tracking_token = _token AND status = 'sent';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_application_email_open(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_application_email_open(uuid, text) TO service_role;

-- Planification (toutes les 5 minutes) : appelle dispatch-application-emails en mode automatique.
-- Le secret partagé est lu dans le coffre (vault) : 'application_email_cron_secret' (en-tête x-cron-secret,
-- vérifié par la fonction via verify_application_email_cron_secret), sinon la clé de service
-- déjà utilisée par la file d'e-mails ('email_queue_service_role_key').
-- À lancer une fois par environnement par un administrateur : select public.setup_application_email_cron('https://<projet>.supabase.co/functions/v1');
CREATE OR REPLACE FUNCTION public.setup_application_email_cron(_functions_url text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE entete text;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_or_coordinator(auth.uid()) THEN RAISE EXCEPTION 'Réservé à l''administration'; END IF;
  IF to_regnamespace('cron') IS NULL OR to_regnamespace('net') IS NULL THEN RETURN 'pg_cron ou pg_net absent : envoi automatique impossible sur cette base'; END IF;
  IF EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'application_email_cron_secret') THEN
    entete := 'jsonb_build_object(''Content-Type'',''application/json'',''x-cron-secret'',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name=''application_email_cron_secret''))';
  ELSIF EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'email_queue_service_role_key') THEN
    entete := 'jsonb_build_object(''Content-Type'',''application/json'',''Authorization'',''Bearer ''||(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name=''email_queue_service_role_key''))';
  ELSE
    RETURN 'Aucun secret dans le coffre (application_email_cron_secret ou email_queue_service_role_key)';
  END IF;
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'dispatch-application-emails';
  PERFORM cron.schedule('dispatch-application-emails', '*/5 * * * *', format(
    $c$SELECT net.http_post(url := %L, headers := %s, body := '{"mode":"auto"}'::jsonb)
       WHERE EXISTS (SELECT 1 FROM public.application_email_jobs j JOIN public.application_funnels f ON f.id = j.funnel_id
                     WHERE j.status = 'queued' AND f.auto_send)$c$,
    rtrim(_functions_url, '/') || '/dispatch-application-emails', entete));
  RETURN 'Envoi automatique planifié toutes les 5 minutes';
END $$;
REVOKE EXECUTE ON FUNCTION public.setup_application_email_cron(text) FROM PUBLIC, anon;

-- Vérification du secret de la tâche planifiée par la fonction serveur (comparaison avec le coffre),
-- pour ne pas avoir à déclarer de secret côté fonction.
CREATE OR REPLACE FUNCTION public.verify_application_email_cron_secret(_secret text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _secret IS NOT NULL AND length(_secret) >= 32
     AND EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'application_email_cron_secret' AND decrypted_secret = _secret)
$$;
REVOKE EXECUTE ON FUNCTION public.verify_application_email_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_application_email_cron_secret(text) TO service_role;
