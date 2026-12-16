-- Candidatures publiques : le formulaire /postuler enregistrait dans public_applications,
-- mais aucun écran ne les lisait. Un coordinateur peut désormais les convertir en entreprise
-- + candidature (étape « Reçue ») ou les refuser depuis l'écran Candidatures.

CREATE OR REPLACE FUNCTION public.convert_public_application(_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pa public.public_applications%ROWTYPE;
  sid uuid;
  aid uuid;
BEGIN
  IF NOT public.is_admin_or_coordinator(auth.uid()) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs et coordinateurs' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO pa FROM public.public_applications WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidature introuvable'; END IF;
  IF pa.status IN ('converted', 'rejected') THEN
    RAISE EXCEPTION 'Candidature déjà traitée (%)', pa.status;
  END IF;

  INSERT INTO public.startups (name, description, sector, stage, website, contact_person, email, phone)
  VALUES (pa.startup_name, pa.pitch, pa.sector, pa.stage, pa.website, pa.full_name, pa.email, pa.phone)
  RETURNING id INTO sid;

  -- applicant_id = le coordinateur qui enregistre (le candidat n'a pas encore de compte) ;
  -- le contact du candidat est porté par la fiche entreprise.
  INSERT INTO public.applications (startup_id, program_id, project_id, applicant_id, status, motivation, submitted_at)
  VALUES (sid, pa.program_id, pa.project_id, auth.uid(), 'submitted',
          NULLIF(concat_ws(E'\n\n', pa.motivation, pa.pitch), ''), pa.created_at)
  RETURNING id INTO aid;

  UPDATE public.public_applications
     SET status = 'converted', reviewed_by = auth.uid(), reviewed_at = now()
   WHERE id = _id;

  RETURN aid;
END $$;

REVOKE ALL ON FUNCTION public.convert_public_application(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.convert_public_application(uuid) TO authenticated;
