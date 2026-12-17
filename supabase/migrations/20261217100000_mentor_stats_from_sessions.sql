-- Fiches mentors : « Sessions » et « Note » restaient à 0, rien ne les mettait à jour.
-- Elles sont désormais recalculées à partir des séances de coaching terminées.

CREATE OR REPLACE FUNCTION public.refresh_mentor_stats(_mentor_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.mentor_profiles mp
     SET total_sessions = s.n,
         average_rating = s.avg_rating,
         updated_at = now()
    FROM (
      SELECT count(*) FILTER (WHERE status = 'completed')::int AS n,
             round(avg(rating) FILTER (WHERE status = 'completed' AND rating IS NOT NULL), 1) AS avg_rating
        FROM public.coaching_sessions WHERE mentor_id = _mentor_id
    ) s
   WHERE mp.user_id = _mentor_id;
$$;

REVOKE ALL ON FUNCTION public.refresh_mentor_stats(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_refresh_mentor_stats()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN PERFORM public.refresh_mentor_stats(OLD.mentor_id); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.mentor_id IS DISTINCT FROM OLD.mentor_id
      OR NEW.status IS DISTINCT FROM OLD.status OR NEW.rating IS DISTINCT FROM OLD.rating) THEN
    PERFORM public.refresh_mentor_stats(NEW.mentor_id);
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_refresh_mentor_stats ON public.coaching_sessions;
CREATE TRIGGER trg_refresh_mentor_stats AFTER INSERT OR UPDATE OR DELETE ON public.coaching_sessions
  FOR EACH ROW EXECUTE FUNCTION public.tg_refresh_mentor_stats();

-- Rattrapage des fiches existantes
SELECT public.refresh_mentor_stats(user_id) FROM public.mentor_profiles;
