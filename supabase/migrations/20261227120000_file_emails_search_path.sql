-- La configuration e-mail de Lovable (27/12) a recréé les fonctions de la file d'e-mails sans search_path figé.
-- On le refige (même correction que 20261226100000) ; sans effet là où les fonctions n'existent pas.
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.move_to_dlq(text, text, bigint, jsonb)', 'public.read_email_batch(text, integer, integer)',
                           'public.enqueue_email(text, jsonb)', 'public.delete_email(text, bigint)'] LOOP
    IF to_regprocedure(f) IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = %L', f, '');
    END IF;
  END LOOP;
END $$;
