-- Création de projet par un chef de projet : la relecture du projet tout juste inséré
-- (INSERT … RETURNING / .select()) échouait, la règle de lecture passant par une fonction
-- qui ne voit pas encore la nouvelle ligne. Le propriétaire lit désormais son projet directement.
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='projects' AND policyname='Owners view own projects') THEN
    CREATE POLICY "Owners view own projects" ON public.projects FOR SELECT TO authenticated
      USING (owner_id = auth.uid());
  END IF;
END $do$;
