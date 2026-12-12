# Isolation des entreprises à l'exécution

Remplace l'ancien pilote `postgres-tenant-context`, qui n'était appelé par aucune route.

## Rôles PostgreSQL

| Rôle | Usage | Droits |
|---|---|---|
| propriétaire | migrations, sauvegardes | jamais utilisé par l'application |
| `tender360_web` (groupe `tender360_app`) | serveur web, `DATABASE_URL` | lignes de l'entreprise courante uniquement |
| `tender360_jobs` (groupe `tender360_worker`) | tâches de fond, `WORKER_DATABASE_URL` | liste explicite de tables, toutes entreprises |

Le serveur web ne peut ni activer un abonnement, ni réécrire le journal d'audit, ni modifier un événement de paiement, ni écrire un avis public.

## Règles de code

- Toute lecture ou écriture d'une table d'entreprise passe par `withTenant` (contrôle d'appartenance et portée dans la même transaction) ou `withCompanyScope` (entreprise déjà autorisée).
- Hors portée, PostgreSQL ne renvoie aucune ligne.
- SQLite (développement, tests unitaires) n'a pas de RLS : seul le contrôle d'appartenance y protège les données. Une fonctionnalité n'est qualifiée qu'après passage sous PostgreSQL.
- Les tables d'identité (`User`, `AuthSession`, `MfaFactor`, `PasswordCredential`, `LoginAttempt`) ne sont pas sous RLS : elles sont lues avant toute portée.

## Migrations

```bash
scripts/pg-schema.sh   # génère prisma/postgres/schema.prisma depuis prisma/schema.prisma
DATABASE_URL="$ADMIN_DATABASE_URL" bunx prisma migrate deploy --schema prisma/postgres/schema.prisma
psql "$ADMIN_DATABASE_URL" -v app_password=... -v worker_password=... -f scripts/create-runtime-roles.sql
```

Base déjà créée par `prisma db push` : la sauvegarder, vérifier l'absence d'écart avec `0001_baseline`, puis `prisma migrate resolve --applied 0001_baseline`.

Retour arrière : les migrations 0002 et 0003 n'ajoutent que des tables, colonnes et politiques ; la version précédente de l'application fonctionne avec le rôle propriétaire. Pour une annulation complète, restaurer la sauvegarde.

Une nouvelle table portant `companyId` sans RLS forcée fait échouer `scripts/test-rls-runtime.ts`.
