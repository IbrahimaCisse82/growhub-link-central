# Synchronisation Google Agenda et Outlook (deux sens)

Chaque utilisateur connecte son compte dans **Mon profil › Synchronisation automatique**.

- **GROW HUB → agenda** : entretiens, coachings, événements, tâches et jalons sont ajoutés, modifiés et retirés
  dans un agenda séparé nommé « GROW HUB » (toutes les 15 minutes, ou « Synchroniser maintenant »).
- **Agenda → GROW HUB** : les créneaux occupés de l'agenda principal (60 jours, heures seulement, sans titre)
  sont importés (`external_busy_slots`). Un élément supprimé par l'utilisateur dans son agenda n'est pas recréé ;
  si l'agenda « GROW HUB » entier est supprimé, il est recréé au passage suivant.
- Les jetons sont chiffrés (AES-GCM) par la fonction `calendar-sync` et ne sont jamais lisibles depuis l'application.

## 1. Google (Google Cloud Console)

1. Créer un projet, activer **Google Calendar API**.
2. Écran de consentement OAuth : type « Externe », nom « GROW HUB », domaine `growhub-managementsystem.online`,
   champs d'application :
   `openid`, `email`, `https://www.googleapis.com/auth/calendar.app.created`, `https://www.googleapis.com/auth/calendar.freebusy`.
   (Ces deux droits sont les plus restreints : GROW HUB ne voit que l'agenda qu'il a créé et les plages occupées, jamais le contenu.)
3. Identifiants › ID client OAuth › « Application Web », URI de redirection autorisée :
   `https://<projet>.supabase.co/functions/v1/calendar-sync/callback`
4. Tant que l'application n'est pas validée par Google, ajouter les comptes testeurs dans l'écran de consentement.

## 2. Microsoft (portail Azure › Microsoft Entra ID › Inscriptions d'applications)

1. Nouvelle inscription « GROW HUB », comptes : « Comptes dans un annuaire organisationnel et comptes Microsoft personnels ».
2. URI de redirection (Web) : `https://<projet>.supabase.co/functions/v1/calendar-sync/callback`
3. Certificats et secrets › nouveau secret client (noter la valeur et sa date d'expiration).
4. Autorisations API (déléguées, Microsoft Graph) : `offline_access`, `openid`, `email`, `User.Read`, `Calendars.ReadWrite`.

## 3. Secrets de la fonction (Supabase › Edge Functions › Secrets)

| Secret | Valeur |
|---|---|
| `GOOGLE_CALENDAR_CLIENT_ID` / `GOOGLE_CALENDAR_CLIENT_SECRET` | ID et secret client Google |
| `MS_CALENDAR_CLIENT_ID` / `MS_CALENDAR_CLIENT_SECRET` | ID d'application et secret Microsoft |
| `CALENDAR_TOKEN_KEY` | 32 octets aléatoires en base64 (`openssl rand -base64 32`) — ne jamais le changer ensuite, sinon les connexions existantes doivent être refaites |

Un fournisseur sans secret apparaît « Pas encore configuré » dans le profil ; l'autre reste utilisable.

## 4. Mise en service

```sql
select public.setup_calendar_sync_cron('https://<projet>.supabase.co/functions/v1');
```
(utilise le secret du coffre `application_email_cron_secret`, comme les autres tâches planifiées).
