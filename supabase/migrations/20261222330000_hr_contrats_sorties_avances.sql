-- Modèles de contrats G-SenPaie, sorties / solde de tout compte, avances et prêts, reprise des congés.

-- 1. Fiche salarié : état civil des contrats, reprise du solde de congés à la mise en service
ALTER TABLE public.hr_employees
  ADD COLUMN IF NOT EXISTS numero_cni text,
  ADD COLUMN IF NOT EXISTS filiation_pere text,
  ADD COLUMN IF NOT EXISTS filiation_mere text,
  ADD COLUMN IF NOT EXISTS conges_reprise_jours numeric,
  ADD COLUMN IF NOT EXISTS conges_reprise_date date;

-- 2. Contrat : données du document
ALTER TABLE public.hr_contracts
  ADD COLUMN IF NOT EXISTS periode_essai_mois numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lieu_travail text,
  ADD COLUMN IF NOT EXISTS motif text,
  ADD COLUMN IF NOT EXISTS diplome text,
  ADD COLUMN IF NOT EXISTS mission text,
  ADD COLUMN IF NOT EXISTS teletravail boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS horaires text,
  ADD COLUMN IF NOT EXISTS lieu_signature text,
  ADD COLUMN IF NOT EXISTS remuneration numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clauses_particulieres text,
  ADD COLUMN IF NOT EXISTS genere_le timestamptz;

-- 3. Sorties et solde de tout compte (montants figés au moment de l'enregistrement)
CREATE TABLE IF NOT EXISTS public.hr_exits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  date_sortie date NOT NULL,
  motif text NOT NULL CHECK (motif IN ('demission','licenciement','fin_cdd','retraite','autre')),
  jours_dernier_mois numeric NOT NULL DEFAULT 0,
  dernier_mois_paye boolean NOT NULL DEFAULT false,
  jours_conges_restants numeric NOT NULL DEFAULT 0,
  montants jsonb NOT NULL DEFAULT '{}'::jsonb,
  net_a_payer numeric NOT NULL DEFAULT 0,
  notes text,
  created_by uuid DEFAULT auth.uid(),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hr_exits_employee ON public.hr_exits(employee_id);

-- 4. Avances et prêts avec échéancier (retenue sur le net, soldée à la clôture)
CREATE TABLE IF NOT EXISTS public.hr_advances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'avance' CHECK (type IN ('avance','pret')),
  montant numeric NOT NULL CHECK (montant > 0),
  date_octroi date NOT NULL,
  nb_mensualites integer NOT NULL CHECK (nb_mensualites BETWEEN 1 AND 120),
  statut text NOT NULL DEFAULT 'en_cours' CHECK (statut IN ('en_cours','solde','annule')),
  motif text,
  created_by uuid DEFAULT auth.uid(),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.hr_advance_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advance_id uuid NOT NULL REFERENCES public.hr_advances(id) ON DELETE CASCADE,
  mois integer NOT NULL CHECK (mois BETWEEN 0 AND 11),
  annee integer NOT NULL,
  montant numeric NOT NULL CHECK (montant >= 0),
  statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente','paye')),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (advance_id, mois, annee)
);
CREATE INDEX IF NOT EXISTS idx_hr_advances_employee ON public.hr_advances(employee_id);

-- 5. Sécurité : mêmes règles que hr_contracts (RH gère, le salarié lit ce qui le concerne)
DO $do$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['hr_exits','hr_advances','hr_advance_installments'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='rh_manage') THEN
      EXECUTE format('CREATE POLICY rh_manage ON public.%I FOR ALL TO authenticated USING (public.is_admin_or_coordinator(auth.uid())) WITH CHECK (public.is_admin_or_coordinator(auth.uid()))', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='staff_manage') THEN
      EXECUTE format('CREATE POLICY staff_manage ON public.%I FOR ALL TO authenticated USING (public.has_role(auth.uid(), ''staff''::app_role)) WITH CHECK (public.has_role(auth.uid(), ''staff''::app_role))', t);
    END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='demo_isolation_update') THEN
        EXECUTE format('CREATE POLICY demo_isolation_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING ((public.is_demo_user(auth.uid()) AND is_demo) OR (NOT public.is_demo_user(auth.uid()) AND NOT is_demo))', t);
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='demo_isolation_delete') THEN
        EXECUTE format('CREATE POLICY demo_isolation_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING ((public.is_demo_user(auth.uid()) AND is_demo) OR (NOT public.is_demo_user(auth.uid()) AND NOT is_demo))', t);
      END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=format('public.%I', t)::regclass AND tgname='trg_set_is_demo') THEN
      EXECUTE format('CREATE TRIGGER trg_set_is_demo BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_is_demo_flag()', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=format('public.%I', t)::regclass AND tgname='trg_audit') THEN
      EXECUTE format('CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.log_activity()', t);
    END IF;
  END LOOP;
END $do$;

DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='hr_exits' AND policyname='employee_view_own') THEN
    CREATE POLICY employee_view_own ON public.hr_exits FOR SELECT TO authenticated
      USING (employee_id IN (SELECT id FROM public.hr_employees WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='hr_advances' AND policyname='employee_view_own') THEN
    CREATE POLICY employee_view_own ON public.hr_advances FOR SELECT TO authenticated
      USING (employee_id IN (SELECT id FROM public.hr_employees WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='hr_advance_installments' AND policyname='employee_view_own') THEN
    CREATE POLICY employee_view_own ON public.hr_advance_installments FOR SELECT TO authenticated
      USING (advance_id IN (SELECT a.id FROM public.hr_advances a JOIN public.hr_employees e ON e.id = a.employee_id WHERE e.user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.hr_exits'::regclass AND tgname='trg_updated_at') THEN
    CREATE TRIGGER trg_updated_at BEFORE UPDATE ON public.hr_exits FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.hr_advances'::regclass AND tgname='trg_updated_at') THEN
    CREATE TRIGGER trg_updated_at BEFORE UPDATE ON public.hr_advances FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $do$;

-- 6. Une échéance payée (mois clôturé) ne se modifie plus ; une avance soldée non plus.
CREATE OR REPLACE FUNCTION public.tg_guard_advance_installment()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP IN ('UPDATE','DELETE') AND OLD.statut = 'paye' THEN
    IF TG_OP = 'DELETE' OR NEW.montant <> OLD.montant OR NEW.mois <> OLD.mois OR NEW.annee <> OLD.annee THEN
      RAISE EXCEPTION 'Échéance déjà retenue sur un bulletin clôturé : modification interdite' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.hr_advance_installments'::regclass AND tgname='trg_guard_installment') THEN
    CREATE TRIGGER trg_guard_installment BEFORE UPDATE OR DELETE ON public.hr_advance_installments FOR EACH ROW EXECUTE FUNCTION public.tg_guard_advance_installment();
  END IF;
END $do$;
