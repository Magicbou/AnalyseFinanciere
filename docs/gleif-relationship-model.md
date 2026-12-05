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

- **C000260 — périodes des entités actives :** précondition `EntityStatus=ACTIVE` et relations dont `RegistrationStatus` n'est pas `ANNULLED`, `DUPLICATE`, `PENDING_TRANSFER` ou `PENDING_ARCHIVAL`. Exige au moins un `RELATIONSHIP_PERIOD` avec `StartDate`; des périodes `DOCUMENT_FILING_PERIOD` et `ACCOUNTING_PERIOD` sont également requises sous leurs préconditions propres.
- **C000266 — périodes des relations :** précondition sur les relations dont `RegistrationStatus` n'est pas `ANNULLED`, `DUPLICATE`, `PENDING_TRANSFER` ou `PENDING_ARCHIVAL`. Exige au moins un `RELATIONSHIP_PERIOD`; les périodes `DOCUMENT_FILING_PERIOD` dépendent de `ValidationDocuments=REGULATORY_FILING`; `ACCOUNTING_PERIOD` est exigée uniquement pour les relations de consolidation directe/ultime. Ne pas attribuer à C000266 l'exigence `StartDate` explicite de C000260.
- **C000252 — relation retirée :** un enregistrement `RETIRED` doit avoir un `RELATIONSHIP_PERIOD` avec `StartDate` et `EndDate`. Ne pas appliquer l'exigence « sans EndDate » des relations actives aux relations retirées.
- **C000366 — date plausible :** lorsque la date de création de l'entité Level 1 est connue et que la relation est dans le périmètre du contrôle, `RelationshipPeriod/StartDate` ne doit pas précéder `EntityCreationDate`. Si la fiche Level 1 manque, classer le contrôle non vérifiable.
- **C000301 — unicité des relations :** contrôle EXPECTED visant six types de relation (`IS_DIRECTLY_CONSOLIDATED_BY`, `IS_ULTIMATELY_CONSOLIDATED_BY`, `IS_SUBFUND_OF`, `IS_FUND-MANAGED_BY`, `IS_FEEDER_TO`, `IS_INTERNATIONAL_BRANCH_OF`). La précondition exclut `PENDING_TRANSFER` et `PENDING_ARCHIVAL`, exige une période `RELATIONSHIP_PERIOD` avec `StartDate` pour la relation déclarée et une date de début pour les relations existantes comparées. La règle compare l'Originator, le type, l'EndNode et la date de début selon le statut de la relation existante (`RETIRED`/`ANNULLED`/`DUPLICATE` versus `PUBLISHED`/`LAPSED`). Une clé technique réduite à StartNode/EndNode est insuffisante.
- **C000365 — périodes comptables des fonds :** aucune période `ACCOUNTING_PERIOD` ne doit être présente dans les relations de fonds. Ce contrôle confirme l'interdiction déjà décrite plus haut.
- **C000382 — cible des relations de fonds :** la précondition couvre `IS_SUBFUND_OF` et `IS_FEEDER_TO` publiés ou lapsed, avec une fiche Level 1 cible valide et une juridiction cible différente de `JP`. La cible doit être de catégorie `FUND`.
- **C000383 — catégorie de l'entité fonds :** la précondition couvre les entités ayant des relations enfants `IS_SUBFUND_OF` ou `IS_FEEDER_TO` publiées/lapsed, hors juridiction `JP`. La condition accepte `EntityCategory=FUND` ou `EntityLegalFormCode=MP7S`.
- **C000384 — gestionnaire d'un fonds :** la précondition vise les relations `IS_FUND-MANAGED_BY` publiées dont la cible n'est pas le fonds lui-même. Une cible non-FUND est admise ; si la cible est de catégorie `FUND`, vérifier la relation `IS_SUBFUND_OF` publiée correspondante vers le fonds concerné.
- **C000385 — cohérence du gestionnaire fonds :** contrôle distinct de C000384, à appliquer aux gestionnaires fonds ayant des relations enfants `IS_FUND-MANAGED_BY` publiées ; il vérifie les relations de gestion publiées correspondantes et le lien `IS_SUBFUND_OF` attendu selon la définition GLEIF. Ne pas le fusionner avec le contrôle de catégorie du gestionnaire.
- **C000386 — unicité du gestionnaire actif :** contrôle de précision EXCELLENT ; la précondition porte sur les fonds `ISSUED` ou `LAPSED` ayant des relations `IS_FUND-MANAGED_BY`. Vérifier l'unicité du gestionnaire actif selon la condition complète du catalogue, sans assimiler nombre total de relations historiques et nombre de gestionnaires actifs.
- **C000379 — adresse du fonds avec gestionnaire externe :** lorsque le fonds déclare un `IS_FUND-MANAGED_BY` publié ou lapsed vers une entité externe, contrôler la présence d'une mention `c/o` dans l'adresse du siège (`HeadquartersAddress`) selon les champs admis par le contrôle. Ce contrôle EXCELLENT nécessite la fiche Level 1 du fonds.
- **C000253 — parent retiré :** si l'EndNode est `RETIRED` (hors statuts de relation exclus par la précondition), la `RelationshipStatus` attendue est `INACTIVE`.
- **C000254 — enfant retiré :** pour une entité enfant `RETIRED`, les relations concernées doivent avoir `RelationshipStatus=INACTIVE`.
- **C000261 — enfant lapsed :** les relations déclarées par une entité `LAPSED` doivent être `LAPSED` ou conserver leur statut immuable selon la règle.
- **C000264 / C000265 — nœud invalide :** lorsque l'entité source (C000264) ou la cible (C000265) est `DUPLICATE` ou `ANNULLED`, les relations concernées doivent être `ANNULLED`.
- **C000270 — transfert :** pour une entité `PENDING_TRANSFER` ou `PENDING_ARCHIVAL`, le statut d'enregistrement de ses relations doit correspondre au statut de l'entité.
- **C000407 — enfant retiré et même Managing LOU :** pour les relations enfants dont le Managing LOU correspond à celui de l'entité retirée, les statuts hors exclusions doivent devenir `RETIRED`.
- Les contrôles de catégories et de gestion nécessitent les fiches Level 1 et les relations croisées ; en leur absence, classer « non vérifiable », pas conforme.

