# Modèle de relations juridiques GLEIF — cadrage d'analyse

## Statut et périmètre

Document de conception isolé. Aucun changement de données métier, connecteur, catalogue ETF, migration, Worker, API ou interface. Aucun enregistrement de l'archive GLEIF n'est importé.

L'archive officielle GLEIF du 5 décembre 2026 est une référence externe d'analyse uniquement :
- contenu : `GLEIF_FULL_PUBLISHED` ;
- `ContentDate` XML : `2026-12-05T09:00:01Z` ;
- 681 748 relations ;
- taille : 38 505 415 octets ;
- empreinte SHA-256 vérifiée localement dans le rapport du probe.

L'empreinte n'est pas recopiée ici : la reprendre exclusivement depuis le rapport du probe.

## Sémantique des relations

| Objet source | Type RR-CDF | Objet cible | Sens |
|---|---|---|---|
| Fonds | `IS_FUND-MANAGED_BY` | Gestionnaire légal | Le fonds est géré par le gestionnaire déclaré |
| Compartiment | `IS_SUBFUND_OF` | Fonds parapluie | Le compartiment appartient au fonds parapluie |
| Feeder | `IS_FEEDER_TO` | Master | Le feeder est relié au fonds maître |

Conserver les codes et l'orientation StartNode → EndNode publiés. Ne pas généraliser ces liens en une relation « émetteur → fonds ». GLEIF décrit un enregistrement par relation et distingue les entités liées de l'enregistrement administratif de cette relation.

Références : RR-CDF 2.1, documentation et notes de version ; GLEIF API Changes pour les trois relations de fonds.

## Deux champs sémantiquement distincts — avec règles de cohérence

Le modèle conserve séparément les deux valeurs source :

- `relationship_status` = RR-CDF `Relationship/RelationshipStatus`, XPath `/RelationshipRecord/Relationship/RelationshipStatus`. Valeurs : `ACTIVE`, `INACTIVE`, `NULL`.
- `registration_status` = RR-CDF `Registration/RegistrationStatus`, XPath `/RelationshipRecord/Registration/RegistrationStatus`. C'est le statut d'enregistrement de la relation auprès du Managing LOU. Le terme `record_status` peut être utilisé comme alias interne, mais le nom source doit rester explicite et documenté.

Ces champs ne sont jamais interchangeables et aucune valeur ne doit être calculée à partir de l'autre. En revanche, les règles de validation GLEIF imposent des combinaisons cohérentes. Séparation des champs ne signifie donc pas indépendance sans contraintes.

### Règles normatives et exceptions

D'après les State Transition and Validation Rules GLEIF v2.8.6 du 30 septembre 2026 :

- `RegistrationStatus=PUBLISHED` implique normalement `RelationshipStatus=ACTIVE` et `ValidationSources` différent de `PENDING`.
- `RegistrationStatus=RETIRED` implique `RelationshipStatus=INACTIVE`.
- `RegistrationStatus=CANCELLED` ne doit pas être publié.
- `RelationshipStatus=NULL` est prévu notamment lorsque `RegistrationStatus` vaut `DUPLICATE` ou `ANNULLED`.
- Une relation `INACTIVE` doit avoir un statut d'enregistrement parmi `RETIRED`, `PENDING_TRANSFER` ou `PENDING_ARCHIVAL` selon le contrôle qualité GLEIF C000256.
- Il existe des cas particuliers explicitement documentés pour les fonds en formation : les relations peuvent temporairement être `NULL` avec `RegistrationStatus=PUBLISHED`. Cette exception ne doit pas être généralisée ; elle doit être contrôlée avec le contexte du fonds et les règles de transition applicables.

Ne pas transformer ces règles en coercition. Une combinaison inattendue doit être conservée telle que reçue, signalée et classée (violation normative, exception documentée, ou cas à investiguer). Ne jamais corriger silencieusement les données à l'import ou à l'analyse.

Statuts d'enregistrement : ne pas coder en dur une liste réduite telle que PUBLISHED/RETIRED/ANNULLED. Préserver toute valeur source et s'appuyer sur la version applicable de la liste de statuts GLEIF. Les statuts transitoires et d'erreur d'enregistrement doivent être pris en compte.

## Modèle logique minimal pour une éventuelle intégration future

