-- Journal d'émission des documents RH (attestations, contrats, reçus pour solde de tout compte) — EF-50.
CREATE TABLE IF NOT EXISTS public.hr_documents_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('attestation_travail','attestation_salaire','attestation_presence','solde_tout_compte','contrat')),
  format text NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf','word')),
  reference_id uuid,
  generated_by uuid DEFAULT auth.uid(),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hr_documents_log_employee ON public.hr_documents_log(employee_id, created_at DESC);
ALTER TABLE public.hr_documents_log ENABLE ROW LEVEL SECURITY;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='hr_documents_log' AND policyname='rh_read') THEN
    CREATE POLICY rh_read ON public.hr_documents_log FOR SELECT TO authenticated USING (public.is_admin_or_coordinator(auth.uid()) OR public.has_role(auth.uid(), 'staff'::app_role));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='hr_documents_log' AND policyname='rh_insert') THEN
    CREATE POLICY rh_insert ON public.hr_documents_log FOR INSERT TO authenticated WITH CHECK ((public.is_admin_or_coordinator(auth.uid()) OR public.has_role(auth.uid(), 'staff'::app_role)) AND generated_by = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='hr_documents_log' AND policyname='employee_view_own') THEN
    CREATE POLICY employee_view_own ON public.hr_documents_log FOR SELECT TO authenticated USING (employee_id IN (SELECT id FROM public.hr_employees WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.hr_documents_log'::regclass AND tgname='trg_set_is_demo') THEN
    CREATE TRIGGER trg_set_is_demo BEFORE INSERT ON public.hr_documents_log FOR EACH ROW EXECUTE FUNCTION public.set_is_demo_flag();
  END IF;
END $do$;
-- Journal en ajout seul : ni modification ni suppression (aucune politique UPDATE/DELETE).
