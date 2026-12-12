# Analyse des DAO par DSIG AI Gateway

Page `/workspace/compliance`. Aucune API d'IA commerciale : la lecture et les modèles sont ceux de la [DSIG AI Gateway](https://github.com/skaba89/dsig-ai-gateway), qui ne sert que des modèles Ollama locaux.

## Parcours

1. **Dépôt** (`POST /api/dao/analyses`, multipart) : PDF de 5 Mio et 50 pages au plus. Un dossier long s'envoie en plusieurs parties, jusqu'à 300 pages. Le PDF n'est pas conservé : seuls son SHA-256 et le texte de ses pages le sont, dans `DaoAnalysis`.
2. **Lecture** par `/v1/documents/extract` : texte natif ou OCR. Une page vide, signalée par la Gateway, ou lue par OCR sans confiance ou sous 75 %, est listée « à comparer avec l'original ».
3. **Recherche des exigences** (`POST /api/dao/analyses/step`), lot par lot. Les pages sont découpées en passages numérotés. Le modèle ne renvoie que des numéros (`4:A:O`) : il ne peut donc pas inventer une citation. Des règles par mots-clés complètent sa sélection. Avant l'enregistrement, chaque citation est encore comparée mot pour mot à sa page.
4. **Décision humaine** (`POST /api/dao/analyses/review`) : valider, écarter, préciser, ajouter une exigence, puis remplir la matrice de conformité avec un justificatif du coffre ou de la bibliothèque approuvée.

Chaque lot est enregistré séparément : une interruption ou une panne reprend au même lot. Un bail de 5 minutes empêche deux analyses simultanées du même dossier.

Sans Gateway, le dossier s'enregistre sans lecture et les exigences se saisissent à la main ; elles portent la mention « citation non comparée ». Sans modèle mais avec la lecture, le repérage par mots-clés suffit.

Les exigences rattachées à une candidature sont figées dès qu'elle quitte la rédaction.

## Configuration

| Variable | Rôle |
|---|---|
| `ENABLE_DAO_GATEWAY_OCR` | `true` active la lecture |
| `DAO_GATEWAY_OCR_URL`, `DAO_GATEWAY_OCR_KEY` | origine de la Gateway, clé de portée `documents:write` |
| `ENABLE_DAO_AI` | `true` active l'assistant |
| `DSIG_CHAT_URL`, `DSIG_CHAT_KEY` | origine de la Gateway, clé de portée `chat` |

Les clés restent côté serveur et le navigateur ne choisit jamais la destination.

## Limites de la Gateway prises en compte

Invite de 6 000 caractères, réponse de 256 jetons, une inférence à la fois, 5 secondes entre deux appels d'une même clé, 180 secondes par inférence. Un refus court (`Retry-After` ≤ 10 s) est attendu deux fois au plus ; au-delà, l'analyse s'arrête et peut être reprise.

## Quota

`monthlyAiRuns` : une unité par fichier lu, puis une unité tous les dix lots soumis au modèle, réservée avant l'appel. Les mots-clés ne consomment rien.

## Mesures conservées

Par dossier, dans `metricsJson` : durée de lecture par fichier, nombre d'appels, durée totale et maximale, jetons, réponses inexploitables, échecs de la Gateway, lots traités sans modèle.

```bash
bun test src/lib/dao-analysis.test.ts src/lib/dao-passages.test.ts src/lib/dsig-gateway.test.ts src/lib/dao-gateway-ocr.test.ts
bun scripts/smoke-dao-gateway.ts /chemin/dao-synthetique.pdf
```
