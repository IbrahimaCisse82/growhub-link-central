-- Fuite de droits : la compatibilité « rôle global » de has_scoped_role répondait oui pour
-- toute portée. Effets : tout bailleur et tout chef de projet lisaient toutes les subventions ;
-- tout chef de projet gérait le plan de travail, les activités et la prospection partenaires
-- de tous les projets. Désormais une portée demandée (projet, subvention…) exige une
-- affectation explicite ; le rôle global ne vaut que pour une question sans portée.
CREATE OR REPLACE FUNCTION public.has_scoped_role(_user_id uuid, _role app_role, _scope_type text DEFAULT NULL::text, _scope_id uuid DEFAULT NULL::uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.role_assignments
    WHERE user_id = _user_id
      AND role = _role
      AND (expires_at IS NULL OR expires_at > now())
      AND (
        scope_type = 'global'
        OR (_scope_type IS NOT NULL AND scope_type = _scope_type AND (scope_id = _scope_id OR scope_id IS NULL))
      )
  ) OR (
    -- Compatibilité avec user_roles : seulement pour une question sans portée
    _scope_type IS NULL
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
  );
$function$;

-- Lecture des subventions : plus de lecture globale par tout chef de projet.
ALTER POLICY "Grants viewable by scoped users" ON public.grants
  USING (public.is_admin_or_coordinator(auth.uid())
         OR (project_id IS NOT NULL AND project_id IN (SELECT public.user_accessible_projects(auth.uid())))
         OR (program_id IS NOT NULL AND program_id IN (SELECT public.user_accessible_programs(auth.uid())))
         OR public.has_scoped_role(auth.uid(), 'funder'::app_role, 'grant'::text, id));
