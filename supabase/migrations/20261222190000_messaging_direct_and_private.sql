-- Messagerie : messages directs et canaux privés pour tous les profils.

-- 1) Le créateur d'un canal (privé compris) le voit et s'y inscrit.
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='channels' AND policyname='Creators view own channels') THEN
    CREATE POLICY "Creators view own channels" ON public.channels FOR SELECT TO authenticated
      USING (created_by = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='channel_members' AND policyname='Creators join own channels') THEN
    CREATE POLICY "Creators join own channels" ON public.channel_members FOR INSERT TO authenticated
      WITH CHECK (auth.uid() = user_id AND EXISTS (
        SELECT 1 FROM public.channels c WHERE c.id = channel_id AND c.created_by = auth.uid()));
  END IF;
END $do$;

-- 2) Contacts joignables en message direct :
--    équipe (admin, coordinateur, staff, chef de projet) pour tous ; l'équipe joint tout le monde ;
--    le mentor ses entreprises appariées, l'entreprise ses mentors appariés.
CREATE OR REPLACE FUNCTION public.list_dm_contacts()
RETURNS TABLE(user_id uuid, full_name text, role_label text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $fn$
  WITH me AS (SELECT auth.uid() AS uid),
  team AS (
    SELECT DISTINCT ur.user_id FROM public.user_roles ur
    WHERE ur.role::text IN ('super_admin','coordinator','staff','project_manager')
  ),
  allowed AS (
    SELECT t.user_id FROM team t
    UNION
    SELECT p.user_id FROM public.profiles p, me
      WHERE public.is_admin_or_coordinator(me.uid) OR EXISTS (SELECT 1 FROM team WHERE team.user_id = me.uid)
    UNION
    SELECT s.founder_id FROM public.mentor_matches mm JOIN public.startups s ON s.id = mm.startup_id, me
      WHERE mm.mentor_id = me.uid AND mm.status = 'active' AND s.founder_id IS NOT NULL
    UNION
    SELECT mm.mentor_id FROM public.mentor_matches mm JOIN public.startups s ON s.id = mm.startup_id, me
      WHERE s.founder_id = me.uid AND mm.status = 'active'
  )
  SELECT p.user_id, COALESCE(NULLIF(p.full_name, ''), 'Utilisateur') AS full_name,
         (SELECT string_agg(DISTINCT ur.role::text, ',') FROM public.user_roles ur WHERE ur.user_id = p.user_id) AS role_label
  FROM allowed a JOIN public.profiles p ON p.user_id = a.user_id, me
  WHERE a.user_id IS NOT NULL AND a.user_id <> me.uid AND COALESCE(p.is_approved, true)
    -- comptes de démonstration et comptes réels ne se croisent pas
    AND public.is_demo_user(p.user_id) = public.is_demo_user(me.uid)
  ORDER BY 2;
$fn$;

-- 3) Ouvre (ou retrouve) la conversation directe avec un contact autorisé.
CREATE OR REPLACE FUNCTION public.open_direct_channel(_other uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  _me uuid := auth.uid();
  _id uuid;
  _my_name text;
  _other_name text;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'Non authentifié' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.list_dm_contacts() c WHERE c.user_id = _other) THEN
    RAISE EXCEPTION 'Ce contact n''est pas joignable en message direct' USING ERRCODE = '42501';
  END IF;
  SELECT c.id INTO _id FROM public.channels c
   WHERE c.channel_type = 'direct'
     AND EXISTS (SELECT 1 FROM public.channel_members m WHERE m.channel_id = c.id AND m.user_id = _me)
     AND EXISTS (SELECT 1 FROM public.channel_members m WHERE m.channel_id = c.id AND m.user_id = _other)
     AND (SELECT count(*) FROM public.channel_members m WHERE m.channel_id = c.id) = 2
   LIMIT 1;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  SELECT COALESCE(NULLIF(full_name, ''), 'Moi') INTO _my_name FROM public.profiles WHERE user_id = _me;
  SELECT COALESCE(NULLIF(full_name, ''), 'Contact') INTO _other_name FROM public.profiles WHERE user_id = _other;
  INSERT INTO public.channels (name, channel_type, created_by, icon)
  VALUES (COALESCE(_my_name, 'Moi') || ' · ' || COALESCE(_other_name, 'Contact'), 'direct', _me, '💬')
  RETURNING id INTO _id;
  INSERT INTO public.channel_members (channel_id, user_id, role) VALUES (_id, _me, 'owner'), (_id, _other, 'member');
  RETURN _id;
END;
$fn$;

REVOKE ALL ON FUNCTION public.list_dm_contacts() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.open_direct_channel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_dm_contacts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.open_direct_channel(uuid) TO authenticated;
