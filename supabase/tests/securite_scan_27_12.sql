-- Règles de sécurité du 27/12 (migration security_fix_suspension_and_access_rules).
-- Tout se passe dans un bloc qui se termine par une erreur volontaire : rien n'est enregistré.
-- Attendu : « RESULTATS » avec uniquement des « ok ».
DO $$
DECLARE
  u uuid := (SELECT user_id FROM public.user_roles WHERE role = 'super_admin' LIMIT 1);
  autre uuid := gen_random_uuid();
  r text := '';
  n bigint;
  po uuid; pg uuid; p uuid; p2 uuid; emp uuid; st uuid; s uuid; e1 uuid; e2 uuid; l uuid;
  jnl uuid := (SELECT id FROM public.accounting_journals LIMIT 1);
  fy uuid := (SELECT id FROM public.accounting_fiscal_years WHERE status <> 'closed' LIMIT 1);
  claims text;
BEGIN
  claims := json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal2')::text;
  PERFORM set_config('request.jwt.claims', claims, true);
  PERFORM set_config('request.jwt.claim.sub', u::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  -- 1. Compte suspendu
  UPDATE public.profiles SET is_suspended = true WHERE user_id = u;
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.accounting_accounts;
  r := r || format(' suspendu-ne-lit-rien=%s', CASE WHEN n = 0 THEN 'ok' ELSE 'ECHEC' END);
  SELECT count(*) INTO n FROM public.profiles WHERE user_id = u;
  r := r || format(' suspendu-lit-son-profil=%s', CASE WHEN n = 1 THEN 'ok' ELSE 'ECHEC' END);
  SELECT count(*) INTO n FROM public.profiles_safe;
  r := r || format(' suspendu-sans-annuaire=%s', CASE WHEN n = 0 THEN 'ok' ELSE 'ECHEC' END);
  BEGIN
    INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES (gen_random_uuid(), u);
    r := r || ' suspendu-rejoint-conversation=ECHEC';
  EXCEPTION WHEN insufficient_privilege THEN r := r || ' suspendu-rejoint-conversation=ok'; END;
  BEGIN
    PERFORM public.start_conversation(autre);
    r := r || ' suspendu-demarre-conversation=ECHEC';
  EXCEPTION WHEN insufficient_privilege THEN r := r || ' suspendu-demarre-conversation=ok'; END;
  RESET ROLE;
  UPDATE public.profiles SET is_suspended = false WHERE user_id = u;

  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.accounting_accounts;
  r := r || format(' actif-lit=%s', CASE WHEN n > 0 THEN 'ok' ELSE 'ECHEC' END);
  -- Super Admin : destination de webhook permise
  BEGIN
    INSERT INTO public.webhook_configs (name, url, event_type, created_by) VALUES ('t', 'https://example.com/h', '*', u);
    r := r || ' webhook-super-admin=ok';
  EXCEPTION WHEN insufficient_privilege THEN r := r || ' webhook-super-admin=ECHEC'; END;
  BEGIN
    INSERT INTO public.data_export_requests (user_id, requested_at) VALUES (u, '2000-01-01');
    r := r || ' export-date-forgee=ECHEC';
  EXCEPTION WHEN insufficient_privilege THEN r := r || ' export-date-forgee=ok'; END;
  INSERT INTO public.account_deletion_requests (user_id, requested_at, scheduled_for) VALUES (u, '2000-01-01', '2000-01-02');
  RESET ROLE;

  -- 5. Comptabilité : une ligne validée ne part pas vers un brouillon
  INSERT INTO public.accounting_entries (label, journal_id, fiscal_year_id, entry_date, status)
    VALUES ('t1', jnl, fy, '2026-06-01', 'brouillon') RETURNING id INTO e1;
  INSERT INTO public.accounting_entry_lines (entry_id, account_code, debit, credit) VALUES (e1, '6311', 100, 0) RETURNING id INTO l;
  INSERT INTO public.accounting_entry_lines (entry_id, account_code, debit, credit) VALUES (e1, '4011', 0, 100);
  UPDATE public.accounting_entries SET status = 'validee' WHERE id = e1;
  INSERT INTO public.accounting_entries (label, journal_id, fiscal_year_id, entry_date, status)
    VALUES ('t2', jnl, fy, '2026-06-01', 'brouillon') RETURNING id INTO e2;
  BEGIN
    UPDATE public.accounting_entry_lines SET entry_id = e2 WHERE id = l;
    r := r || ' ligne-validee-deplacee=ECHEC';
  EXCEPTION WHEN raise_exception THEN r := r || ' ligne-validee-deplacee=ok'; END;

  -- 6. Coaching : une seule confirmation
  INSERT INTO public.startups (name, founder_id) VALUES ('t', u) RETURNING id INTO st;
  INSERT INTO public.coaching_sessions (mentor_id, startup_id, title, scheduled_at) VALUES (u, st, 'SessionTest', now()) RETURNING id INTO s;
  UPDATE public.coaching_sessions SET status = 'confirmed' WHERE id = s;
  UPDATE public.coaching_sessions SET status = 'planned', confirmation_notified_at = NULL WHERE id = s;
  UPDATE public.coaching_sessions SET status = 'confirmed' WHERE id = s;
  SELECT count(*) INTO n FROM public.notifications WHERE user_id = u AND content LIKE '%SessionTest%est confirmée%';
  r := r || format(' confirmation-unique=%s', CASE WHEN n = 1 THEN 'ok' ELSE 'ECHEC(' || n || ')' END);

  -- 7. Le même compte sans rôle d'administration : chef de projet et RH
  DELETE FROM public.user_roles WHERE user_id = u;
  INSERT INTO public.user_roles (user_id, role) VALUES (u, 'project_manager'), (u, 'staff');
  INSERT INTO public.portfolios (name, code) VALUES ('t', 'T-SEC') RETURNING id INTO po;
  INSERT INTO public.programs (name, code, portfolio_id) VALUES ('t', 'T-SEC', po) RETURNING id INTO pg;
  INSERT INTO public.projects (name, program_id, owner_id, validation_status, description) VALUES ('valide', pg, u, 'validated', 'a') RETURNING id INTO p;
  INSERT INTO public.projects (name, program_id, owner_id, validation_status, description) VALUES ('brouillon', pg, u, 'draft', 'a') RETURNING id INTO p2;
  INSERT INTO public.hr_employees (matricule, prenom, nom, user_id) VALUES ('T-SEC', 'T', 'T', u) RETURNING id INTO emp;
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.projects SET description = 'b' WHERE id = p;
    r := r || ' projet-valide-modifie=ECHEC';
  EXCEPTION WHEN insufficient_privilege THEN r := r || ' projet-valide-modifie=ok'; END;
  BEGIN
    UPDATE public.projects SET validation_status = 'draft' WHERE id = p;
    r := r || ' projet-devalide=ECHEC';
  EXCEPTION WHEN insufficient_privilege THEN r := r || ' projet-devalide=ok'; END;
  UPDATE public.projects SET description = 'b', validation_status = 'pending_review' WHERE id = p2;
  GET DIAGNOSTICS n = ROW_COUNT;
  r := r || format(' brouillon-modifiable=%s', CASE WHEN n = 1 THEN 'ok' ELSE 'ECHEC' END);
  BEGIN
    INSERT INTO public.hr_exits (employee_id, date_sortie, motif) VALUES (emp, current_date, 'demission');
    r := r || ' propre-sortie=ECHEC';
  EXCEPTION WHEN insufficient_privilege THEN r := r || ' propre-sortie=ok'; END;
  BEGIN
    UPDATE public.hr_employees SET user_id = NULL WHERE id = emp;
    r := r || ' fiche-detachee=ECHEC';
  EXCEPTION WHEN insufficient_privilege THEN r := r || ' fiche-detachee=ok'; END;
  r := r || format(' sonde-autrui=%s', CASE WHEN NOT public.can_access_project(autre, p) AND NOT public.can_edit_project(autre, p) THEN 'ok' ELSE 'ECHEC' END);
  r := r || format(' controle-sur-soi=%s', CASE WHEN public.can_access_project(u, p) THEN 'ok' ELSE 'ECHEC' END);
  SELECT count(*) INTO n FROM public.projects WHERE id = p;
  r := r || format(' chef-de-projet-lit=%s', CASE WHEN n = 1 THEN 'ok' ELSE 'ECHEC' END);
  BEGIN
    INSERT INTO public.webhook_configs (name, url, event_type, created_by) VALUES ('t2', 'https://example.com/h', '*', u);
    r := r || ' webhook-autre-role=ECHEC';
  EXCEPTION WHEN insufficient_privilege THEN r := r || ' webhook-autre-role=ok'; END;
  SELECT count(*) INTO n FROM public.account_deletion_requests WHERE user_id = u AND scheduled_for > now() + interval '29 days';
  r := r || format(' suppression-date-systeme=%s', CASE WHEN n = 1 THEN 'ok' ELSE 'ECHEC' END);
  RESET ROLE;

  RAISE EXCEPTION 'RESULTATS:%', r;
END $$;