Une relation candidate devra conserver :
- `start_node_lei` et `end_node_lei` (sans inversion) ;
- `relationship_type` exact ;
- `relationship_status` nullable ;
- `registration_status` distinct ;
- dates/périodes de relation si présentes ;
- `validation_sources`, `managing_lou` et autres champs de contrôle utiles si présents ;
- identifiant de provenance, nom/version du fichier, `ContentDate`, date de récupération et empreinte vérifiée.

Ne conserver que les champs réellement présents dans la source et leur provenance. Ne jamais inférer une identité juridique à partir d'un nom commercial d'ETF ou d'un ticker. Le LEI identifie l'entité ; les relations ne prouvent pas à elles seules qu'une entité est l'émetteur commercial d'un produit.

## Contrôles d'analyse requis sur l'archive de référence

1. Parser l'archive en lecture seule et vérifier le schéma RR-CDF / la structure effective du fichier.
2. Contrôler les 681 748 enregistrements annoncés : nombre réel, doublons, erreurs de parsing et couverture des types de relation.
3. Produire des distributions indépendantes de `RelationshipStatus` et `RegistrationStatus`, en gardant les valeurs NULL, absentes et inconnues distinctes.
4. Contrôler les combinaisons de statuts selon la version des règles GLEIF applicable au fichier, en isolant les exceptions de fonds en formation.
5. Contrôler format et cohérence des LEI StartNode/EndNode, présence des nœuds, sens source/cible et références croisées.
6. Détecter les doublons exacts sans fusionner des enregistrements qui diffèrent par statut, période ou provenance.
7. Produire un rapport traçable avec compteurs, exemples anonymisés si nécessaire, règle appliquée, source, limites et liste des anomalies.
8. Ne pas exclure les relations inactives ou les enregistrements retirés/annulés de l'analyse historique ; les vues « courantes » doivent être des vues dérivées et documentées.

## Matrice de tests

Les cas suivants doivent être testés comme conservation et validation, et non supposés tous présents dans le fichier :

| RelationshipStatus | RegistrationStatus | Attendu |
|---|---|---|
| ACTIVE | PUBLISHED | Cohérent sous réserve des autres règles de publication |
| INACTIVE | RETIRED | Cohérent |
| INACTIVE | PENDING_TRANSFER | Cohérence à vérifier selon le cycle de transfert |
| INACTIVE | PENDING_ARCHIVAL | Cohérence à vérifier selon le cycle de transfert |
| NULL | DUPLICATE | Conserver les deux valeurs ; cas prévu |
| NULL | ANNULLED | Conserver les deux valeurs ; cas prévu |
| NULL | PUBLISHED | Ne pas rejeter sans examiner l'exception documentée de fonds en formation |
| INACTIVE | PUBLISHED | Conserver les valeurs brutes et signaler la violation de règle |
| ACTIVE | RETIRED | Conserver les valeurs brutes et signaler la violation de règle |
| valeur inconnue | valeur inconnue | Préserver les valeurs brutes et signaler les valeurs non reconnues |
| valeur absente | valeur absente | Conserver l'absence/NULL sans valeur par défaut |

Tests supplémentaires :
- aucun mapping ne copie `RegistrationStatus` dans `RelationshipStatus` ni inversement ;
- les filtres sur un champ ne réécrivent jamais l'autre ;
- l'ordre d'application des filtres ne modifie pas les données sources ;
- les valeurs inconnues ne sont pas converties silencieusement en NULL ;
- les règles et exceptions sont versionnées avec la date de contenu du fichier.

## Conditions de passage à une phase applicative

Aucune intégration applicative ne peut être proposée tant que ne sont pas disponibles :
1. échantillons GLEIF réels et traçables pour les trois relations de fonds ;
2. vérification de la structure exacte du fichier du 5 décembre et du schéma RR-CDF applicable ;
3. rapport des distributions et de la matrice de cohérence des statuts ;
4. tests automatisés couvrant orientation, conservation, règles et exceptions ;
5. revue indépendante du modèle et du rapport d'analyse ;
6. preuve qu'aucune donnée de l'archive n'a été importée dans les données de production InvestPilot.

## Garde-fous InvestPilot

