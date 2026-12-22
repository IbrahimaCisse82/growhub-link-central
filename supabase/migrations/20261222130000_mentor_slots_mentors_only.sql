-- Créneaux de rendez-vous : seuls les mentors et consultants en ouvrent (avant : tout compte
-- pouvait publier des créneaux à son nom, une entreprise par exemple).
ALTER POLICY "Mentors can insert own slots" ON public.mentor_availability_slots
  WITH CHECK (mentor_id = auth.uid() AND (
    public.has_role(auth.uid(), 'mentor') OR public.has_role(auth.uid(), 'consultant_expert')
    OR public.has_role(auth.uid(), 'consultant_coach') OR public.is_admin_or_coordinator(auth.uid())));
