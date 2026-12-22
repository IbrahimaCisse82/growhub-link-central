-- Équipe du projet : le coordinateur affecte chef de projet et bailleur depuis la fiche projet.
-- Il ne lit pas la table des rôles (réservée au super administrateur) : cette fonction lui
-- donne seulement la liste des comptes validés qui ont le rôle demandé.
CREATE OR REPLACE FUNCTION public.list_assignable_users(_role public.app_role)
RETURNS TABLE (user_id uuid, full_name text, email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT p.user_id, p.full_name, p.email
  FROM public.user_roles ur
  JOIN public.profiles p ON p.user_id = ur.user_id AND p.is_approved = true
  WHERE ur.role = _role
    AND public.is_admin_or_coordinator(auth.uid())
  ORDER BY p.full_name
$$;
REVOKE ALL ON FUNCTION public.list_assignable_users(public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.list_assignable_users(public.app_role) TO authenticated;
