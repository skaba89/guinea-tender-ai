# Environnement REC isolé et démonstration

Tout écoute sur 127.0.0.1. Base, migrations versionnées, rôles restreints, serveur web et worker sont décrits dans `deploy/rec/compose.yml`.

```bash
deploy/rec/up.sh                      # première fois : génère deploy/rec/.env, construit, démarre, attend
deploy/rec/up.sh --no-build           # redémarre avec les images existantes
deploy/rec/demo.sh ~/comptes-demo     # entreprise fictive et comptes propriétaire, approbateur, membre
```

L'application répond sur <http://localhost:3302> (le cookie de session exige `localhost`, pas `127.0.0.1`).

`demo.sh` peut être relancé : il n'ajoute que ce qui manque. Il refuse une base qui contient une autre entreprise ou un autre compte. Chaque fichier de compte (droits 0600) contient l'adresse, le mot de passe et le lien à ouvrir dans une application d'authentification. Les avis ne sont jamais inventés : activez la collecte avec `REC_ENABLE_COLLECTION=true` dans `deploy/rec/.env`, puis relancez `up.sh --no-build`.

| Processus | Rôle PostgreSQL |
|---|---|
| `migrate`, `roles` (une exécution) | propriétaire |
| `app` | `tender360_web` |
| `worker` | `tender360_jobs` |

Nouvelle tâche de fond : ajouter une ligne dans `scripts/worker.ts`.

Contrôles : `deploy/rec/outage-check.sh` (arrêt et reprise de la base), `deploy/rec/restore-check.sh` (sauvegarde, restauration dans un conteneur séparé sans réseau, comparaison de toutes les tables). Le workflow `rec.yml` exécute l'ensemble.

Suppression des données REC : `docker compose --env-file deploy/rec/.env -f deploy/rec/compose.yml down -v`.
