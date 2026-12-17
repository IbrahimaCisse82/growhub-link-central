-- Écritures « à son nom » trop larges (trouvées par supabase/tests/rls_write_matrix.sql).
--
-- Plusieurs politiques d'insertion ne vérifiaient que « la ligne est à mon nom ». Tout compte
-- connecté — entreprise, bailleur, mentor, compte démo — pouvait donc :
--   • saisir une dépense sur n'importe quelle subvention (grant_transactions), ce qui fausse
--     le consommé affiché au bailleur ;
--   • déposer une demande de décaissement ou un rapport sur n'importe quelle subvention ;
--   • créer un portefeuille, un projet ou un devis.
-- On garde la condition « à mon nom » et on exige en plus le droit métier correspondant.

-- Droit d'agir sur une subvention : administrateur/coordinateur, ou chef de projet qui peut
-- éditer le projet financé (même règle que pour les budgets, jalons et risques du projet).
CREATE OR REPLACE FUNCTION public.can_edit_grant(_user_id uuid, _grant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _grant_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.grants g
    WHERE g.id = _grant_id
      AND (public.is_admin_or_coordinator(_user_id)
           OR (g.project_id IS NOT NULL AND public.can_edit_project(_user_id, g.project_id)))
  )
$$;
REVOKE ALL ON FUNCTION public.can_edit_grant(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_grant(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "Users insert own transactions" ON public.grant_transactions;
CREATE POLICY "Users insert own transactions" ON public.grant_transactions
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = created_by AND public.can_edit_grant(auth.uid(), grant_id));

DROP POLICY IF EXISTS "Users insert own disbursements" ON public.grant_disbursements;
CREATE POLICY "Users insert own disbursements" ON public.grant_disbursements
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = requested_by AND public.can_edit_grant(auth.uid(), grant_id));

DROP POLICY IF EXISTS "Users insert own reports" ON public.grant_reports;
CREATE POLICY "Users insert own reports" ON public.grant_reports
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = submitted_by AND public.can_edit_grant(auth.uid(), grant_id));

-- Portefeuilles : niveau le plus haut de la hiérarchie, réservé à l'administration.
DROP POLICY IF EXISTS "Users create own portfolios" ON public.portfolios;
CREATE POLICY "Users create own portfolios" ON public.portfolios
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = owner_id AND public.is_admin_or_coordinator(auth.uid()));

-- Projets : administration et chefs de projet (assistant « Nouveau projet »).
DROP POLICY IF EXISTS "Users create projects" ON public.projects;
CREATE POLICY "Users create projects" ON public.projects
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = owner_id
              AND (public.is_admin_or_coordinator(auth.uid()) OR public.has_role(auth.uid(), 'project_manager')));

-- Devis : mêmes profils que le reste du CRM (factures, contreparties, paiements).
DROP POLICY IF EXISTS "quotes_user_insert" ON public.crm_quotes;
CREATE POLICY "quotes_user_insert" ON public.crm_quotes
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = created_by
              AND (public.is_admin_or_coordinator(auth.uid()) OR public.has_role(auth.uid(), 'project_manager')));