La sévérité GLEIF (REQUIRED, EXPECTED, EXCELLENT, etc.) doit être conservée dans le rapport d'audit. Un contrôle « non vérifiable » faute de fiche Level 1 ne doit pas être compté comme conforme.

Référence : catalogue officiel des contrôles qualité GLEIF, identifiants C000252, C000256, C000260, C000266, C000301, C000365, C000366 et C000379 à C000386.

## Errata de précision après confrontation au catalogue GLEIF

Cette section précise les contrôles qualité transverses ci-dessus lorsque leur précondition est plus étroite que la règle structurelle RR-CDF. En cas de divergence de formulation, le catalogue officiel versionné et les règles v2.8.6 prévalent.

- La section 3.51 exige exactement un `RELATIONSHIP_PERIOD` par Relationship Record. Cette période comporte `StartDate` et `PeriodType` ; `EndDate` est facultative et ne doit pas être ajoutée si la relation n'a pas de fin définie. Les fonds en formation constituent une exception de cycle de vie explicitement décrite en section 4.4 : `RelationshipStatus=NULL`, `RegistrationStatus=PUBLISHED` et absence temporaire de `StartDate`.
- C000260 et C000266 n'ont pas la même précondition : C000260 porte notamment sur les entités Level 1 `ACTIVE` et leurs relations applicables ; C000266 contrôle les périodes des relations en excluant notamment `ANNULLED`, `DUPLICATE`, `PENDING_TRANSFER` et `PENDING_ARCHIVAL`. Ne pas résumer ces deux contrôles à une règle générique unique.
- C000252 vise les relations `RETIRED` et exige `RELATIONSHIP_PERIOD` avec `StartDate` et `EndDate`. Les exigences de périodes comptables de C000252 ne concernent que les relations de consolidation directe/ultime, pas les relations de fonds.
- C000301 est un contrôle EXPECTED de détection des doublons introduits. Sa précondition exclut `PENDING_TRANSFER` et `PENDING_ARCHIVAL`, porte sur six types de relation et exige une période `RELATIONSHIP_PERIOD` avec `StartDate`. La comparaison tient compte de l'origine, du type, du nœud cible et des dates de début selon le statut de l'enregistrement existant ; une clé technique réduite à StartNode/EndNode est insuffisante.
- C000382 couvre `IS_SUBFUND_OF` et `IS_FEEDER_TO` dans sa précondition et exclut les cibles de juridiction `JP`. C000383 porte sur les entités ayant des relations enfants de ces deux types, avec exclusion de juridiction `JP`, et admet la forme légale `MP7S` comme alternative à la catégorie `FUND`.
- C000384 et C000385 sont deux contrôles d'intégrité EXCELLENT distincts portant sur les relations de gestion et leurs croisements. C000386 porte sur l'unicité du gestionnaire actif ; il ne faut pas le confondre avec une déduplication brute de toutes les relations historiques.
- Les contrôles C000379 et C000382 à C000386 dépendent de préconditions, de fiches Level 1 ou de relations croisées. Une donnée absente ne permet pas de conclure à la conformité : résultat « non vérifiable » à distinguer de « succès », « échec » et « non applicable ».

