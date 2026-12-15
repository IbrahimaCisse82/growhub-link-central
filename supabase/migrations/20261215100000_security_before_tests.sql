-- Corrections de sécurité avant les tests.

-- 1. profiles_safe : la vue (propriétaire postgres, donc hors RLS) donnait à tous, y compris
--    aux visiteurs non connectés, les droits INSERT / UPDATE / DELETE. Une vue simple étant
--    modifiable, un anonyme pouvait réécrire les profils approuvés. Lecture seule, connectés seulement.
REVOKE ALL ON public.profiles_safe FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profiles_safe TO authenticated;
ALTER VIEW public.profiles_safe SET (security_barrier = true);

-- 2. Compte démo : créé super_admin avec un mot de passe écrit dans le dépôt public
--    (migration 20260428200725). S'il a encore ce mot de passe, on le remplace par un mot de
--    passe aléatoire inconnu et on lui retire tout rôle autre que demo_user.
DO $$
DECLARE
  _uid uuid;
BEGIN
  SELECT id INTO _uid FROM auth.users
  WHERE email = 'demo@growhub.app'
    AND encrypted_password = extensions.crypt('Demo2026!', encrypted_password);
  IF _uid IS NULL THEN
    RETURN;
  END IF;
  UPDATE auth.users
     SET encrypted_password = extensions.crypt(encode(extensions.gen_random_bytes(32), 'base64'), extensions.gen_salt('bf')),
         updated_at = now()
   WHERE id = _uid;
  DELETE FROM public.user_roles WHERE user_id = _uid AND role <> 'demo_user';
  INSERT INTO public.user_roles (user_id, role) VALUES (_uid, 'demo_user') ON CONFLICT DO NOTHING;
  RAISE NOTICE 'Compte démo sécurisé (mot de passe public remplacé, rôles réduits à demo_user).';
END $$;

-- 3. Espace des exports RGPD : les règles d'accès existent (migration 20260603200713)
--    mais l'espace lui-même n'était créé nulle part. Privé.
INSERT INTO storage.buckets (id, name, public)
VALUES ('gdpr-exports', 'gdpr-exports', false)
ON CONFLICT (id) DO UPDATE SET public = false;
