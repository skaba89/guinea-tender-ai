# Tests de bout en bout

```bash
deploy/rec/up.sh && . deploy/rec/env.sh
scripts/pg-schema.sh && bunx prisma generate --schema prisma/postgres/schema.prisma
export E2E_DISPOSABLE_DATABASE=true E2E_ACCOUNTS_FILE=/tmp/e2e/accounts.json   # hors dépôt
bun e2e/seed.ts
bunx playwright test -c e2e/playwright.config.ts
```

Base jetable uniquement. Pour ajouter un parcours, créer `e2e/<parcours>.spec.ts` :

```ts
import { expect, test } from '@playwright/test';
import { api, companies, session } from './support';

test.use({ storageState: session('member') }); // owner, approver, member, viewer (Alpha) ou other (Bêta)
test('…', async ({ page }) => { await page.goto('/workspace/…'); });
```

`pages.spec.ts` et `access.spec.ts` trouvent les pages sur disque : une nouvelle page statique de `/workspace` est contrôlée sans rien ajouter (redirection sans session, 1440, 820, 390 et 360 px, axe-core, erreurs de console). Les données propres à un parcours se créent dans son test ou dans `seed.ts`, toujours marquées `[Fictif]`.