## Complément — matrice de cohérence des statuts entre entités et relations

Les statuts d'une relation ne se valident pas uniquement par une matrice locale `RelationshipStatus × RegistrationStatus`. Certaines règles dépendent du statut de l'entité StartNode, de l'EndNode et du Managing LOU. Les contrôles suivants doivent donc être exécutés sur des jointures Level 1 / Level 2 et rester distincts :

- C000253 : parent (EndNode) `RETIRED` → relation `RelationshipStatus=INACTIVE`, sous réserve des exclusions explicites de la précondition.
- C000254 : enfant (StartNode) `RETIRED` → relation `RelationshipStatus=INACTIVE` pour les enregistrements concernés.
- C000261 : enfant `LAPSED` → relation `RegistrationStatus=LAPSED` ou statut immuable autorisé.
- C000264 : enfant `DUPLICATE` ou `ANNULLED` → relation `RegistrationStatus=ANNULLED`.
- C000265 : parent `DUPLICATE` ou `ANNULLED` → relation `RegistrationStatus=ANNULLED`.
- C000270 : entité `PENDING_TRANSFER` ou `PENDING_ARCHIVAL` → statut d'enregistrement des relations aligné sur celui de l'entité.
- C000407 : enfant `RETIRED` et même `ManagingLOU` → relations enfants concernées `RETIRED`, hors statuts explicitement exclus.

Ces règles ne justifient aucune réécriture automatique. L'analyse doit conserver les valeurs sources, qualifier la précondition, et différencier violation, exception, non-applicable et non-vérifiable. Les contrôles C000253/C000254 portent sur `RelationshipStatus`, tandis que C000261/C000264/C000265/C000270/C000407 portent sur `RegistrationStatus` : aucune fusion de ces deux dimensions n'est permise.

Référence officielle : catalogue GLEIF Data Quality Checks, règles C000253, C000254, C000261, C000264, C000265, C000270 et C000407.


## Complément — contrôles du catalogue Data Quality GLEIF consulté le 5 décembre 2026

La lecture du catalogue dynamique officiel (les versions affichées sont propres à chaque contrôle) révèle plusieurs règles spécifiques aux fonds en formation et à la valeur NULL qui complètent la matrice locale des statuts. Elles doivent être évaluées sur le contexte Level 1 de l'entité concernée et les relations Level 2 déclarées :

