-- Saisie en comptabilité, paie, facturation (CRM) et achats : administration + staff.
--
-- Décision du 17/12/2026 : c'est le staff qui saisit en comptabilité, paie et facturation.
-- Avant : seuls super_admin/coordinator pouvaient écrire (le menu Staff proposait ces modules
-- sans droit de saisie), et le CRM était ouvert en écriture à tous les chefs de projet,
-- qui n'ont pas ce module dans leur menu. Désormais :
--   • staff : lecture et écriture sur les tables de comptabilité, trésorerie (règlements),
--     paie/RH, CRM, achats et stock ;
--   • chef de projet : plus d'écriture dans le CRM ;
--   • fonctions comptables (TVA, amortissements, emprunts, cessions…) ouvertes au staff.

CREATE OR REPLACE FUNCTION public.can_manage_finance(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.is_admin_or_coordinator(_user_id) OR public.has_role(_user_id, 'staff')
$$;
REVOKE ALL ON FUNCTION public.can_manage_finance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_finance(uuid) TO authenticated;

-- 1. Politique « staff » sur chaque table financière existante.
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND (c.relname ~ '^(accounting_|acc_|hr_|crm_|purchase_order|stock_)'
           OR c.relname IN ('bank_statement_lines', 'vat_returns', 'treasury_accounts', 'treasury_movements'))
      AND c.relname <> 'hr_reminder_log'   -- journal technique, écrit par le service
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS staff_manage ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY staff_manage ON public.%I FOR ALL TO authenticated
         USING (public.has_role(auth.uid(), ''staff'')) WITH CHECK (public.has_role(auth.uid(), ''staff''))', t);
  END LOOP;
END $$;

-- 2. CRM : plus d'écriture pour les chefs de projet (le staff passe par staff_manage).
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT tablename, policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename LIKE 'crm\_%' AND cmd = 'ALL'
      AND coalesce(qual, '') LIKE '%''project_manager''::app_role%'
  LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I USING (public.is_admin_or_coordinator(auth.uid()))
                    WITH CHECK (public.is_admin_or_coordinator(auth.uid()))', r.policyname, r.tablename);
  END LOOP;
END $$;

DROP POLICY IF EXISTS quotes_scoped_read ON public.crm_quotes;
CREATE POLICY quotes_scoped_read ON public.crm_quotes FOR SELECT TO authenticated
  USING (public.can_manage_finance(auth.uid()) OR created_by = auth.uid());

DROP POLICY IF EXISTS quotes_user_insert ON public.crm_quotes;
CREATE POLICY quotes_user_insert ON public.crm_quotes FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = created_by AND public.can_manage_finance(auth.uid()));

-- 3. Fonctions comptables : même contrôle d'accès, élargi au staff.
DO $$
DECLARE f record; def text;
BEGIN
  FOR f IN
    SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('acc_allocate_result', 'acc_dispose_asset', 'acc_fx_revaluation', 'acc_generate_depreciation',
                        'acc_integrity_checks', 'acc_pay_loan_installment', 'acc_reverse_accruals',
                        'acc_stock_variation', 'acc_vat_compute', 'acc_vat_post')
  LOOP
    def := pg_get_functiondef(f.oid);
    def := regexp_replace(def, 'IF NOT (public\.)?is_admin_or_coordinator\(auth\.uid\(\)\) THEN',
                          'IF NOT public.can_manage_finance(auth.uid()) THEN', 'g');
    EXECUTE def;
  END LOOP;
END $$;
