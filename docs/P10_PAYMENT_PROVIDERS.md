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
