# GLEIF Level 2 — conception de l'enrichissement des relations de fonds

Date : 2026-12-05  
Périmètre : branche isolée `audit/bnp-catalogue-complet`, PR #144 uniquement.  
Statut : spécification technique préalable ; aucune donnée de relation injectée dans l'application.

## Décision d'architecture

L'enrichissement Level 2 doit rester un référentiel juridique séparé du catalogue produit et des marques commerciales. La relation GLEIF est une déclaration enregistrée dans le Global LEI System ; elle ne constitue pas une preuve de marque, de distributeur, de délégation commerciale ou de qualité de gestionnaire au sens marketing.

Les trois relations de fonds et leur direction sont définies explicitement par la spécification GLEIF RR-CDF 2.1 :

| Code GLEIF | Sens normatif StartNode → EndNode | Interprétation |
|---|---|---|
| `IS_FUND-MANAGED_BY` | Fonds → entité de gestion principale | EndNode est légalement responsable de la constitution et de l'exploitation du fonds |
| `IS_SUBFUND_OF` | Compartiment → fonds parapluie | EndNode est l'entité umbrella qui porte un ou plusieurs compartiments |
| `IS_FEEDER_TO` | Feeder fund → master fund | EndNode est le fonds maître dans lequel le feeder investit presque exclusivement |

**Correction importante par rapport à la première hypothèse de conception :** le sens n'est pas à inférer à partir du nom de la relation. La spécification GLEIF définit explicitement StartNode et EndNode et décrit le rôle de chacun pour les trois codes. Le parseur doit donc conserver exactement cette orientation. Un PNI (Provisional Node Identifier) est autorisé par le format : il ne doit jamais être converti en LEI ni rapproché par nom.

### Données de preuve à conserver

Pour chaque relation de fonds retenue, conserver :
- identifiant de l'enregistrement de relation (attribut de Record) ;
- StartNode et EndNode avec leur type d'identifiant source (LEI ou PNI) ;
- code RelationshipType exact ;
- RelationshipStatus exact : ACTIVE, INACTIVE ou NULL ;
- RelationshipPeriods, avec le type de période (RELATIONSHIP_PERIOD, ACCOUNTING_PERIOD, DOCUMENT_FILING_PERIOD) et les bornes de dates ; ne pas confondre période de relation et période de document ;
- RegistrationStatus exact : PUBLISHED, PENDING_VALIDATION, DUPLICATE, LAPSED, RETIRED, ANNULLED, TRANSFERRED, PENDING_TRANSFER ou PENDING_ARCHIVAL ;
- InitialRegistrationDate, LastUpdateDate, NextRenewalDate si présente ;
- ManagingLOU, ValidationSources, ValidationDocuments et ValidationReference si présente ;
- ContentDate et RecordCount du Header, date de collecte UTC, URL source, date du fichier, taille et SHA-256 de l'archive ;
- état du rapprochement ESMA : correspondance exacte du LEI, PNI, absence ou conflit.

Une relation ACTIVE ne suffit pas à elle seule à qualifier l'enregistrement de publiable : le RegistrationStatus et ValidationSources doivent également être conservés. En particulier, PENDING_VALIDATION ne doit pas être présenté comme validé ; DUPLICATE et ANNULLED ne doivent pas être retenus comme relations canoniques actives ; RETIRED/LAPSED sont historiques ou expirés. Les règles précises de sélection doivent être écrites et testées séparément, sans écraser les enregistrements bruts.

Une relation absente ne doit jamais être interprétée comme une relation inexistante : le référentiel dépend des déclarations et de leur couverture. Les relations de consolidation comptable (IS_DIRECTLY_CONSOLIDATED_BY, IS_ULTIMATELY_CONSOLIDATED_BY) ne doivent pas être mélangées aux relations spécifiques de fonds.

## Sources officielles et formats

- GLEIF publie séparément Level 1 LEI-CDF, Level 2 Relationship Record (RR-CDF) et Reporting Exceptions.
- La documentation API GLEIF décrit les liens relationnels ajoutés à `lei-records` pour `fund-manager`, `managed-funds`, `umbrella-fund`, `sub-funds`, `master-fund` et `feeder-funds`, avec liens vers les LEI et les Relationship Records.
- Le format de référence pour une extraction exhaustive est le fichier quotidien RR-CDF 2.1 ; l'API peut servir à une vérification ciblée des LEI déjà rencontrés.
- Les données GLEIF sont annoncées sous CC0 1.0 ; conserver l'attribution et ne jamais suggérer une validation ou approbation par GLEIF.

