-- Tests des funnels de candidature (à exécuter dans une transaction annulée).
-- Résultat attendu : « RESULTAT 1:ok 2:true ok 3:1 4:ok 5:ok 6:0 7:ok 8:ok mail_soumission:1 reprise:1 mail_tour:1 mail_accepte:1
-- eval_voit_candidature:1 tour1_visibles:1 tour2_visibles:1 file_mail_non_admin:0 »
BEGIN;
DO $t$
DECLARE pid uuid; fid uuid; fid2 uuid; rid1 uuid; rid2 uuid; pa uuid; aid uuid; res text := ''; n int; j jsonb; ev1 uuid; ev2 uuid; adm uuid;
BEGIN
  SELECT id INTO pid FROM projects WHERE is_demo = false LIMIT 1;
  SELECT user_id INTO adm FROM user_roles WHERE role = 'super_admin' LIMIT 1;
  SELECT user_id INTO ev1 FROM profiles WHERE user_id NOT IN (SELECT user_id FROM user_roles WHERE role IN ('super_admin','coordinator','evaluator')) LIMIT 1;
  SELECT user_id INTO ev2 FROM profiles WHERE user_id NOT IN (SELECT user_id FROM user_roles WHERE role IN ('super_admin','coordinator','evaluator')) AND user_id <> ev1 LIMIT 1;

  -- Règles du formulaire public
  INSERT INTO application_funnels(project_id, title, slug, status) VALUES (pid, 'T', 'test-funnel-zz', 'draft') RETURNING id INTO fid;
  BEGIN PERFORM set_config('role','anon', true);
    INSERT INTO public_applications(full_name,email,startup_name,funnel_id,answers) VALUES ('A','a@x.sn','S',fid,'{}'); res := res || '1:FAIL ';
  EXCEPTION WHEN others THEN res := res || '1:ok '; END;
  PERFORM set_config('role','postgres', true);
  UPDATE application_funnels SET status='published' WHERE id=fid;
  PERFORM set_config('role','anon', true);
  j := get_public_funnel('TEST-FUNNEL-ZZ');
  res := res || '2:' || coalesce(j->>'is_open','null') || (CASE WHEN j ? 'messages' OR j ? 'thesis' THEN ' FUITE ' ELSE ' ok ' END);
  INSERT INTO public_applications(full_name,email,startup_name,funnel_id,answers,project_id,status) VALUES ('A','A@x.sn','S',fid,'{"q":"r"}', NULL, 'converted');
  BEGIN INSERT INTO public_applications(full_name,email,startup_name,funnel_id,answers) VALUES ('A','a@X.sn','S',fid,'{}'); res := res || '4:FAIL ';
  EXCEPTION WHEN others THEN res := res || '4:ok '; END;
  INSERT INTO funnel_events(funnel_id,event,session_id) VALUES (fid,'view','sess-12345678');
  BEGIN INSERT INTO funnel_events(funnel_id,event,session_id) VALUES (fid,'hack','sess-12345678'); res := res || '5:FAIL ';
  EXCEPTION WHEN others THEN res := res || '5:ok '; END;
  SELECT count(*) INTO n FROM application_funnels; res := res || '6:' || n || ' ';
  PERFORM set_config('role','postgres', true);
  SELECT count(*) INTO n FROM public_applications WHERE funnel_id=fid AND project_id=pid AND status='pending'; res := res || '3:' || n || ' ';
  UPDATE application_funnels SET allow_reapply = true, reapply_after_days = 30 WHERE id = fid;
  BEGIN INSERT INTO public_applications(full_name,email,startup_name,funnel_id,answers) VALUES ('A','a@x.sn','S',fid,'{}'); res := res || '7:FAIL ';
  EXCEPTION WHEN others THEN res := res || '7:ok '; END;
  UPDATE application_funnels SET closes_at = now() - interval '1 minute', opens_at = now() - interval '2 days' WHERE id = fid;
  BEGIN INSERT INTO public_applications(full_name,email,startup_name,funnel_id,answers) VALUES ('B','b@x.sn','S',fid,'{}'); res := res || '8:FAIL ';
  EXCEPTION WHEN others THEN res := res || '8:ok '; END;

  -- E-mails de transition et évaluateurs
  INSERT INTO application_funnels(project_id, title, slug, status, notifications_enabled, messages)
  VALUES (pid, 'Appel Test', 'appel-test-zz', 'published', true,
    '{"submitted":{"subject":"Reçu {{startup}}","body":"Bonjour {{nom}} — {{appel}}"},"next_round":{"subject":"{{startup}} : {{tour}}","body":"x"},"accepted":{"subject":"Retenue","body":"y"}}') RETURNING id INTO fid2;
  INSERT INTO application_rounds(project_id, round_number, name, round_type, is_active) VALUES (pid, 901, 'Pré-sélection T', 'evaluation', true) RETURNING id INTO rid1;
  INSERT INTO application_rounds(project_id, round_number, name, round_type, is_active, peer_visibility) VALUES (pid, 902, 'Comité T', 'committee', true, true) RETURNING id INTO rid2;
  INSERT INTO public_applications(full_name,email,startup_name,funnel_id,answers) VALUES ('Awa Diop','Awa@Test.sn','SolTest',fid2,'{"q":"r"}') RETURNING id INTO pa;
  SELECT count(*) INTO n FROM application_email_jobs WHERE public_application_id = pa AND recipient_email='awa@test.sn' AND subject='Reçu SolTest' AND body = 'Bonjour Awa Diop — Appel Test';
  res := res || 'mail_soumission:' || n || ' ';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated')::text, true);
  aid := convert_public_application(pa);
  SELECT count(*) INTO n FROM applications WHERE id=aid AND funnel_id=fid2 AND answers->>'q'='r' AND current_round_id IS NOT NULL; res := res || 'reprise:' || n || ' ';
  UPDATE applications SET current_round_id = rid1 WHERE id = aid;
  UPDATE applications SET current_round_id = rid2 WHERE id = aid;
  SELECT count(*) INTO n FROM application_email_jobs WHERE application_id = aid AND kind='next_round' AND subject='SolTest : Comité T'; res := res || 'mail_tour:' || n || ' ';
  UPDATE applications SET status='accepted' WHERE id=aid;
  SELECT count(*) INTO n FROM application_email_jobs WHERE application_id = aid AND kind='accepted'; res := res || 'mail_accepte:' || n || ' ';
  UPDATE applications SET current_round_id = rid1, status='screening' WHERE id=aid;
  INSERT INTO application_round_evaluators(round_id,user_id) VALUES (rid1, ev1), (rid1, ev2), (rid2, ev1), (rid2, ev2);
  INSERT INTO application_evaluations(application_id, round_id, evaluator_id, scores, total_score, submitted_at) VALUES (aid, rid1, ev1, '{}', 10, now()), (aid, rid1, ev2, '{}', 20, now()), (aid, rid2, ev2, '{}', 30, now());
  PERFORM set_config('role','authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ev1, 'role','authenticated')::text, true);
  SELECT count(*) INTO n FROM applications WHERE id = aid; res := res || 'eval_voit_candidature:' || n || ' ';
  SELECT count(*) INTO n FROM application_evaluations WHERE application_id = aid AND round_id = rid1; res := res || 'tour1_visibles:' || n || ' ';
  SELECT count(*) INTO n FROM application_evaluations WHERE application_id = aid AND round_id = rid2; res := res || 'tour2_visibles:' || n || ' ';
  SELECT count(*) INTO n FROM application_email_jobs; res := res || 'file_mail_non_admin:' || n || ' ';
  PERFORM set_config('role','postgres', true);
  RAISE EXCEPTION 'RESULTAT %', res;
END $t$;
-- ═══ Résultat
ROLLBACK;
