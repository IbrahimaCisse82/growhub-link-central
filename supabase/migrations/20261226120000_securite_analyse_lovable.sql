-- Corrige les 6 problèmes critiques de l'analyse de sécurité Lovable du 26/12/2026.

-- 1. Comptes suspendus : plus aucun rôle effectif (toutes les règles passent par ces deux fonctions)
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = _user_id AND is_suspended)
$function$;

CREATE OR REPLACE FUNCTION public.is_admin_or_coordinator(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role IN ('super_admin', 'coordinator'))
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = _user_id AND is_suspended)
$function$;

-- 2. Modification des rôles : session à double authentification (aal2) exigée, en plus du rôle super admin
DROP POLICY IF EXISTS "user_roles_write_requires_aal2_ins" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_write_requires_aal2_upd" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_write_requires_aal2_del" ON public.user_roles;
CREATE POLICY "user_roles_write_requires_aal2_ins" ON public.user_roles AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.session_aal2());
CREATE POLICY "user_roles_write_requires_aal2_upd" ON public.user_roles AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.session_aal2()) WITH CHECK (public.session_aal2());
CREATE POLICY "user_roles_write_requires_aal2_del" ON public.user_roles AS RESTRICTIVE FOR DELETE TO authenticated USING (public.session_aal2());

-- 3. Profil : l'utilisateur modifie ses informations, pas son approbation, sa suspension, son responsable N+1 ni l'anonymisation
CREATE OR REPLACE FUNCTION public.tg_profiles_guard_admin_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin_or_coordinator(auth.uid()) THEN
    RETURN NEW; -- service, déclencheurs internes, administration
  END IF;
  NEW.is_approved       := OLD.is_approved;
  NEW.is_suspended      := OLD.is_suspended;
  NEW.suspended_at      := OLD.suspended_at;
  NEW.suspension_reason := OLD.suspension_reason;
  NEW.reports_to_id     := OLD.reports_to_id;
  NEW.is_anonymized     := OLD.is_anonymized;
  NEW.user_id           := OLD.user_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_profiles_guard_admin_fields ON public.profiles;
CREATE TRIGGER trg_profiles_guard_admin_fields BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_profiles_guard_admin_fields();

-- 4. Décaissements : une demande est créée « en attente », sans montant approuvé ni reçu
DROP POLICY IF EXISTS "Users insert own disbursements" ON public.grant_disbursements;
CREATE POLICY "Users insert own disbursements" ON public.grant_disbursements
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = requested_by AND public.can_edit_grant(auth.uid(), grant_id)
    AND (public.is_admin_or_coordinator(auth.uid()) OR (
      coalesce(status, 'pending') IN ('pending', 'draft')
      AND coalesce(amount_approved, 0) = 0 AND coalesce(amount_received, 0) = 0
      AND approved_by IS NULL AND approved_at IS NULL AND received_at IS NULL))
  );