- **C000326 — RelationshipStatus NULL :** précondition : au moins une relation déclarée avec `RelationshipStatus=NULL`, hors `PENDING_TRANSFER` et `PENDING_ARCHIVAL`. Pour une entité de catégorie `FUND`, le `RegistrationStatus` admis est `DUPLICATE`, `ANNULLED` ou `PUBLISHED`. Pour une entité qui n'est pas de catégorie `FUND`, seuls `DUPLICATE` et `ANNULLED` sont admis. Cette règle explique pourquoi `NULL + PUBLISHED` ne doit pas être accepté génériquement : il est réservé au cas des fonds.
- **C000331 — DUPLICATE / ANNULLED :** une relation dont le `RegistrationStatus` vaut `DUPLICATE` ou `ANNULLED` doit avoir `RelationshipStatus=NULL`. À appliquer en complément de la section 3.52 du STVR.
- **C000332 — catégorie des entités déclarant des relations de fonds :** si les relations déclarées comprennent `IS_SUBFUND_OF`, `IS_FUND-MANAGED_BY` ou `IS_FEEDER_TO` avec `RegistrationStatus=PUBLISHED` ou `LAPSED`, l'entité examinée doit être de catégorie `FUND`. Ce contrôle porte sur l'entité qui déclare ces relations ; il ne remplace pas le contrôle distinct de la catégorie du EndNode (notamment C000382).
- **C000356 — date de création plausible d'un fonds en formation :** lorsque `EntityCreationDate` est absente, le contrôle attend `EntityStatus=NULL` et `EntityCategory=FUND`. Il s'agit d'une validation de contexte Level 1, pas d'une règle de remplissage automatique de date.
- **C000472 — relations des fonds en formation :** précondition : présence d'au moins une relation `RelationshipStatus=NULL` et `RegistrationStatus=PUBLISHED`. L'entité doit alors être `FUND`, avoir `EntityCreationDate` absente et `EntityStatus=NULL`. Ce contrôle valide l'exception de formation de manière contextuelle ; il ne rend pas toute relation `NULL/PUBLISHED` valide.
- **C000487 — fonds en formation non échus :** une entité `FUND` avec `EntityStatus=NULL` ne doit pas avoir `RegistrationStatus=LAPSED`. Cette règle doit être contrôlée au niveau de l'enregistrement Level 1 du fonds.

### Conséquences pour l'analyse

1. La combinaison `RelationshipStatus=NULL` / `RegistrationStatus=PUBLISHED` doit être classée « exception de fonds en formation à vérifier » jusqu'à validation conjointe de C000326, C000356 et C000472 ; elle ne doit être ni validée ni rejetée sur les deux champs seuls.
2. Les cas `NULL/DUPLICATE` et `NULL/ANNULLED` sont des combinaisons prévues par les règles, mais doivent toujours être conservés et comptés séparément.
3. Les contrôles de catégorie StartNode (C000332) et EndNode (C000382) sont distincts et nécessitent chacun les données Level 1 du nœud approprié.
4. Le statut `LAPSED` d'un fonds en formation (`EntityStatus=NULL`, `EntityCategory=FUND`) est une anomalie dédiée C000487 ; ne pas la confondre avec le statut LAPSED d'une relation.
5. Pour chaque contrôle, enregistrer version, précondition évaluée, données Level 1/Level 2 disponibles et résultat parmi conforme, anomalie, non applicable et non vérifiable.

Référence officielle : catalogue GLEIF Data Quality Checks, page dynamique consultée le 5 décembre 2026, contrôles C000326, C000331, C000332, C000356, C000472 et C000487 : https://www.gleif.org/en/lei-data/gleif-data-quality-management/data-quality-checks/details. Les définitions affichées doivent être archivées avec la date de consultation lors de la production du rapport, car le catalogue est susceptible d'évoluer.


## Complément — précision des contrôles et niveaux de maturité (catalogue consulté le 5 décembre 2026)

Les définitions détaillées du catalogue officiel en ligne ont été relues pour éviter toute confusion entre catégories des nœuds, exceptions de fonds et règles de période :

