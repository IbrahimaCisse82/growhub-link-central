-- Webhooks envoyés automatiquement (et non plus seulement au clic) + abonnements Zapier (REST Hooks)
-- 1) Secret générique des tâches planifiées (même entrée du coffre que les e-mails candidats)
CREATE OR REPLACE FUNCTION public.verify_cron_secret(_secret text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.verify_application_email_cron_secret(_secret)
$$;
REVOKE EXECUTE ON FUNCTION public.verify_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_cron_secret(text) TO service_role;

-- 2) Origine de l'abonnement (application ou Zapier via l'API publique)
ALTER TABLE public.webhook_configs ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'app';

-- 3) Planification : chaque minute, s'il reste des événements non transmis et au moins un webhook actif
CREATE OR REPLACE FUNCTION public.setup_domain_webhooks_cron(_functions_url text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE entete text;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_or_coordinator(auth.uid()) THEN RAISE EXCEPTION 'Réservé à l''administration'; END IF;
  IF to_regnamespace('cron') IS NULL OR to_regnamespace('net') IS NULL THEN RETURN 'pg_cron ou pg_net absent'; END IF;
  IF EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'application_email_cron_secret') THEN
    entete := 'jsonb_build_object(''Content-Type'',''application/json'',''x-cron-secret'',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name=''application_email_cron_secret''))';
  ELSIF EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'email_queue_service_role_key') THEN
    entete := 'jsonb_build_object(''Content-Type'',''application/json'',''Authorization'',''Bearer ''||(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name=''email_queue_service_role_key''))';
  ELSE
    RETURN 'Aucun secret dans le coffre';
  END IF;
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'dispatch-domain-webhooks';
  PERFORM cron.schedule('dispatch-domain-webhooks', '* * * * *', format(
    $c$SELECT net.http_post(url := %L, headers := %s, body := '{}'::jsonb)
       WHERE EXISTS (SELECT 1 FROM public.domain_events WHERE webhook_dispatched_at IS NULL)
         AND EXISTS (SELECT 1 FROM public.webhook_configs WHERE is_active)$c$,
    rtrim(_functions_url, '/') || '/dispatch-domain-webhooks', entete));
  RETURN 'Webhooks transmis automatiquement chaque minute';
END $$;
REVOKE EXECUTE ON FUNCTION public.setup_domain_webhooks_cron(text) FROM PUBLIC, anon;
