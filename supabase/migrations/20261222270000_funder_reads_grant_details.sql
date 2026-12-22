-- Le bailleur d'un projet consulte (lecture seule) le détail financier de ses subventions :
-- rapports, tranches, transactions, documents, indicateurs. Seul le mentor reste « lecteur restreint ».
CREATE OR REPLACE FUNCTION public.is_restricted_grant_viewer(_user_id uuid, _grant_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT
    NOT public.is_admin_or_coordinator(_user_id)
    AND NOT public.has_role(_user_id, 'staff')
    AND NOT public.has_scoped_role(_user_id, 'project_manager', 'project', g.project_id)
    AND NOT public.has_scoped_role(_user_id, 'funder', 'project', g.project_id)
    AND public.has_scoped_role(_user_id, 'mentor', 'project', g.project_id)
  FROM public.grants g WHERE g.id = _grant_id;
$fn$;
REVOKE ALL ON FUNCTION public.is_restricted_grant_viewer(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_restricted_grant_viewer(uuid, uuid) TO authenticated, service_role;

ALTER POLICY "Grant reports viewable by members" ON public.grant_reports
  USING (public.can_access_grant(auth.uid(), grant_id) AND NOT COALESCE(public.is_restricted_grant_viewer(auth.uid(), grant_id), false));
ALTER POLICY "Grant disbursements viewable by members" ON public.grant_disbursements
  USING (public.can_access_grant(auth.uid(), grant_id) AND NOT COALESCE(public.is_restricted_grant_viewer(auth.uid(), grant_id), false));
ALTER POLICY "Grant transactions viewable by members" ON public.grant_transactions
  USING (public.can_access_grant(auth.uid(), grant_id) AND NOT COALESCE(public.is_restricted_grant_viewer(auth.uid(), grant_id), false));
ALTER POLICY "Grant documents viewable by members" ON public.grant_documents
  USING (public.can_access_grant(auth.uid(), grant_id) AND NOT COALESCE(public.is_restricted_grant_viewer(auth.uid(), grant_id), false));
ALTER POLICY "Grant indicators viewable by members" ON public.grant_indicators
  USING (public.can_access_grant(auth.uid(), grant_id) AND NOT COALESCE(public.is_restricted_grant_viewer(auth.uid(), grant_id), false));
