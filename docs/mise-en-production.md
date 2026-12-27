# Mise en production — travaux de décembre 2026

À exécuter sur le projet Supabase de production, dans cet ordre, après une sauvegarde de la base.
Rien ici ne doit être lancé sur la production sans l'accord explicite du Directeur Général.

## 1. Migrations (SQL Editor ou `supabase db push`)

| Ordre | Fichier | Objet |
|---|---|---|
| 1 | `20261222390000_*` | Paie : refus de valider un mois sans exercice comptable ouvert |
| 2 | `20261223000000_*` | Salariés : banque, RIB, titulaire (effacés à l'anonymisation) |
| 3 | `20261223010000_*` | Salariés : pays et adresse de la banque, SWIFT |
| 4 | `20261223020000_*` | API publique : clés réservées à l'administration, données filtrées |
| 5 | `20261223030000_*` | Tables d'administration : double authentification exigée |
| 6 | `20261223040000_*` | E-mails candidats : envoi automatique et suivi d'ouverture |
| 7 | `20261223050000_*` | Agenda par abonnement |
| 8 | `20261223060000_*` | Webhooks automatiques et Zapier |
| 9 | `20261223070000_*` | Utilisateurs : le coordinateur voit les rôles |
| 10 | `20261223080000_*` | Synchronisation Google Agenda / Outlook |

Puis : `notify pgrst, 'reload schema';`

## 2. Fonctions serveur (Edge Functions)

`email-open`, `calendar-feed`, `calendar-sync`, `public-api`, `dispatch-application-emails`, `dispatch-domain-webhooks`
(`supabase functions deploy <nom>` ; `verify_jwt = false` pour email-open, calendar-feed, calendar-sync et
dispatch-application-emails, déjà déclaré dans `supabase/config.toml`).

## 3. Secrets

- Coffre de la base : `application_email_cron_secret` (32 caractères aléatoires ou plus) s'il n'existe pas.
- Fonctions : e-mails envoyés par la file Lovable (domaine envoi.growhub-managementsystem.online, aucune clé Resend) ; pour les agendas, voir `docs/integrations/agendas.md`
  (`GOOGLE_CALENDAR_*`, `MS_CALENDAR_*`, `CALENDAR_TOKEN_KEY`).

## 4. Tâches automatiques

```sql
select public.setup_application_email_cron('https://<projet>.supabase.co/functions/v1');
select public.setup_domain_webhooks_cron('https://<projet>.supabase.co/functions/v1');
select public.setup_calendar_sync_cron('https://<projet>.supabase.co/functions/v1');
```

## 5. Vérifications après mise en production

- Connexion d'un compte avec double authentification : le code est demandé avant l'accueil.
- RH : liste des salariés, bulletin du mois, fichier de virement (colonnes banque, RIB, SWIFT).
- Formulaire public de candidature en français, anglais et arabe.
- Mon profil : carte agenda ; changement de langue de l'application (anglais, arabe).
- Santé système : aucune nouvelle erreur dans l'heure qui suit.
