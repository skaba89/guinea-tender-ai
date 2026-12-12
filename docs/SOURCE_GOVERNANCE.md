# Sources d'avis : décisions et preuves

Règle : une source n'est collectée que si son éditeur autorise clairement l'accès automatisé **et** la réutilisation commerciale (Tender360 est un service payant). Dans le doute, elle reste désactivée. La décision est inscrite dans `src/lib/source-registry.ts` : la commande de collecte refuse toute autre source, et la page « Opportunités » affiche l'état et le motif à l'utilisateur.

Vérifications faites le 12 décembre 2026, depuis le serveur, avec un agent identifié, sans contourner aucun blocage.

| Source | Accès constaté | Conditions | Décision |
|---|---|---|---|
| Banque mondiale, jeu de données « Procurement Notice » (DS00979), `datacatalogapi.worldbank.org` | API documentée sur Finances One, HTTP 200. Pas de `robots.txt` sur l'hôte de l'API (404) ; celui de `financesone.worldbank.org` n'interdit rien | CC BY 4.0, classé « Public ». La page des licences du catalogue précise : copie, modification et distribution « for any purpose, including commercial use », avec attribution et mention des modifications | **Autorisée** |
| Banque mondiale, API de recherche `search.worldbank.org/api/v2/procnotices` (utilisée jusqu'ici) | HTTP 200 | Conditions générales du site : « you may not in any event use the APIs to facilitate commercial uses of the Materials » | **Retirée du code** |
| DGCMP Guinée, `dgcmp.gov.gn` | HTTP 403, y compris sur `robots.txt` | Non consultables | Désactivée |
| ARMP Guinée, `armpguinee.org` | Accessible ; `robots.txt` n'interdit que `/wp-admin/`. Les hôtes `armp.gov.gn` présentent un certificat invalide | Aucune condition de réutilisation publiée, seulement « Copyright © 2024 ARMP - GUINÉE » | Désactivée : accord écrit à demander |
| DNCMP, `dncmp.gov.gn` | Le nom de domaine n'existe pas | — | Sans objet |
| JAO Guinée, `jaoguinee.com` | Accessible ; `robots.txt` sans interdiction | Éditeur privé, aucune condition publiée. L'absence d'interdiction dans `robots.txt` n'est pas une licence | Désactivée : accord écrit à demander |
| Banque africaine de développement, `afdb.org` | HTTP 403 sur `robots.txt` (protection anti-robots) | Usage « personal and non-commercial » ; l'usage commercial exige un accord écrit | Désactivée |
| UNGM, `ungm.org` | HTTP 403 sur `robots.txt` | Non examinées | Désactivée, absente du registre |

Lecture des conditions par un agent logiciel : elle ne remplace pas un avis juridique. Avant une ouverture commerciale, faire confirmer la ligne « Banque mondiale » et l'attribution affichée.

## Obligations liées à la licence CC BY 4.0

- Attribution et lien vers le jeu de données : affichés dans le bloc « Sources » de la page Opportunités, avec un lien vers chaque avis d'origine.
- Mention des modifications : les intitulés sont repris tels quels ; le statut (ouvert, clos…) est déduit par Tender360 et annoncé comme tel.

## Ce que la source ne fournit pas

- L'acheteur (agence d'exécution), le montant, les pièces et l'heure limite. L'interface l'indique et renvoie à l'avis d'origine. La date limite est prise à la fin du jour (UTC, heure de Guinée).
- Une annulation n'est enregistrée que si la source la publie. Un avis ouvert qui disparaît de la source passe à « statut à vérifier », jamais à « annulé ».

## Ajouter une source

1. Conserver la preuve de l'autorisation (licence, conditions ou accord écrit), l'URL canonique et le débit admis.
2. Écrire l'adaptateur et ses tests (pays, dates, statut, identité), avec des réponses fabriquées marquées comme telles.
3. Passer `authorized` à `true` dans le registre et compléter ce tableau.