- **C000322 — forme juridique de fonds :** pour une entité dont `EntityLegalFormCode` appartient à la liste GLEIF des formes juridiques de fonds et dont le statut d'enregistrement est mutable, `EntityCategory` doit être `FUND`. Niveau EXCELLENT. Ce contrôle complète C000332 : il part de la forme juridique, alors que C000332 part de l'existence de relations de fonds publiées/lapsed.
- **C000332 — catégorie du StartNode déclarant :** précondition : au moins une relation déclarée de type `IS_SUBFUND_OF`, `IS_FUND-MANAGED_BY` ou `IS_FEEDER_TO`, avec `RegistrationStatus=PUBLISHED` ou `LAPSED`. Condition : l'entité qui déclare ces relations (`StartNode`) est de catégorie `FUND`. Niveau REQUIRED. Ne pas confondre avec C000382, qui contrôle la catégorie du `EndNode` pour `IS_SUBFUND_OF` et `IS_FEEDER_TO`.
- **C000353 — unicité de la période de relation :** lorsqu'une relation déclarée possède une période `RELATIONSHIP_PERIOD`, le nombre de périodes de ce type doit être exactement un par relation. Niveau REQUIRED. Ce contrôle est distinct de la présence et des dates des périodes (C000260/C000266) ; il vérifie la cardinalité.
- **C000326 — relation NULL :** niveau REQUIRED ; la condition dépend de `EntityCategory` du StartNode : `FUND` autorise `DUPLICATE`, `ANNULLED` ou `PUBLISHED`, tandis qu'une catégorie autre que `FUND` n'autorise que `DUPLICATE` ou `ANNULLED`, hors transferts/archivages en attente.
- **C000331 — relation DUPLICATE/ANNULLED :** niveau REQUIRED ; ces statuts d'enregistrement exigent `RelationshipStatus=NULL`.
- **C000356 — date de création plausible d'un fonds en formation :** niveau EXCELLENT ; précondition plus étroite que la simple absence de `EntityCreationDate` : date de renouvellement ou d'enregistrement initial dans les fenêtres prévues par le contrôle. La condition exige `EntityStatus=NULL` et `EntityCategory=FUND`.
- **C000472 — relations des fonds en formation :** niveau REQUIRED ; si une relation déclarée est `RelationshipStatus=NULL` et `RegistrationStatus=PUBLISHED`, le StartNode doit être `FUND`, sans `EntityCreationDate`, et avec `EntityStatus=NULL`.
- **C000487 — fonds en formation non échus :** niveau REQUIRED ; précondition `EntityStatus=NULL` et `EntityCategory=FUND`, condition `RegistrationStatus` différent de `LAPSED`.

### Niveaux de maturité à conserver dans le rapport

La GLEIF distingue REQUIRED, EXPECTED et EXCELLENT. Le niveau ne doit pas être aplati dans un simple booléen :
- REQUIRED : contrôles de format et éléments obligatoires ; socle de succès reproductible.
- EXPECTED : contrôles de plausibilité, règles métier, intégrité des relations et éléments facultatifs ; succès géré.
- EXCELLENT : contrôles de représentation, ponctualité et cycle de vie/historique ; succès optimisé.

Pour chaque contrôle, le rapport conservera son identifiant, sa version, son critère qualité, son niveau de maturité, sa précondition évaluée, les champs Level 1/Level 2 utilisés et son résultat. Selon la définition GLEIF, une précondition non satisfaite donne « non applicable » ; une précondition satisfaite suivie d'une condition vraie donne « succès », sinon « échec ». Notre état « non vérifiable » reste un état interne d'audit lorsqu'une donnée source nécessaire manque : il ne doit pas être confondu avec le « non applicable » officiel.

Références officielles consultées le 5 décembre 2026 :
- Catalogue Data Quality Checks : https://www.gleif.org/en/lei-data/gleif-data-quality-management/data-quality-checks/details (C000322, C000326, C000331, C000332, C000353, C000356, C000472, C000487).
- Présentation des niveaux de maturité et sémantique précondition/condition : https://www.gleif.org/en/lei-data/gleif-data-quality-management/data-quality-checks.


## Résultats de l'analyse en lecture seule des 288 414 relations de fonds — 5 décembre 2026

Le fichier d'inventaire de relations de fonds conservé comme artefact GitHub Actions a été relu en streaming, sans chargement dans InvestPilot. Le recomptage local porte sur les 288 414 objets exportés et concorde avec le rapport indépendant : 197 899 `IS_FUND-MANAGED_BY`, 88 485 `IS_SUBFUND_OF`, 2 030 `IS_FEEDER_TO`. Aucun fingerprint dupliqué n'a été détecté dans ces 288 414 objets.

### Combinaisons de statuts observées

