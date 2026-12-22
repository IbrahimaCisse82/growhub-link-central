-- Rapports narratifs : rédigés par ceux qui gèrent la subvention (chef de projet affecté,
-- coordination). Le bailleur les lit et ne crée pas de version (avant : tout lecteur pouvait).
ALTER POLICY "create donor report versions" ON public.donor_report_versions
  WITH CHECK (public.can_edit_grant(auth.uid(), grant_id) AND created_by = auth.uid());
