-- Suivi-évaluation : séparation des tâches et droits du plan de suivi (PMP).
-- 1) Le PMP n'est modifiable que par l'équipe ou les éditeurs du projet
--    (auparavant : toute personne ayant accès au projet, bailleur et entrepreneur compris).
ALTER POLICY me_pmp_modify ON public.me_monitoring_plans
  USING (public.is_admin_or_coordinator(auth.uid())
         OR (project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id)))
  WITH CHECK (public.is_admin_or_coordinator(auth.uid())
         OR (project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id)));

-- 2) Seul l'admin / coordinateur valide une mesure ; une mesure validée est figée pour les autres.
CREATE OR REPLACE FUNCTION public.me_measurements_guard_validation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin_or_coordinator(auth.uid()) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.validated_at IS NOT NULL OR NEW.validated_by IS NOT NULL THEN
      RAISE EXCEPTION 'Seul un coordinateur peut valider une mesure' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.validated_at IS NOT NULL THEN
    RAISE EXCEPTION 'Mesure validée : modification réservée au coordinateur' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.validated_at IS DISTINCT FROM OLD.validated_at
                           OR NEW.validated_by IS DISTINCT FROM OLD.validated_by) THEN
    RAISE EXCEPTION 'Seul un coordinateur peut valider une mesure' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$fn$;

DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_me_measurements_guard_validation'
                 AND tgrelid = 'public.me_measurements'::regclass) THEN
    CREATE TRIGGER trg_me_measurements_guard_validation
      BEFORE INSERT OR UPDATE OR DELETE ON public.me_measurements
      FOR EACH ROW EXECUTE FUNCTION public.me_measurements_guard_validation();
  END IF;
END
$do$;