| Type | RelationshipStatus | RegistrationStatus | Nombre |
|---|---|---:|---:|
| IS_FUND-MANAGED_BY | ACTIVE | PUBLISHED | 133 762 |
| IS_FUND-MANAGED_BY | ACTIVE | LAPSED | 19 319 |
| IS_FUND-MANAGED_BY | ACTIVE | PENDING_TRANSFER / PENDING_ARCHIVAL | 21 |
| IS_FUND-MANAGED_BY | INACTIVE | RETIRED | 31 385 |
| IS_FUND-MANAGED_BY | INACTIVE | PENDING_ARCHIVAL | 2 |
| IS_FUND-MANAGED_BY | NULL | ANNULLED / DUPLICATE | 13 221 |
| IS_FUND-MANAGED_BY | NULL | PUBLISHED | 187 |
| IS_FUND-MANAGED_BY | NULL | PENDING_TRANSFER / PENDING_ARCHIVAL | 2 |
| IS_SUBFUND_OF | ACTIVE | PUBLISHED | 67 498 |
| IS_SUBFUND_OF | ACTIVE | LAPSED | 7 414 |
| IS_SUBFUND_OF | ACTIVE | PENDING_TRANSFER / PENDING_ARCHIVAL | 3 |
| IS_SUBFUND_OF | INACTIVE | RETIRED | 10 913 |
| IS_SUBFUND_OF | NULL | ANNULLED | 2 490 |
| IS_SUBFUND_OF | NULL | PUBLISHED | 167 |
| IS_FEEDER_TO | ACTIVE | PUBLISHED | 1 271 |
| IS_FEEDER_TO | ACTIVE | LAPSED | 126 |
| IS_FEEDER_TO | ACTIVE | PENDING_ARCHIVAL | 1 |
| IS_FEEDER_TO | INACTIVE | RETIRED | 418 |
| IS_FEEDER_TO | NULL | ANNULLED | 214 |

Les totaux par type sont respectivement 197 899, 88 485 et 2 030. Les relations `NULL/PUBLISHED` (354 au total) sont des candidates à l'exception des fonds en formation ; elles ne sont pas déclarées conformes sans les fiches Level 1 nécessaires aux contrôles C000326, C000356 et C000472. Les 3 relations `NULL` avec statut d'enregistrement en attente restent à traiter selon les exclusions de précondition applicables.

### Points à investiguer, sans correction automatique

- **4 relations ACTIVE/PUBLISHED sans StartDate** dans leur unique `RELATIONSHIP_PERIOD` : deux `IS_FUND-MANAGED_BY` et deux `IS_SUBFUND_OF`. Les deux couples StartNode/EndNode observés sont `635400IO499XPHO89Q91 → 635400FBEVEPINLUGT82` et `635400IHAEWOLI8EJU61 → 635400FBEVEPINLUGT82` pour la gestion ; les relations de compartiment correspondantes ciblent `6354005DAVWC6RVTCO47`. Elles sont candidates à une anomalie de période pour une relation ACTIVE ; confirmer la règle et le contexte Level 1 avant de conclure.
- **2 relations IS_SUBFUND_OF NULL/ANNULLED sans RELATIONSHIP_PERIOD**. Les contrôles de périodes C000266 excluent les relations ANNULLED ; ne pas les qualifier d'échec C000266. La cardinalité C000353 doit être évaluée selon sa précondition publiée.
- **1 relation IS_FUND-MANAGED_BY NULL/ANNULLED contient un ACCOUNTING_PERIOD**. Candidat à vérifier au regard du contrôle structurel fonds et de ses préconditions ; conserver l'enregistrement brut.
- **5 566 relations sont réflexives** (StartNode = EndNode) : 5 531 `IS_FUND-MANAGED_BY`, 30 `IS_SUBFUND_OF` et 5 `IS_FEEDER_TO`. Parmi les relations de gestion réflexives, 1 773 sont `ACTIVE/PUBLISHED`, 1 397 `ACTIVE/LAPSED`, 1 050 `INACTIVE/RETIRED` et 1 310 `NULL/ANNULLED` ; les autres sont des cas historiques ou de statut distinct. Ne pas supprimer ces enregistrements : C000384 exclut explicitement le cas où le gestionnaire cible est le fonds lui-même. Les relations réflexives `IS_SUBFUND_OF` et `IS_FEEDER_TO` sont à examiner séparément, sans inférer une violation sans vérifier les préconditions et règles applicables.
- **C000331 : 13 221 relations `DUPLICATE` ou `ANNULLED` ont été contrôlées ; aucune incohérence `RelationshipStatus` n'a été détectée** : toutes portent la valeur source `NULL`. Cela inclut l'unique relation `IS_FUND-MANAGED_BY` en `NULL/DUPLICATE`.

