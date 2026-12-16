-- Messagerie : les règles d'accès des canaux se référençaient elles-mêmes
-- (channel_members lu dans la règle de channel_members), d'où l'erreur
-- « infinite recursion detected in policy » : aucun canal ne s'affichait, pour personne.
-- L'appartenance passe désormais par une fonction SECURITY DEFINER, qui lit la table
-- sans repasser par ses règles.

CREATE OR REPLACE FUNCTION public.is_channel_member(_channel_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.channel_members WHERE channel_id = _channel_id AND user_id = _user_id);
$$;

REVOKE ALL ON FUNCTION public.is_channel_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_channel_member(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "Members view channels" ON public.channels;
CREATE POLICY "Members view channels" ON public.channels FOR SELECT TO authenticated
  USING (channel_type = 'public' OR public.is_channel_member(id, auth.uid()) OR public.is_admin_or_coordinator(auth.uid()));

DROP POLICY IF EXISTS "Members view channel members" ON public.channel_members;
CREATE POLICY "Members view channel members" ON public.channel_members FOR SELECT TO authenticated
  USING (public.is_channel_member(channel_id, auth.uid()) OR public.is_admin_or_coordinator(auth.uid()));

DROP POLICY IF EXISTS "Members view messages" ON public.channel_messages;
CREATE POLICY "Members view messages" ON public.channel_messages FOR SELECT TO authenticated
  USING (public.is_channel_member(channel_id, auth.uid()) OR public.is_admin_or_coordinator(auth.uid()));

DROP POLICY IF EXISTS "Members send messages" ON public.channel_messages;
CREATE POLICY "Members send messages" ON public.channel_messages FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = sender_id AND public.is_channel_member(channel_id, auth.uid()));
