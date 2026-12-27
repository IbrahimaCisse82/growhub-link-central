CREATE OR REPLACE FUNCTION public.tg_guard_deletion_request() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  -- La coordination garde la main sur les demandes des autres, pas sur les dates de la sienne
  IF TG_OP = 'UPDATE' AND OLD.user_id IS DISTINCT FROM auth.uid() AND public.is_admin_or_coordinator(auth.uid()) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'scheduled'; NEW.requested_at := now(); NEW.scheduled_for := now() + interval '30 days';
    NEW.cancelled_at := NULL; NEW.completed_at := NULL; NEW.created_at := now();
    RETURN NEW;
  END IF;
  IF NEW.status NOT IN ('scheduled', 'cancelled') OR OLD.status = 'completed' THEN
    RAISE EXCEPTION 'Seule la demande ou son annulation est possible' USING ERRCODE = '42501';
  END IF;
  NEW.completed_at := OLD.completed_at; NEW.created_at := OLD.created_at;
  IF NEW.status = 'cancelled' THEN
    NEW.requested_at := OLD.requested_at; NEW.scheduled_for := OLD.scheduled_for; NEW.cancelled_at := now();
  ELSIF OLD.status = 'scheduled' THEN
    NEW.requested_at := OLD.requested_at; NEW.scheduled_for := OLD.scheduled_for; NEW.cancelled_at := NULL;
  ELSE
    NEW.requested_at := now(); NEW.scheduled_for := now() + interval '30 days'; NEW.cancelled_at := NULL;
  END IF;
  RETURN NEW;
END $function$;