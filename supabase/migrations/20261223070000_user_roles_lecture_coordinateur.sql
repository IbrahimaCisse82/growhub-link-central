-- Le coordinateur gère les comptes (écran Utilisateurs) : il doit voir les rôles
-- de chacun. Lecture seule, session à double authentification (aal2) exigée.
-- La modification des rôles reste réservée au super admin (politique existante).
drop policy if exists "Coordinators can view all roles" on public.user_roles;
create policy "Coordinators can view all roles"
  on public.user_roles for select to authenticated
  using (public.has_role(auth.uid(), 'coordinator'::app_role) and public.session_aal2());