Aucune conclusion de catégorie StartNode/EndNode, de forme juridique, de date de création, de statut Level 1 ou de conformité des gestionnaires n'est possible avec le seul inventaire RR-CDF Level 2. Les points ci-dessus sont des constats de structure et des candidats d'investigation, pas une certification réglementaire. Les LEI d'exemple sont conservés pour permettre la reproduction de l'audit à partir de la source officielle.

### Traçabilité de l'exécution

- Source : artefact `gleif-fund-relationships.zip`, workflow GitHub Actions de la PR #144 ; fichier `gleif-fund-relationships.json`.
- Relecture locale en streaming de 288 414 objets ; aucun changement de fichier source.
- Rapport indépendant : `gleif-independent-audit.zip`, contrôle `passed=true`, 13 assertions de cohérence positives (empreinte, entrée XML, namespace, date, RecordCount, comptages et fingerprints).
- SHA-256 archive source : `088c6abe2ab58ba7d9c77903845aa1f786319d172969c4a26a0583dd225a84b7`.
- Limite : cette analyse ne joint pas les enregistrements Level 1 et ne certifie pas la véracité des relations déclarées.


## Croisement partiel avec les fiches Level 1 disponibles — périmètre ESMA FIRDS

Un artefact distinct `esma-gleif-issuer-map.json` a été retrouvé dans les workflows de découverte ESMA/GLEIF de la PR #144 (artefact GitHub Actions `esma-gleif-issuer-map`, workflow 47524254025). Il contient 5 817 LEI résolus via l'API publique GLEIF, issus du périmètre des émetteurs LEI observés dans ESMA FIRDS ; il ne constitue pas le référentiel Level 1 complet de toutes les entités des 288 414 relations.

Métadonnées de l'extrait : 5 751 entités de catégorie `FUND`, 66 `GENERAL` ; statuts d'entité : 5 762 `ACTIVE`, 54 `INACTIVE`, 1 `NULL`. Les champs disponibles incluent LEI, nom légal, RegistrationStatus, EntityStatus et EntityCategory ; EntityCreationDate, EntityLegalFormCode et juridiction ne sont pas présents dans cet artefact.

### Résultats des jointures effectivement possibles

- **C000332 (catégorie du StartNode déclarant)** : 10 761 relations répondent à la précondition (trois types de relations de fonds, statut d'enregistrement PUBLISHED/LAPSED) et ont un StartNode présent dans cet extrait. Les 10 761 StartNode sont de catégorie FUND ; aucune anomalie de catégorie n'a été détectée dans ce sous-ensemble. Les 218 983 autres relations éligibles ont un StartNode absent de l'extrait et restent non vérifiables.
- **C000382 (catégorie du EndNode)** : 3 314 relations IS_SUBFUND_OF / IS_FEEDER_TO PUBLISHED/LAPSED ont un EndNode présent dans l'extrait ; les 3 314 cibles sont de catégorie FUND. 73 162 autres relations ont une cible absente de l'extrait. Le contrôle complet ne peut pas être déclaré conforme, car l'exclusion de juridiction JP et l'ensemble des préconditions Level 1 ne peuvent pas être évalués avec les champs disponibles.
- **C000322, C000356, C000472 et autres contrôles dépendant de EntityCreationDate, EntityLegalFormCode, adresse ou juridiction** : non vérifiables avec cet extrait, ces champs n'y figurent pas.

Ces résultats sont limités à la jointure des LEI du flux ESMA FIRDS et des relations RR-CDF du 5 décembre 2026. Ils ne démontrent ni que tous les StartNode/EndNode ont été résolus, ni la conformité de l'ensemble du référentiel GLEIF. Le statut correct pour les relations hors couverture est « non vérifiable », pas « échec » ni « succès ».

Traçabilité : artefact `esma-gleif-issuer-map` (workflow 47524254025, PR #144), source déclarée « ESMA FIRDS + GLEIF public API », récupération du 5 décembre 2026 à 13:18 UTC. L'artefact est un inventaire de découverte externe ; il n'a pas été importé dans les données de production InvestPilot.