- Archive GLEIF : matériau de contrôle externe uniquement, aucune ingestion dans les données InvestPilot.
- Aucun changement de schéma D1, Worker, API ou interface pendant cette phase.
- Aucun changement Amundi, connecteurs émetteurs ou épargne salariale.
- `develop` reste sur la référence 0.12.16 ; PR #144 et #145 restent intactes et isolées.
- Pas de fusion ni de déploiement sans revue indépendante, tests complets et accord explicite.

## Références officielles examinées

- RR-CDF 2.1 — documentation du format : https://www.gleif.org/content/4_lei-data/1_access-and-use-lei-data/4_level-2-data-relationship-record-rr-cdf-2-1-format/rr-cdf_version_2.1-documentation.html
- State Transition and Validation Rules v2.8.6 (2026-09-30), notamment §§ 3.50 à 3.52 et 3.57 : https://www.gleif.org/media/pages/lei-data/gleif-data-quality-management/downloads/fc99ee12dc-1791359395/2026-09-30_state-transition-validation-rules_2.8.6_final.pdf
- GLEIF Data Quality Check C000256 : https://www.gleif.org/en/lei-data/gleif-data-quality-management/data-quality-checks/details
- GLEIF API Changes — relations de fonds : https://www.gleif.org/content/4_lei-data/1_access-and-use-lei-data/6_supporting-documents/GLEIF-API-Changes-Documentation.html

## Contraintes spécifiques aux relations de fonds — RR-CDF 2.1 / règles v2.8.6

La section 3.50 des State Transition and Validation Rules GLEIF v2.8.6 (30 septembre 2026) ajoute des contrôles structurels qui doivent être testés séparément de la seule cohérence des statuts :

- Le `StartNode` de toute relation de fonds doit être une entité de catégorie `FUND`.
- Pour `IS_SUBFUND_OF`, le `EndNode` doit également être de catégorie `FUND`.
- Pour `IS_FEEDER_TO`, le `EndNode` doit également être de catégorie `FUND`.
- Pour `IS_FUND-MANAGED_BY`, le `EndNode` peut être de catégorie `FUND`, `GENERAL` ou `SOLE_PROPRIETOR`. Ne pas imposer à tort que tout gestionnaire soit lui-même catégorisé `FUND`.
- Une entité de fonds peut fournir au maximum un Relationship Record de type `IS_SUBFUND_OF` et au maximum un de type `IS_FEEDER_TO`.
- Une relation de fonds `ACTIVE` doit comporter un `RelationshipPeriod` de type `RELATIONSHIP_PERIOD`, avec `StartDate` renseignée et sans `EndDate`.
- Pour les trois types de relation de fonds (`IS_FUND-MANAGED_BY`, `IS_SUBFUND_OF`, `IS_FEEDER_TO`), aucun `RelationshipPeriod` de type `ACCOUNTING_PERIOD` ne doit être présent.
- Les périodes `DOCUMENT_FILING_PERIOD` restent possibles si applicables. Les règles générales de cardinalité et de cohérence des périodes de la section 3.51 continuent de s'appliquer.

Ces contrôles exigent l'accès aux enregistrements Level 1 des nœuds pour vérifier leurs catégories ; le seul RR-CDF ne suffit pas toujours à établir la catégorie des entités. Une catégorie absente ou non résolue doit être classée « non vérifiable » plutôt que déclarée valide.

### Cas de tests structurels à ajouter

| Type de relation | StartNode | EndNode | Périodes | Attendu |
|---|---|---|---|---|
| IS_FUND-MANAGED_BY | FUND | FUND | RELATIONSHIP_PERIOD valide | Conforme sur les catégories |
| IS_FUND-MANAGED_BY | FUND | GENERAL | RELATIONSHIP_PERIOD valide | Conforme sur les catégories |
| IS_FUND-MANAGED_BY | FUND | SOLE_PROPRIETOR | RELATIONSHIP_PERIOD valide | Conforme sur les catégories |
| IS_SUBFUND_OF | FUND | FUND | RELATIONSHIP_PERIOD valide | Conforme sur les catégories |
| IS_FEEDER_TO | FUND | FUND | RELATIONSHIP_PERIOD valide | Conforme sur les catégories |
| relation de fonds ACTIVE | FUND | cible conforme | RELATIONSHIP_PERIOD sans EndDate | Conforme sur la période |
| relation de fonds | FUND | cible conforme | ACCOUNTING_PERIOD présent | Violation à signaler |
| IS_SUBFUND_OF ou IS_FEEDER_TO | FUND | cible conforme | plus d'un enregistrement de même type pour le fonds | Violation à signaler |
| relation de fonds | catégorie inconnue | cible quelconque | période quelconque | Non vérifiable ; conserver la donnée |

