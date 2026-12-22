-- Espace candidat, formulaire complémentaire et entretiens (transaction annulée).
-- Résultat attendu : « RESULTAT 1:received inconnu:null 2:in_review/form 3:ok 4:fait 5:0 6:mail_entretien 7:entretien_visible sans_notes »
BEGIN;
DO $t$
DECLARE pid uuid; fid uuid; tok uuid; aid uuid; rid uuid; j jsonb; res text := ''; n int; adm uuid; b text;
BEGIN
  SELECT id INTO pid FROM projects WHERE is_demo = false LIMIT 1;
  SELECT user_id INTO adm FROM user_roles WHERE role='super_admin' LIMIT 1;
  INSERT INTO application_funnels(project_id, title, slug, status, notifications_enabled, public_base_url, messages)
  VALUES (pid, 'Portail T', 'portail-test-zz', 'published', true, 'https://test.growhub-managementsystem.online',
    '{"interview":{"subject":"Entretien {{startup}}","body":"Le {{entretien}}. Suivi : {{lien}}"}}') RETURNING id INTO fid;
  INSERT INTO application_rounds(project_id, round_number, name, round_type, is_active, extra_form)
  VALUES (pid, 950, 'Dossier T', 'evaluation', true, '{"sections":[{"id":"s","title":"Plan","fields":[{"id":"bp","type":"file_link","label":"BP","required":true}]}]}') RETURNING id INTO rid;
  PERFORM set_config('role','anon', true);
  tok := submit_public_application(jsonb_build_object('funnel_id', fid, 'full_name','Moussa Sarr','email','moussa.portail@exemple.test','startup_name','TEST-P Solaire','pitch','x','answers','{"a":"b"}'::jsonb));
  j := get_candidate_portal(tok); res := res || '1:' || (j->>'stage') || ' ';
  res := res || 'inconnu:' || coalesce(get_candidate_portal(gen_random_uuid())::text, 'null') || ' ';
  PERFORM set_config('role','postgres', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated')::text, true);
  aid := convert_public_application((SELECT id FROM public_applications WHERE access_token = tok));
  UPDATE applications SET current_round_id = rid WHERE id = aid;
  PERFORM set_config('role','anon', true);
  j := get_candidate_portal(tok);
  res := res || '2:' || (j->>'stage') || (CASE WHEN jsonb_typeof(j->'extra_form') = 'object' THEN '/form ' ELSE '/sans_form ' END);
  PERFORM submit_round_form(tok, '{"bp":"https://drive.google.com/x"}');
  BEGIN PERFORM submit_round_form(tok, '{"bp":"y"}'); res := res || '3:FAIL ';
  EXCEPTION WHEN others THEN res := res || '3:ok '; END;
  j := get_candidate_portal(tok);
  res := res || '4:' || (CASE WHEN (j->>'extra_form_done')::boolean AND jsonb_typeof(j->'extra_form') = 'null' THEN 'fait ' ELSE 'FAIL ' END);
  SELECT count(*) INTO n FROM application_round_submissions; res := res || '5:' || n || ' ';
  PERFORM set_config('role','postgres', true);
  INSERT INTO application_interviews(application_id, round_id, scheduled_at, location) VALUES (aid, rid, '2027-01-15 10:00+00', 'GROW HUB, Dakar');
  SELECT body INTO b FROM application_email_jobs WHERE application_id = aid AND kind='interview';
  res := res || (CASE WHEN b LIKE 'Le 15/01/2027 à 10h00 — GROW HUB, Dakar. Suivi : https://test.growhub-managementsystem.online/candidature/%' THEN '6:mail_entretien ' ELSE '6:FAIL ' END);
  PERFORM set_config('role','anon', true);
  j := get_candidate_portal(tok);
  res := res || (CASE WHEN j->'interview'->>'location' = 'GROW HUB, Dakar' THEN '7:entretien_visible ' ELSE '7:FAIL ' END);
  res := res || (CASE WHEN j::text ~* 'score|recommend|total_score' THEN 'FUITE' ELSE 'sans_notes' END);
  PERFORM set_config('role','postgres', true);
  RAISE EXCEPTION 'RESULTAT %', res;
END $t$;
-- ═══ Résultat
ROLLBACK;
