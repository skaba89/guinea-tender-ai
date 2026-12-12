# Collecte des avis publics

Commande, lancée par `deploy/systemd/tender360-collector.timer` (06 h, 12 h, 18 h UTC) ou à la main :

```bash
ENABLE_PUBLISHER_COLLECTION=true \
APPROVED_PUBLISHER_SOURCES=world-bank \
WORKER_DATABASE_URL=postgresql://tender360_jobs:…@…/… \
bun scripts/collect-publishers.ts            # --resume : seulement les pays non collectés au dernier passage
```

| Variable | Rôle |
|---|---|
| `ENABLE_PUBLISHER_COLLECTION` | `true`, sinon la commande refuse de partir |
| `APPROVED_PUBLISHER_SOURCES` | sources retenues par l'exploitant, parmi celles autorisées dans `docs/SOURCE_GOVERNANCE.md` |
| `COLLECTION_COUNTRIES` | par défaut les 14 pays suivis : `GN`, `GW`, `SN`, `ML`, `SL`, `LR`, `CI`, `GM`, `BF`, `BJ`, `TG`, `NE`, `MR`, `GH` ; une liste séparée par des virgules en retient une partie |
| `WORKER_DATABASE_URL` | rôle `tender360_worker` ; le rôle web n'a pas le droit d'écrire un avis |

Le service est fourni désactivé : l'installer et l'activer est une décision d'exploitation.

## Déroulement

- Un bail (`CollectionLease`) empêche deux collectes simultanées ; il est renouvelé avant chaque pays et expire seul en 10 minutes si le processus meurt. Un passage « running » trouvé ensuite est noté `interrupted`.
- Chaque pays est une unité : une à cinq pages de 1 000 lignes, 2 secondes entre deux pages, deux tentatives. Il est enregistré en entier ou pas du tout. Les autres pays continuent si l'un échoue (`partial`).
- Périmètre : avis publiés cette année et l'année précédente.
- La réponse brute est conservée dans `PublisherSnapshot` avec son SHA-256 (environ 350 Ko par contenu différent pour la Guinée). Aucune purge n'est programmée : prévoir une politique de conservation.
- Sortie : une ligne JSON. Code 0 pour `collected` ou `busy`, 1 pour `partial`, `failed` ou une erreur.

## Compteurs

`created` nouvel avis · `modified` nouvelle version · `unchanged` revu à l'identique · `expired` ouvert devenu clos · `cancelled` annulé par la source · `withdrawn` ouvert et disparu de la source · `skipped` ligne refusée (sans intitulé, doublon, autre pays).

Une réponse qui contient moins de la moitié des avis déjà connus est refusée (`incomplete`), pour ne pas retirer à tort une partie du marché.

## Volume

La page lit une copie en mémoire du catalogue, refaite après chaque collecte. Au-delà de 20 000 avis, les avis vus le moins récemment ne sont plus proposés et la page l'indique ; rien n'est supprimé de la base.
