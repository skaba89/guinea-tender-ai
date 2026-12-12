# P08 — Notifications

État : aucun fournisseur n'est sous contrat et aucun message réel n'a été envoyé. Les deux canaux sont désactivés par défaut ; la page `/workspace/notifications` le dit.

## Fonctionnement

- Chaque personne choisit ses rappels par canal et par sujet, pour elle seule. Le choix vaut consentement, il est daté et audité. Les e-mails vont à l'adresse du compte, sans autre saisie possible.
- `bun scripts/notification-worker.ts` fait un passage : il crée les rappels dus, puis les envoie. À lancer par un minuteur, toutes les cinq minutes par exemple. Aucun minuteur n'est livré ici. Deux passages simultanés sont sans danger.
- Juste avant l'envoi, le worker revérifie le consentement, l'appartenance à l'entreprise, le rôle et l'utilité du message.
- Erreur passagère : nouvel essai après 30, 60, 120 puis 240 secondes, ou le délai demandé par le fournisseur. Cinq tentatives au plus. Un refus définitif n'est pas réessayé.
- La livraison est « au moins une fois » : si le processus s'arrête entre la réponse du fournisseur et l'enregistrement, le message repart après deux minutes. Les e-mails gardent alors le même `Message-ID`.
- « Remis au service d'envoi » ne prouve ni la réception ni la lecture. Les retours d'état (rebonds, webhooks WhatsApp) ne sont pas traités.

| Sujet | Quand |
| --- | --- |
| Date limite d'un avis | 7, 3 et 1 jour avant |
| Échéance interne, tâche | 3 jours, 1 jour avant, le jour même |
| Nouvelles opportunités | un résumé par jour au plus |
| Pièce du coffre | 30, 15 et 7 jours avant, le jour même (rôles qui lisent le coffre) |

## Variables du worker

`WORKER_DATABASE_URL` et `APP_ORIGIN` sont obligatoires. Le serveur web lit aussi les deux variables `…_ENABLED` pour informer les utilisateurs.

| Canal | Variables |
| --- | --- |
| E-mail | `NOTIFICATION_EMAIL_ENABLED=true`, `SMTP_URL`, `NOTIFICATION_EMAIL_FROM` |
| WhatsApp | `NOTIFICATION_WHATSAPP_ENABLED=true`, `WHATSAPP_API_BASE`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_TEMPLATES_JSON` |

Le chiffrement TLS est exigé pour SMTP, et https pour WhatsApp, sauf vers la machine elle-même.

`WHATSAPP_TEMPLATES_JSON` associe nos sujets aux modèles approuvés par Meta : `{"deadline_reminder":{"name":"<modèle>","language":"fr"}}`. Le modèle doit avoir deux paramètres de texte : l'objet et le lien.

## WhatsApp Cloud API

Vérifié le 12 décembre 2026 dans la [documentation d'envoi](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages) : adresse `/<PHONE_NUMBER_ID>/messages`, jeton Bearer, champs communs, identifiant du message dans la réponse, réponse qui signifie « accepté » et non « livré ».

Non vérifié : syntaxe exacte des modèles (page déplacée), tarifs, limites et règles d'approbation. Le transport n'a été essayé que contre un faux serveur local.

## Preuve locale de l'e-mail

[Mailpit](https://mailpit.axllent.org/) capture les messages sans les transmettre : `SMTP_URL=smtp://127.0.0.1:<port>`.
