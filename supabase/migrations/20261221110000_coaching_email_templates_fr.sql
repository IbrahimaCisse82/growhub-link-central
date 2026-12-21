-- Modèles d'e-mails de coaching : accents, vrais retours à la ligne (le texte d'origine contenait
-- « \n » en clair). Seuls les modèles encore identiques à la version d'origine sont mis à jour.
UPDATE public.email_templates SET
  subject = 'Invitation à une session de coaching – {{meeting_date}}',
  body = E'Bonjour {{first_name}},\n\nVous êtes invité(e) à une session de coaching avec {{mentor_name}} le {{meeting_date}}.\n\nLien de la réunion : {{meeting_link}}\n\nÀ bientôt.'
WHERE template_key = 'coaching_invite' AND body LIKE 'Bonjour {{first_name}},\\n\\nVous etes invite(e)%';

UPDATE public.email_templates SET
  subject = 'Session confirmée – {{meeting_date}}',
  body = E'Bonjour {{first_name}},\n\nVotre session de coaching avec {{mentor_name}} est confirmée pour le {{meeting_date}}.\n\nLien de la réunion : {{meeting_link}}\n\nMerci.'
WHERE template_key = 'coaching_confirmed' AND body LIKE 'Bonjour {{first_name}},\\n\\nVotre session de coaching%confirmee%';

UPDATE public.email_templates SET
  subject = 'Rappel : session de coaching dans 24 h',
  body = E'Bonjour {{first_name}},\n\nPetit rappel : votre session de coaching avec {{mentor_name}} est prévue le {{meeting_date}}.\n\nLien de la réunion : {{meeting_link}}\n\nBonne préparation.'
WHERE template_key = 'coaching_reminder_24h' AND body LIKE 'Bonjour {{first_name}},\\n\\nPetit rappel%prevue%';
