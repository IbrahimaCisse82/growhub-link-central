# Brancher GROW HUB sur Zapier

Deux façons de faire, sans installer d'application : la première fonctionne tout de suite.

## 1. « Webhooks by Zapier » (recommandé, immédiat)

1. Dans Zapier, créez un Zap ; déclencheur **Webhooks by Zapier › Catch Hook**. Zapier affiche une adresse (`https://hooks.zapier.com/hooks/catch/…`).
2. Dans GROW HUB : **Webhooks** › « Nouveau webhook », collez cette adresse, choisissez l'événement
   (ex. `application.submitted` = nouvelle candidature, `application.status_changed`, `application.round_changed`,
   `interview.scheduled`, `interview.cancelled`, ou `*` pour tout).
3. Provoquez l'événement (par ex. une candidature de test) : il part vers Zapier en moins d'une minute.
4. Dans Zapier, « Test trigger » récupère l'exemple ; enchaînez l'action voulue (Google Sheets, Slack, Gmail, CRM…).

Chaque envoi contient : `id` (unique, pour éviter les doublons), `event`, `aggregate_type`, `aggregate_id`,
`payload` (détails de l'événement) et `occurred_at`. Si un secret est renseigné sur le webhook, l'en-tête
`X-GrowHub-Signature: sha256=<HMAC du corps>` permet de vérifier l'origine.

## 2. Application Zapier privée (REST Hooks, pour aller plus loin)

L'API publique expose les points d'entrée attendus par Zapier. Il faut une clé API (écran **Clés API**,
portées `read` et `write`, créée par l'administration) envoyée en `Authorization: Bearer lv_<prefix>_<secret>`.
Ajouter une destination (webhook dans l'application ou abonnement `POST /v1/hooks`) est réservé au Super Admin :
la clé utilisée par Zapier doit appartenir à un Super Admin.

| Usage Zapier | Requête |
|---|---|
| Test de connexion | `GET /v1/me` |
| Abonnement (subscribe) | `POST /v1/hooks` avec `{"target_url": "{{bundle.targetUrl}}", "event": "application.submitted"}` → `{"id": "…"}` |
| Désabonnement (unsubscribe) | `DELETE /v1/hooks/{{bundle.subscribeData.id}}` |
| Échantillon / interrogation (perform list) | `GET /v1/events?event=application.submitted&limit=3` |
| Données | `GET /v1/projects`, `/v1/grants`, `/v1/startups` (limités aux droits du propriétaire de la clé) |

Adresse de base : `https://<projet>.supabase.co/functions/v1/public-api`.
Publier l'application dans l'annuaire Zapier nécessite un compte développeur Zapier (platform.zapier.com).