Référence normative : State Transition and Validation Rules GLEIF v2.8.6, §§ 3.50 et 3.51, notamment pages 103 et 81-82 du PDF officiel.

## Contrôles qualité transverses à ne pas oublier

Les contrôles GLEIF publiés complètent les règles structurelles précédentes. Ils doivent être implémentés comme des contrôles distincts, avec leur niveau de sévérité et leur précondition, et non comme des rejets génériques :

- **C000260 / C000266 — période de relation :** pour les relations applicables, présence d'un `RELATIONSHIP_PERIOD` avec `StartDate`. Les enregistrements `ANNULLED`, `DUPLICATE`, `PENDING_TRANSFER` et `PENDING_ARCHIVAL` sont exclus de certaines préconditions ; ne pas leur appliquer aveuglément le contrôle des relations publiables.
- **C000252 — relation retirée :** un enregistrement `RETIRED` doit avoir un `RELATIONSHIP_PERIOD` avec `StartDate` et `EndDate`. Ne pas appliquer l'exigence « sans EndDate » des relations actives aux relations retirées.
- **C000366 — date plausible :** lorsque la date de création de l'entité Level 1 est connue et que la relation est dans le périmètre du contrôle, `RelationshipPeriod/StartDate` ne doit pas précéder `EntityCreationDate`. Si la fiche Level 1 manque, classer le contrôle non vérifiable.
- **C000301 — unicité des relations :** le contrôle porte sur les relations de types `IS_DIRECTLY_CONSOLIDATED_BY`, `IS_ULTIMATELY_CONSOLIDATED_BY`, `IS_SUBFUND_OF`, `IS_FUND-MANAGED_BY`, `IS_FEEDER_TO` et `IS_INTERNATIONAL_BRANCH_OF`. Sa précondition exclut `PENDING_TRANSFER` et `PENDING_ARCHIVAL` et exige une période `RELATIONSHIP_PERIOD` avec `StartDate`. Implémenter la comparaison selon la définition GLEIF complète et les périodes ; ne pas inventer une clé de doublon simplifiée fondée uniquement sur StartNode/EndNode.
- **C000365 — périodes comptables des fonds :** aucune période `ACCOUNTING_PERIOD` ne doit être présente dans les relations de fonds. Ce contrôle confirme l'interdiction déjà décrite plus haut.
- **C000382 — cible des relations de fonds :** pour les relations publiées ou lapsed `IS_SUBFUND_OF` et `IS_FEEDER_TO`, vérifier que le nœud cible Level 1 est de catégorie `FUND`, sous réserve de la juridiction japonaise explicitement exclue par la précondition.
- **C000383 — catégorie des fonds :** pour les entités ayant des relations enfants publiées/lapsed `IS_SUBFUND_OF` ou `IS_FEEDER_TO`, vérifier `EntityCategory=FUND` ou, selon la règle, `EntityLegalFormCode=MP7S` ; la juridiction japonaise est exclue de la précondition.
- **C000384 — gestionnaire d'un fonds :** si la cible de `IS_FUND-MANAGED_BY` est elle-même de catégorie `FUND`, contrôler l'existence de la relation `IS_SUBFUND_OF` correspondante vers le fonds concerné. Sinon, le contrôle accepte les catégories de gestionnaire non-FUND.
- **C000386 — unicité du gestionnaire actif :** vérifier qu'un fonds ne déclare qu'une seule relation active `IS_FUND-MANAGED_BY`, selon la précondition et la définition complète du contrôle.
- Les contrôles de catégories et de gestion nécessitent les fiches Level 1 et les relations croisées ; en leur absence, classer « non vérifiable », pas conforme.

La sévérité GLEIF (REQUIRED, EXPECTED, EXCELLENT, etc.) doit être conservée dans le rapport d'audit. Un contrôle « non vérifiable » faute de fiche Level 1 ne doit pas être compté comme conforme.

Référence : catalogue officiel des contrôles qualité GLEIF, identifiants C000252, C000260, C000266, C000301, C000365, C000366, C000383 et C000384.
