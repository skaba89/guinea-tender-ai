# P10 — Tarifs et moyens de paiement

État : aucun moyen de paiement réel n'est intégré et aucun tarif n'est décidé. La page `/workspace/billing` le dit.

## Tarifs

Les prix viennent uniquement de la variable `BILLING_PRICES_JSON`. Sans elle, aucun montant n'est affiché et aucune facture ne peut être demandée. Une valeur illisible bloque les demandes (503).

```
{ "currency": "GNF", "paymentDays": <1 à 90>, "plans": { "starter": { "1": "<montant>", "12": "<montant>" } } }
```

Formules : `starter`, `business`, `enterprise`. Durées : `1`, `3`, `6` ou `12` mois. Les montants sont des chaînes d'entiers.

La facture reprend le tarif du jour et porte une référence unique. Ce n'est pas une facture fiscale : mentions légales, TVA et numérotation continue restent à définir avec un comptable.

## Ce qui a été vérifié dans la documentation publique (12 décembre 2026)

| Fournisseur | Vérifié | Non vérifié |
| --- | --- | --- |
| [Orange Money Web Payment](https://developer.orange.com/apis/om-webpay/overview) ([prise en main](https://developer.orange.com/apis/om-webpay/getting-started), [FAQ](https://developer.orange.com/apis/om-webpay/faq)) | La Guinée (Conakry) figure dans la liste des pays. Il faut être marchand Orange Money. Les frais se négocient avec l'opérateur local. Le client valide avec un code obtenu par USSD. | Devise, adresses, contenu et signature de la notification, consultation du statut : absents de ces pages. |
| [MTN MoMo](https://momodeveloper.mtn.com/api-documentation/callback) ([contenu](https://momoapi.mtn.com/content/html_widgets/lflwl.html), [FAQ](https://momodeveloper.mtn.com/content/html_widgets/qoftb.html)) | La demande de paiement est asynchrone (202). L'adresse de rappel est déclarée à l'avance et en https. Le rappel n'est envoyé qu'une fois : il faut aussi interroger le statut. | Aucune signature du rappel n'y est décrite. Disponibilité en Guinée et en GNF. |
| Agrégateurs (CinetPay, Lengo Pay, Djomy) | Rien : documentation inaccessible ou sans contenu depuis cet environnement. | Tout. |

Avant d'intégrer l'un d'eux : contrat marchand, documentation remise par l'opérateur, environnement de test, puis décision sur la preuve d'authenticité du rappel. Si le rappel n'est pas signé, il ne doit servir que de signal : le statut se lit ensuite par un appel authentifié au fournisseur.

## Bac à sable local

Il sert à prouver le circuit, pas à simuler un opérateur : son format est le nôtre.

1. Un propriétaire lance le paiement d'une facture ouverte. La référence et le montant viennent du serveur.
2. `POST /api/billing/callback/sandbox` vérifie la signature HMAC-SHA256 du corps brut et un horodatage de cinq minutes au plus, puis dépose l'événement. Il ne décide rien : le rôle de base de données du serveur web ne peut ni payer une facture ni activer un abonnement.
3. `bun scripts/payment-worker.ts` rapproche référence, devise et montant. Un paiement exact et non contredit devient « à confirmer » : **rien n'est activé**. Le worker ferme aussi les factures et abonnements échus. Code de sortie 2 : un paiement attend une personne.
4. `bun scripts/payment-review.ts` permet à un opérateur de lister les paiements, puis de les confirmer ou de les refuser. Seule une confirmation paie la facture et active ou prolonge l'abonnement.

| Résultat du rapprochement | Effet |
| --- | --- |
| `to_confirm` | Paiement à confirmer, facture et abonnement inchangés |
| `duplicate`, `pending` | Aucun |
| `failed` | Paiement en échec, la facture reste à régler |
| `mismatch`, `contradiction`, `already_paid` | Paiement à examiner |
| `unknown_reference` | Événement signalé, rattaché à aucune entreprise |

Les deux commandes utilisent `WORKER_DATABASE_URL`, que le serveur web ne possède pas.

```sh
bun scripts/payment-review.ts list
bun scripts/payment-review.ts confirm --payment ID --operator "Prénom Nom" --reason "Vu sur le relevé du fournisseur"
bun scripts/payment-review.ts refuse --payment ID --operator "Prénom Nom" --reason "Remboursé par le fournisseur"
```

- L'opérateur et le motif sont obligatoires et inscrits dans l'audit de l'entreprise, dans la même transaction. Le nom est déclaré, pas authentifié : c'est l'accès à la commande qui protège.
- Un paiement à examiner ne se confirme qu'avec `--examined`. Sans événement vérifié annonçant exactement ce paiement comme réussi, la confirmation est refusée.
- Une suspension, ou du temps payé restant sur une autre formule, bloque la confirmation : il faut d'abord régler la situation.
- La durée commence à la confirmation, ou à la fin de la période en cours.
- Un refus laisse la facture à régler. Un remboursement éventuel se fait hors de l'application.
- `signals` liste, en lecture seule, les références inconnues et les contradictions reçues après une décision (les 100 dernières).

Variables : `PAYMENT_SANDBOX_ENABLED=true`, `PAYMENT_SANDBOX_SECRET_HEX` (32 octets). Le bac à sable est refusé si `APP_ORIGIN` n'est pas l'adresse locale de la machine, donc sur tout serveur public. `scripts/sandbox-payment.ts` joue le rôle du fournisseur.

Il n'existe pas d'écran d'exploitation : la confirmation passe par la commande ci-dessus.
