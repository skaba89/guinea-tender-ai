# Pilote de lecture des DAO par DSIG AI Gateway

`POST /api/dao/ocr` reçoit un formulaire multipart contenant `companyId` et
`file`. Le PDF est limité à 5 Mio. La route exige une session vérifiée,
l’origine configurée et le droit `bid:write` sur la société. La lecture
utilise le quota `monthlyAiRuns`. La réponse indique les pages lisibles,
les pages à revoir et les avertissements de la Gateway. Chaque page garde
la méthode d’extraction et, si elle existe, la confiance OCR de 0 à 100.
Une page vide, une page signalée par la Gateway ou un OCR sans confiance
ou sous 75 est placé dans `unresolvedPages` avec son motif et son texte
partiel. Le seuil de 75 est un seuil de tri en recette. Toute lecture demande
une validation humaine, y compris lorsque toutes les pages sont lisibles.

Pour une recette isolée, configurer `APP_ORIGIN` avec l’origine exacte de
l’application, `DAO_GATEWAY_OCR_URL` avec l’origine privée de la Gateway et
`DAO_GATEWAY_OCR_KEY` avec une clé serveur dédiée au scope `documents:write`.
`ENABLE_DAO_GATEWAY_OCR=true` active le pilote. Sans cette variable, la route
est désactivée. Les clients ne reçoivent jamais la clé et ne choisissent pas
la destination. Le serveur ne persiste pas le PDF ni le texte de la réponse.

```bash
bun test src/lib/dao-gateway-ocr.test.ts src/lib/dao-pdf-intake.test.ts
bun scripts/smoke-dao-gateway.ts /chemin/dao-synthetique.pdf
```

Pour le test réseau, le PDF doit contenir deux pages image avec
« Attestation fiscale » en page 1 et « 20/12/2026 » en page 2. Le test appelle
le même adaptateur que la route. La session, le quota, la revue du dossier et
les usages RAG nécessitent une recette séparée de la route applicative.
