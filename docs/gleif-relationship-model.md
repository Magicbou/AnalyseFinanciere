# Modèle de relations juridiques GLEIF — cadrage d'analyse

## Statut et périmètre

Document de conception isolé. Cette étape ne modifie ni les données métier, ni les connecteurs, ni le catalogue ETF, ni les migrations de production. Elle n'ajoute aucun enregistrement issu de l'archive GLEIF.

L'archive officielle GLEIF du 5 décembre 2026 est conservée comme référence externe d'analyse uniquement. Les éléments de contrôle communiqués pour cette archive sont :
- contenu : `GLEIF_FULL_PUBLISHED` ;
- `ContentDate` XML : `2026-12-05T09:00:01Z` ;
- 681 748 relations ;
- taille : 38 505 415 octets ;
- empreinte SHA-256 vérifiée localement dans le rapport du probe.

L'empreinte elle-même n'est pas recopiée ici : elle doit être reprise depuis le rapport du probe, jamais reconstruite ou supposée.

## Sémantique des relations à préserver

| Objet source | Type de relation GLEIF | Objet cible | Sens métier |
|---|---|---|---|
| Fonds | `IS_FUND-MANAGED_BY` | Gestionnaire légal | Le fonds est géré par le gestionnaire légal déclaré |
| Compartiment | `IS_SUBFUND_OF` | Fonds parapluie | Le compartiment appartient au fonds parapluie |
| Feeder | `IS_FEEDER_TO` | Master | Le feeder est relié au fonds maître |

Les codes de relation doivent être conservés tels que publiés par GLEIF. Ne pas les remplacer par une relation générique « émetteur → fonds » et ne pas inverser source et cible.

## Deux statuts indépendants

Le modèle doit porter deux champs distincts, sans conversion implicite entre eux :

- `relationship_status` : état de la relation, valeurs observées attendues `ACTIVE`, `INACTIVE` ou `NULL`.
- `record_status` : état de l'enregistrement GLEIF, par exemple `PUBLISHED`, `RETIRED`, `ANNULLED`, etc.

Règles impératives :
1. Ne jamais déduire `relationship_status` de `record_status`, ni l'inverse.
2. Préserver la valeur source exacte ; une valeur absente reste `NULL`, elle n'est pas remplacée par `ACTIVE` ou `PUBLISHED`.
3. Ne pas filtrer les relations inactives ou les enregistrements retirés/annulés lors de l'analyse de référence : ils peuvent être nécessaires pour comprendre l'historique et les contradictions.
4. Toute règle de sélection d'une relation « courante » devra être explicitée et testée séparément ; elle ne fait pas partie de ce cadrage.

## Modèle logique proposé pour une future intégration

Une relation candidate devra pouvoir représenter au minimum :
- identifiant de l'entité source (LEI) ;
- identifiant de l'entité cible (LEI) ;
- code de relation GLEIF exact ;
- `relationship_status` nullable ;
- `record_status` distinct ;
- référence de provenance au fichier/source et à sa date de contenu.

Les noms d'entités, catégories, dates de validité et autres attributs ne doivent être ajoutés que s'ils sont réellement présents dans les enregistrements source et accompagnés de leur provenance. Ne pas déduire une identité juridique à partir du nom commercial d'un ETF ou de son ticker.

## Contrôles d'analyse requis avant toute décision d'intégration

- Vérifier les codes de relation et le sens source/cible sur des exemples réels de chaque type.
- Vérifier indépendamment les distributions de `relationship_status` et `record_status`, y compris les valeurs nulles et inconnues.
- Contrôler les LEI source/cible, leur format et leur présence dans le référentiel d'entités utilisé pour l'analyse.
- Détecter les doublons exacts sans confondre deux enregistrements ayant des statuts ou périodes différents.
- Conserver les relations inactives, retirées ou annulées dans les résultats d'audit ; les règles de sélection doivent être présentées comme des vues dérivées.
- Produire un rapport d'écarts traçable avec exemples, compteurs, source et limites.

## Tests de non-régression à exiger

1. Un fonds relié à son gestionnaire légal par `IS_FUND-MANAGED_BY`.
2. Un compartiment relié à son fonds parapluie par `IS_SUBFUND_OF`.
3. Un feeder relié à son master par `IS_FEEDER_TO`.
4. Même `record_status` avec des `relationship_status` différents : les deux champs restent distincts.
5. Même `relationship_status` avec des `record_status` différents : les deux champs restent distincts.
6. Valeurs nulles et valeurs non reconnues préservées sans coercition.
7. Aucun import de l'archive ni création de données de production pendant cette phase.

## Garde-fous InvestPilot

- L'archive GLEIF est un matériau de vérification externe, pas une source à ingérer dans les tables applicatives.
- Aucun changement de schéma D1, de Worker, d'API ou d'interface dans cette phase documentaire.
- Aucun changement sur le catalogue Amundi, les connecteurs émetteurs ou l'épargne salariale.
- La branche `develop` reste la référence 0.12.16 ; les PR #144 et #145 restent isolées et ne sont ni fusionnées ni retargetées par ce chantier.
- Pas de fusion ni de déploiement sans audit indépendant, tests complets et accord explicite.


## Matrice de tests de séparation des statuts

Les cas suivants sont des tests de conservation des champs, pas une affirmation que chaque combinaison est présente dans l'archive :

| relationship_status | record_status | Résultat attendu |
|---|---|---|
| ACTIVE | PUBLISHED | Conserver les deux valeurs |
| INACTIVE | PUBLISHED | Conserver les deux valeurs ; ne pas promouvoir en actif |
| NULL | PUBLISHED | Conserver le statut de relation NULL |
| ACTIVE | RETIRED | Conserver les deux valeurs ; ne pas réactiver l'enregistrement |
| INACTIVE | ANNULLED | Conserver les deux valeurs |
| NULL | valeur absente | Conserver les deux champs comme NULL |
| valeur inconnue | valeur inconnue | Préserver la valeur brute et signaler la valeur non reconnue |

Les tests doivent aussi vérifier que :
- filtrer les enregistrements `PUBLISHED` ne réécrit pas le statut de relation ;
- filtrer les relations `ACTIVE` ne réécrit pas le statut d'enregistrement ;
- l'ordre d'application de ces deux filtres ne change pas les valeurs conservées ;
- une valeur inconnue n'est jamais convertie silencieusement en `NULL`.

## Conditions de passage à une phase applicative

Aucune intégration applicative ne peut être proposée tant que les éléments suivants ne sont pas réunis :
1. revue indépendante de la sémantique et du sens source/cible ;
2. échantillons GLEIF réels et traçables pour les trois types de relation ;
3. vérification de la structure exacte des champs XML/JSON du fichier officiel ;
4. rapport des distributions et valeurs nulles des deux statuts, calculées séparément ;
5. tests automatisés couvrant la matrice ci-dessus et les trois relations ;
6. preuve explicite qu'aucune donnée de l'archive n'a été importée dans InvestPilot pendant la phase d'analyse.
