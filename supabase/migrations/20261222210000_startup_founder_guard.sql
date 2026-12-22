-- Fiche entreprise : le fondateur ne peut pas transférer sa fiche (founder_id) ; seule l'équipe le peut.
CREATE OR REPLACE FUNCTION public.tg_guard_startup_program_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_or_coordinator(auth.uid())
     AND (NEW.cohort_id IS DISTINCT FROM OLD.cohort_id
          OR NEW.is_alumni IS DISTINCT FROM OLD.is_alumni
          OR NEW.alumni_date IS DISTINCT FROM OLD.alumni_date
          OR NEW.score IS DISTINCT FROM OLD.score
          OR NEW.founder_id IS DISTINCT FROM OLD.founder_id) THEN
    RAISE EXCEPTION 'Cohorte, statut alumni, score et fondateur sont gérés par l''équipe du programme'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;
