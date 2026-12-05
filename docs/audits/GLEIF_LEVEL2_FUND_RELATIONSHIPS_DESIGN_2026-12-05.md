# GLEIF Level 2 — conception de l'enrichissement des relations de fonds

Date : 2026-12-05  
Périmètre : branche isolée `audit/bnp-catalogue-complet`, PR #144 uniquement.  
Statut : spécification technique préalable ; aucune donnée de relation injectée dans l'application.

## Décision d'architecture

L'enrichissement Level 2 doit rester un référentiel juridique séparé du catalogue produit et des marques commerciales. La relation GLEIF est une déclaration enregistrée dans le Global LEI System ; elle ne constitue pas une preuve de marque, de distributeur, de délégation commerciale ou de qualité de gestionnaire au sens marketing.

Les trois relations de fonds à exploiter sont exclusivement :

| Code GLEIF | Sens normalisé | Champs attendus |
|---|---|---|
| `IS_FUND-MANAGED_BY` | Fonds → gestionnaire déclaré | StartNode, EndNode, RelationshipType |
| `IS_SUBFUND_OF` | Compartiment → umbrella fund | StartNode, EndNode, RelationshipType |
| `IS_FEEDER_TO` | Feeder → master fund | StartNode, EndNode, RelationshipType |

Les noms de relation doivent être conservés dans leur forme source et accompagnés d'une direction normalisée explicite. Ne jamais inverser StartNode/EndNode sur la seule base du nom de la relation sans appliquer la spécification RR-CDF.

## Données de preuve à conserver

Pour chaque relation retenue, conserver au minimum :
- LEI du nœud de départ et du nœud d'arrivée ;
- code de relation source exact ;
- statut de relation ;
- dates de début et de fin, si présentes ;
- validation source / ValidationSources ;
- ManagingLOU et identifiant de l'enregistrement de relation ;
- date de collecte UTC, date/version du fichier GLEIF, URL source et checksum du ZIP ;
- état de rapprochement avec l'inventaire ESMA : correspondance exacte LEI, absence ou conflit.

Une relation absente ne doit jamais être interprétée comme une relation inexistante : le référentiel dépend des déclarations et de leur couverture. Les statuts historiques, annulés, contestés ou non confirmés ne doivent pas être présentés comme des relations actives.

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