Liens :
- https://www.gleif.org/en/lei-data/gleif-concatenated-file/download-the-concatenated-file
- https://www.gleif.org/en/lei-data/access-and-use-lei-data/supporting-documents
- https://www.gleif.org/content/4_lei-data/1_access-and-use-lei-data/6_supporting-documents/GLEIF-API-Changes-Documentation.html
- https://www.gleif.org/en/lei-data/access-and-use-lei-data/level-2-data-who-owns-whom

## Validation du format sur le fichier officiel du 2026-12-05

Le probe exécuté sur le fichier complet GLEIF a confirmé les éléments suivants :

- URL de téléchargement datée : `https://leidata.gleif.org/api/v1/concatenated-files/rr/20261205/zip`
- Archive : 38 505 415 octets ; SHA-256 `088c6abe2ab58ba7d9c77903845aa1f786319d172969c4a26a0583dd225a84b7`
- Entrée XML : `20261205-gleif-concatenated-file-rr.xml`
- Racine : `RelationshipData`, namespace `http://www.gleif.org/data/schema/rr/2016`
- Header : `ContentDate=2026-12-05T09:00:01Z`, `FileContent=GLEIF_FULL_PUBLISHED`, `RecordCount=681748`
- Hiérarchie réelle : `RelationshipData > RelationshipRecords > RelationshipRecord > Relationship + Registration`
- Identifiants de nœuds : `NodeID` et `NodeIDType` ; périodes : `RelationshipPeriods/RelationshipPeriod`, avec `PeriodType`.

Le premier probe avait cherché un élément nommé `Record` et n'avait pas extrait d'échantillon. Le second probe a détecté la hiérarchie réelle et a confirmé les premiers `RelationshipRecord`. Le parseur dédié cible désormais ces éléments, valide le namespace et le nombre total de lignes contre `Header.RecordCount`, et conserve les métadonnées source.

## Pipeline proposé — non encore implémenté

1. Télécharger le dernier RR-CDF 2.1 depuis la page officielle GLEIF, sans figer l'identifiant quotidien du fichier.
2. Vérifier le ZIP, son checksum lorsqu'il est publié, le format RR-CDF et le nombre de relations annoncé.
3. Parser en flux XML (iterparse), sans charger les quelque 680 000 relations en mémoire.
4. Filtrer les trois codes de relations de fonds ci-dessus, sans mélanger les relations de consolidation comptable.
5. Conserver les deux LEI de chaque relation et ses métadonnées de validation / statut / périodes.
6. Rapprocher par égalité exacte les LEI présents dans l'inventaire ESMA ; ne faire aucun fuzzy matching de noms.
7. Produire un artefact JSON/CSV de découverte, horodaté et versionné, sans commit des données brutes et sans consommation runtime.
8. Exécuter un audit indépendant qui re-télécharge le RR-CDF, recalcule les comptes par type/statut et compare les empreintes / enregistrements.
9. Ajouter des tests de fixtures anonymisées couvrant relation inversée, statut inactif, dates absentes, relation dupliquée, LEI inconnu, type inattendu et données mal formées.
10. Faire relire séparément le mapping des directions et la sémantique métier avant toute promotion.

## Conditions bloquantes avant exécution puis promotion

- Le parseur doit être confronté à un échantillon RR-CDF officiel réel et au schéma RR-CDF 2.1 ; les noms de champs ne doivent pas être déduits d'un exemple incomplet.
- Les relations doivent être validées par leurs codes, leur direction et leur statut exacts.
- Les relations juridiques ne doivent pas remplir automatiquement les champs `brand`, `distributor`, `assetManagerDisplayName` ou l'émetteur commercial.
- Aucun changement des API/UI, du connecteur Amundi, des 68 ISIN d'épargne salariale, des valorisations, graphiques, alertes ou portefeuille.
- Aucun merge ni déploiement sans revue indépendante et non-régression complète.

## Limites

GLEIF Level 2 ne couvre pas nécessairement toutes les relations commerciales ou de délégation. Un fonds peut ne pas avoir de relation publiée ; un LEI de gestionnaire légal peut différer de la marque commerciale connue du public. Les champs et leurs statuts doivent être présentés comme données déclaratives GLEIF, pas comme une vérité exhaustive sur le groupe économique.
