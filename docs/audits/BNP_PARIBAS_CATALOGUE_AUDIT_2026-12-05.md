# Audit BNP Paribas Asset Management — catalogue ETF

Date de constat : 2026-12-05  
Branche de travail : `audit/bnp-catalogue-complet`  
Base : `develop` (commit `e3cfb49049acacd21a6dda7b46344c6bd6c7b188`, version applicative `0.12.16`).

## Décision d'architecture

Ne pas utiliser la sélection ETF de la banque de détail comme référentiel principal. Le connecteur existant `functions/api/catalog/bnp-paribas.ts` interroge `https://mabanque.bnpparibas/fr/epargner/fonds-investissement/investir-etf/`. Sa réponse annonce explicitement `completeness: "partial"` et précise qu'il ne s'agit pas du catalogue exhaustif BNP Paribas Asset Management. Il reste conservé comme source secondaire / fallback tant qu'une source complète et stable n'est pas intégrée.

## Sources officielles repérées

1. Page « Notre sélection d'ETF » (France) : https://www.bnpparibas-am.com/fr-fr/nos-fonds/notre-selection-detf/
   - Présente explicitement deux exports « Gamme d'ETF PDF » et « Gamme d'ETF XLS ».
   - Le lien XLS actuellement publié pointe vers : https://docfinder.bnpparibas-am.com/api/files/312b3d8e-6586-45c5-baca-59b7f3e46cd2
   - L'accès automatisé à ce binaire n'a pas encore été validé dans cet audit. Ne pas considérer le fichier comme téléchargé ni son contenu comme analysé.

2. Fund Explorer France : https://www.bnpparibas-am.com/fr-fr/fundexplorer/
   - La page expose un filtre « ETF », une fonction « Télécharger les données », une recherche par fonds/ISIN et les champs SRI, performances YTD/1Y/3Y/5Y.
   - La page affichait 3 383 parts dans l'univers global lors du relevé. Ce nombre concerne tous les fonds et parts affichés, pas 3 383 ETF.
   - L'export et le périmètre exact des ETF doivent être vérifiés avant de définir la couverture attendue.
   - La page officielle décrit le filtre ETF et l'export des données, mais l'univers de 3 383 parts inclut des fonds non ETF : il ne peut pas servir de dénominateur de couverture.
   - Le Fund Explorer Suisse affiche un univers différent (3 740 parts) ; les volumes dépendent donc du pays / périmètre et ne doivent pas être mélangés.

3. Présentation de l'offre ETF France : https://www.bnpparibas-am.com/fr-fr/strategies-dinvestissement/etfs/
   - La page indique une offre de 100 stratégies ETF et fonds indiciels au 30 septembre 2025, en précisant que les données AXA IM sont intégrées. Ce chiffre n'est donc pas un nombre d'ISIN BNPP AM et n'est pas directement comparable au fichier XLS.
   - La gamme couvre des stratégies actives et passives. Le catalogue doit conserver cette distinction et ne pas assimiler fonds indiciel et ETF coté.

4. Sélection grand public : https://mabanque.bnpparibas/fr/epargner/fonds-investissement/investir-etf/
   - Source utile pour vérifier certaines fiches distribuées au détail, mais manifestement non exhaustive.

## État du code existant

- `src/lib/bnp-easy-parser.ts` : extraction des noms et ISIN à partir des titres et liens « fundsheet » de la page grand public ; parsing optionnel du code Bloomberg si la fiche officielle le publie.
- `functions/api/catalog/bnp-paribas.ts` : fetch de la page grand public, enrichissement ticker fiche par fiche, réponse explicitement partielle.
- `src/lib/issuer-catalog.ts` : adaptation vers le type de catalogue commun ; les champs VL, date de VL, SRRI, frais et places non sourcés restent absents.
- `src/lib/catalog-quality.ts` : les contrôles de certification actuels sont spécifiques à Amundi. Ne pas les réutiliser tels quels pour certifier BNP.

## Modèle de données cible — une ligne par ISIN / classe de parts

Champs minimums :
- identité : ISIN, nom officiel, classe de parts, devise de référence, statut actif/inactif ;
- classification : ETF confirmé, classe d'actifs, exposition, indice ;
- coûts : frais courants / OCR / TER, valeur et date d'effet ;
- risque : SRI/SRRI, document et date ;
- VL : valeur, devise, date de publication, URL source ;
- performances : YTD, 1Y, 3Y, 5Y, 10Y si publiées, date de référence, base nette/brute et source ;
- cotations : liste de listings séparés, chacun avec ticker, MIC/place, devise de cotation et source ;
- provenance : URL, type de source, date de récupération, date du document, empreinte du fichier lorsque disponible ;
- qualité : statut par champ (certifié / partiel / non vérifié), motif et règle de validation.

Ne pas fusionner plusieurs cotations d'un même ISIN dans un ticker unique. Ne pas confondre devise de la part et devise de cotation. Ne pas déduire le MIC d'un suffixe ticker sans preuve.

## Contrôles d'acceptation avant intégration

1. Récupération effective du XLS officiel et vérification de son format, date et structure.
2. Comparaison XLS / export Fund Explorer après filtre ETF.
3. Déduplication ISIN et contrôle de validité de chaque ISIN.
4. Identification explicite des lignes non ETF, des fonds indiciels non cotés et des classes de parts.
5. Mesure des écarts entre sources ; aucune fusion silencieuse.
6. Contrôle de provenance par champ ; valeurs absentes conservées à null.
7. Tests fixtures : doublons, ISIN invalides, classes multiples, listings multiples, données absentes, dates invalides, valeurs numériques mal formées.
8. Tests de non-régression Amundi, épargne salariale (68 ISIN), portefeuille, graphiques et alertes.
9. Build, TypeScript, tests unitaires, smoke tests et gates CI avant toute proposition de fusion.

## Hors périmètre volontaire

- Aucun changement sur `develop`.
- Aucun déploiement / aucune action Cloudflare.
- Aucune source payante ou API sous abonnement.
- Aucune donnée inventée ou inférée pour compléter les fiches.
- Aucune modification du connecteur Amundi ou de l'épargne salariale dans cette phase.

## Prochaine étape bloquante

Rendre téléchargeable et analyser le binaire XLS officiel, puis déterminer si l'export Fund Explorer peut être récupéré publiquement de manière reproductible. Tant que ces deux points ne sont pas prouvés, ne pas annoncer un catalogue BNP complet.


## Vérification indépendante de la PR d'audit

Contrôle exécuté sur le commit `9137a3a196adef68175d138432a2fe1fb459c8f6` (PR #144, 2026-12-05) :

- Workflow **Independent Regression Gate** : succès. Étapes validées : cohérence version/lockfile, règle d'incrément de version si changements applicatifs, audit indépendant des vulnérabilités des dépendances, vérification TypeScript, suite complète de tests, build de production et contrôle du patch.
- Workflow **InvestPilot CI** : succès. Étapes validées : installation reproductible, audit npm (seuil high), typecheck, tests, build et smoke tests du Worker Cloudflare et des assets statiques.
- Ces deux workflows valident la PR documentaire et l'état du code comparé à sa base ; ils ne prouvent pas l'exhaustivité du catalogue BNP et ne remplacent pas la revue des données source.

## Blocage technique de récupération du XLS — 2026-12-05

Nouvel essai de récupération directe du lien XLS officiel avec suivi des redirections et User-Agent navigateur : échec avant connexion HTTP, résolution DNS impossible pour `docfinder.bnpparibas-am.com` depuis l'environnement d'exécution (`curl: (6) Could not resolve host`, HTTP 000, 0 octet). Ce résultat décrit la limite de cet environnement ; il ne démontre pas que le fichier est indisponible pour un navigateur utilisateur.

Conséquence : le XLS n'est toujours ni téléchargé ni analysé. Aucun schéma de colonnes, nombre d'ISIN, taux de doublons ou couverture ne doit être annoncé à ce stade.

## Protocole d'agents / revue indépendante à appliquer aux prochaines modifications

1. **Agent implémentation** : propose un changement limité, isolé sur une branche dédiée, avec sources et hypothèses explicites.
2. **Agent vérificateur indépendant** : repart du besoin et des sources brutes, vérifie les calculs, les ISIN, les doublons, les classifications et les champs certifiés sans reprendre les conclusions de l'agent implémentation.
3. **Gate automatisée indépendante** : dépendances, TypeScript, tests complets, build et smoke tests ; résultats attachés au commit exact.
4. **Revue de non-régression métier** : Amundi, épargne salariale (68 ISIN), portefeuille, valorisations, graphiques et alertes.
5. **Décision de fusion séparée** : aucune fusion ni mise en production sur la seule base du succès des tests techniques.

Si un véritable agent SonarQube séparé est disponible dans l'environnement, il sera ajouté comme contrôle complémentaire ; il n'est pas actuellement exposé dans cette session. Le workflow GitHub **Independent Regression Gate**, lui, a bien été exécuté et a réussi sur ce commit.


## Source complémentaire repérée mais exclue

Une recherche documentaire fait remonter un PDF BNP Paribas Asset Management intitulé « BNP PARIBAS EASY — ETF FUNDS RANGE - PASSIVE », hébergé sur le domaine officiel DocFinder. Le document porte explicitement la mention « For professional investors - Do not disclose to external third parties ». Il est exclu du pipeline : aucune table, ISIN, ticker, frais, actif sous gestion ni autre donnée issue de ce document n'est utilisée, copiée, stockée, publiée dans le dépôt ou intégrée à l'application. La source destinée à alimenter un catalogue redistribuable reste l'export XLS officiel dont les droits et modalités d'utilisation doivent être vérifiés ; son téléchargement doit encore être rendu accessible et son contenu validé.


## Vérification CI sur la tête actuelle de la PR #144 — 2026-12-05 13:00 UTC

Commit contrôlé : `380fe3a24ab7dffe3f530257972a0bf92cb27595`.

- **Independent Regression Gate** : succès. Le job indépendant a terminé toutes ses étapes : cohérence version/lockfile, règle d'incrément de version, audit vulnérabilités, TypeScript, tests complets, build de production et vérification du patch.
- **InvestPilot CI** : succès. Installation reproductible, audit npm (seuil high), typecheck, tests, build et smoke tests du Worker Cloudflare et des assets statiques.
- Aucun avis de revue humaine n'est enregistré sur la PR à cet instant.
- La PR reste en brouillon et non fusionnée ; les gates verts valident le patch documentaire et l'état technique, pas l'exhaustivité ni les droits de réutilisation du catalogue.


## Vérification CI sur la tête PR #144 — 2026-12-05 13:01 UTC

Commit contrôlé : `2e22c90b32ba11933d0adcca567154f6a53e8866`.

- **InvestPilot CI** (run 47522605061) : succès. Installation reproductible, audit npm au seuil high, typecheck, tests, build et smoke tests du Worker Cloudflare et des assets statiques.
- **Independent Regression Gate** (run 47522605048) : succès. Vérification version/lockfile, règle d'incrément de version, audit indépendant des vulnérabilités, TypeScript, tests complets, build de production et contrôle du patch.
- Tous les steps des deux jobs sont terminés avec la conclusion `success`.
- Ces contrôles s'appliquent exactement au commit indiqué. Ils ne constituent pas une revue humaine, une analyse SonarQube ni une certification du contenu du catalogue BNP.
- La PR reste en brouillon, non fusionnée et isolée de `develop`. Aucun déploiement n'a été lancé.


## Relecture des pages ETF et Fund Explorer — 2026-12-05 13:02 UTC

Consultation complémentaire de la page ETF France :
https://www.bnpparibas-am.com/fr-fr/strategies-dinvestissement/etfs/

Constats directement visibles sur la page officielle :
- La gamme est explicitement décrite comme composée d'ETF actifs et passifs.
- Le texte annonce 100 stratégies d'ETF et de fonds indiciels au 30 septembre 2025 ; la note précise que les données AXA Investment Managers sont intégrées. Ce chiffre reste un indicateur de gamme/stratégies, pas un nombre d'ISIN BNP Paribas AM.
- La page publie également 88,6 milliards EUR d'actifs ETF sous gestion au 30 septembre 2026. Ce chiffre est un indicateur d'encours, pas un décompte de produits.
- Les familles citées comprennent ETF Min TE, ESG Enhanced, thématiques, Alpha Enhanced, Active Fundamental et nouvelle génération. Cette segmentation confirme qu'un filtre « ETF » ne doit pas être réduit à la seule gestion indicielle passive.

Relecture du Fund Explorer France :
https://www.bnpparibas-am.com/fr-fr/fundexplorer/

- Le contenu de la page présente un parcours de confirmation du type d'investisseur (particulier, conseiller/intermédiaire ou investisseur institutionnel/professionnel) et des conditions d'accès.
- La présence d'un écran de sélection/confirmation ne constitue pas une authentification professionnelle vérifiée par InvestPilot. Ne pas automatiser le contournement de ce contrôle ni simuler une qualification.
- Le site mentionne des données financières réservées aux investisseurs institutionnels/intermédiaires pour certaines stratégies. Les données de ces espaces ne doivent pas être extraites ou redistribuées sans vérifier les conditions applicables.

Conséquence d'architecture :
- Séparer dans le futur modèle « stratégie », « fonds/compartiment », « classe de parts (ISIN) » et « listing coté ».
- Le décompte catalogue doit être calculé sur les ISIN uniques du périmètre explicitement défini, jamais sur le nombre de stratégies, les encours ou le nombre global de parts du Fund Explorer.
- Conserver les catégories actif/passif et ETF/fonds indiciel dans des dimensions distinctes ; ne pas assimiler fonds indiciel à ETF coté.
- Aucune nouvelle donnée produit n'est importée à ce stade. Le connecteur BNP reste partiel.

## Contrôle CI final de la PR #144 — 2026-12-05 13:02 UTC

La tête exacte de la PR est le commit `2e22c90b32ba11933d0adcca567154f6a53e8866`.
- InvestPilot CI : run 47522605061, succès ; chaque étape du job `quality` est terminée avec succès.
- Independent Regression Gate : run 47522605048, succès ; chaque étape du job `Independent regression audit` est terminée avec succès.
- Il s'agit de contrôles automatisés indépendants exécutés par deux workflows distincts. Aucun reviewer humain n'est enregistré sur la PR et aucune analyse SonarQube n'est attestée.
- La PR reste en brouillon et non fusionnée. Aucun déploiement n'a été exécuté.


## Nouvelles pistes documentaires — 2026-12-05 13:05 UTC

Recherche complémentaire dans les ressources officielles BNP Paribas AM :

- Le moteur de recherche indexe plusieurs éditions du document « BNP PARIBAS EASY — ETF FUNDS RANGE », dont une édition passive datée du 31 mars 2026 et une édition plus récente d'août 2026, ainsi qu'une édition active. Ces documents portent explicitement la mention « For professional investors - Do not disclose to external third parties ».
- En conséquence, aucune donnée extraite de ces documents (ISIN, ticker, frais, encours, tableaux ou listes) n'est reprise dans ce dépôt public ni destinée à alimenter l'application. La qualité d'investisseur professionnel de l'utilisateur ne transforme pas ces documents en sources librement redistribuables. Ils sont exclus du pipeline de données publiables.
- Des fiches individuelles BNP Paribas AM sont indexées publiquement pour certains ISIN. Elles peuvent servir de corroboration ponctuelle des champs publiés sur une fiche donnée, mais elles ne constituent pas une preuve d'exhaustivité du catalogue et ne permettent pas de mesurer seules la couverture totale.
- Le Fund Explorer reste derrière un parcours de choix du pays/type d'investisseur et d'acceptation des conditions. Aucun automatisme ne doit simuler une validation ou contourner ces contrôles.
- La page marketing française « Notre sélection d'ETF » ne présente que huit produits sélectionnés et renvoie à des exports PDF/XLS. Elle n'est pas le catalogue complet.
- Les statistiques affichées sur les pages de stratégie varient selon l'édition et la date de référence. Les chiffres de stratégies et d'encours ne sont pas utilisés comme dénominateur d'ISIN.

Conséquence : la voie d'intégration reste conditionnée à une source dont les droits autorisent explicitement l'extraction, le stockage et la redistribution des données. À défaut, le connecteur reste partiel ; les fiches publiques ne seront utilisées qu'en enrichissement ponctuel, avec URL et date par champ.

## CI — tête exacte de la PR #144 — 2026-12-05 13:05 UTC

Commit contrôlé : `7b57dc48d62a769f1204805fcf0304d3c69fb2f1`.

- **Independent Regression Gate** (run 47522785315) : succès complet, y compris audit indépendant des dépendances, TypeScript, tests, build de production et contrôles du patch.
- **InvestPilot CI** (run 47522785267) : succès complet, y compris audit npm, TypeScript, tests, build et smoke-test du Worker Cloudflare et des assets statiques.
- Ces résultats portent sur le commit exact ci-dessus. Il s'agit d'une modification documentaire ; aucun code produit n'a été changé.
- La PR #144 reste une PR de brouillon, non fusionnée. Aucun déploiement n'a été lancé.


## Source transversale pour découvrir les émetteurs — ESMA FIRDS — 2026-12-05

Une piste plus structurante que les catalogues marketing isolés a été vérifiée : le registre **Financial Instruments Reference Data System (FIRDS)** de l'ESMA.

Sources officielles :
- Registre des fichiers : https://registers.esma.europa.eu/publication/searchRegister?core=esma_registers_firds_files
- Notice légale du registre : https://registers.esma.europa.eu/publication/legalNoticePage
- Instructions de téléchargement et schéma des fichiers : https://www.esma.europa.eu/sites/default/files/library/esma65-8-5014_firds_-_instructions_for_download_of_full_and_delta_reference_files.pdf
- Article 27 MiFIR : https://www.esma.europa.eu/publications-and-data/interactive-single-rulebook/mifir/article-27-obligation-supply-financial

### Pourquoi cette source change le plan

- L'ESMA publie des fichiers machine-readable de référence des instruments admis à la négociation sur les marchés réglementés ou négociés sur MTF, OTF ou par SI ; le fichier complet recense les instruments actifs reçus avant le cut-off.
- Les fichiers complets sont publiés chaque semaine ; les fichiers delta et annulations sont publiés quotidiennement.
- Les données sont structurées en XML, avec les champs de référence prévus par RTS 23, dont ISIN, CFI et identifiants de lieux de négociation.
- Le registre ESMA indique expressément que la reproduction de ses informations est autorisée sauf mention contraire, sous réserve d'attribution de la source et des conditions précisées dans sa notice légale.
- Le code CFI commençant par `CE` désigne le groupe « Exchange Traded Funds (ETF) ». Cette classification est documentée par les ressources réglementaires ESMA relatives aux CFI.

### Périmètre et limites impératives

Cette source permet de construire un **référentiel de découverte des ETF effectivement admis/négociés sur des lieux couverts par FIRDS dans l'EEE** et de mesurer les émetteurs représentés dans cet univers. Elle ne constitue pas un catalogue mondial de tous les produits d'un émetteur, ne couvre pas les ETF non admis/négociés dans le périmètre FIRDS et ne fournit pas nécessairement les champs commerciaux (TER, VL, SRRI, performances, éligibilité AV/PEA).

Le CFI `CE` doit être contrôlé sur les données brutes et les versions de classification applicables. Ne pas identifier la société de gestion à partir du seul nom du fonds ou du ticker. Utiliser l'ISIN comme clé de déduplication et conserver chaque couple ISIN/MIC distinct pour les cotations.

### Décision

- **Piste confirmée comme référentiel transversal de découverte** : archive ZIP/XML du 5 décembre téléchargée et analysée, champs ISIN/CFI/LEI/MIC extraits et LEI rapprochés avec GLEIF. La validation des fichiers delta quotidiens, de la continuité historique et des règles de correction reste à réaliser avant industrialisation.
- **Test de récupération réalisé le 2026-12-05** depuis GitHub Actions : téléchargement réussi de `FULINS_C_20261205_01of01.zip` (publication ESMA du 5 décembre 2026), archive ZIP de 3 794 174 octets, XML parsé.
- **Résultats du fichier complet** : 155 555 enregistrements de référence toutes catégories ; 113 367 enregistrements CFI commençant par `CE` ; 8 281 ISIN distincts ; 113 367 couples ISIN/MIC distincts ; 90 codes MIC distincts.
- **Rapprochement GLEIF effectué** via l'API publique par lots de 200 : 5 817 LEI distincts présents dans le champ `Issr`, 5 817 résolus dans GLEIF, 0 sans correspondance. Les données GLEIF sont sous CC0 selon les conditions officielles : https://www.gleif.org/en/meta/lei-data-terms-of-use.
- **Catégories GLEIF** : 5 751 entités de catégorie `FUND` et 66 de catégorie `GENERAL`. Trois entités `GENERAL` sont signalées comme candidates opérateurs de marché par leur dénomination (Bloomberg Trading Facility B.V., Tradeweb EU B.V., Tradeweb Europe Limited) ; ces cas sont à isoler et vérifier.
- **Périmètre BNP Paribas repéré dans FIRDS** : rapprochement strict du nom légal GLEIF contenant « BNP PARIBAS » parmi les entités `FUND` : 37 entités, 87 ISIN distincts et 1 890 couples ISIN/MIC. Ce résultat est un filtre textuel de découverte sur l'univers FIRDS, pas un catalogue BNP complet ni une preuve de rattachement à une marque commerciale unique.
- **Autres familles détectées par correspondance textuelle des noms légaux** : Amundi/Lyxor 399 entités FUND et 689 ISIN ; iShares/BlackRock 928 et 1 457 ; Xtrackers/DWS 168 et 247 ; Invesco 348 et 469 ; State Street/SPDR 245 et 312 ; Vanguard 132 et 215 ; HSBC 54 et 85 ; JPMorgan 96 et 221 ; Franklin Templeton 77 et 92 ; WisdomTree 109 et 152 ; L&G 49 et 81 ; UBS 172 et 423. Ces regroupements sont non exclusifs et indicatifs : ils reposent sur le nom légal, ne résolvent pas toutes les filiales et ne doivent pas être présentés comme une cartographie de groupes validée.
- **Connecteur BNP existant** : la page de sélection grand public répond en HTTP 200. Le premier parseur associait à tort le titre de section « Découvrir nos ETF » au premier ISIN ; le correctif utilise uniquement les titres produit `h3`. Le test live après correction retrouve six produits avec leurs six noms de produit, et un test unitaire couvre la régression. Le périmètre reste celui des ETF mis en avant sur le site bancaire, pas celui du catalogue complet BNPP AM. Le correctif applicatif incrémente la version de `0.12.16` à `0.12.17` ; il n'est pas déployé.
- **Interprétation du champ `Issr`** : RTS 23 le définit comme le LEI de l'émetteur, mais prévoit aussi des cas où il s'agit du LEI de l'opérateur du lieu de négociation. Il ne faut donc pas convertir mécaniquement chaque LEI en marque d'émetteur. Référence ESMA : https://www.esma.europa.eu/sites/default/files/library/esma65-11-1193_firds_reference_data_reporting_instructions_v2.1.pdf (section 2.3.4.2.5).
- Pour les instruments émis par un fonds AIF/UCITS, l'ESMA précise que le LEI à déclarer est celui du fonds (et du sous-fonds le cas échéant) : https://www.esma.europa.eu/publications-data/questions-answers/1502.
- Le classement initial montre notamment des entités de catégorie GLEIF `GENERAL` qui sont des opérateurs de marché (ex. Bloomberg Trading Facility B.V. et Tradeweb EU B.V.) : elles doivent être séparées des entités de catégorie `FUND` et examinées avant tout rattachement commercial.
- **Statut** : référentiel de découverte et rapprochement LEI/raison sociale techniquement validés sur le fichier du 5 décembre. L'inventaire des marques commerciales / sociétés de gestion et la couverture de chaque catalogue restent à qualifier. Les champs TER, VL, SRRI, performances et éligibilité AV/PEA ne sont pas fournis par ce référentiel.
- L'artefact complet de rapprochement (5 817 entités) est conservé dans le run GitHub Actions : https://github.com/Magicbou/AnalyseFinanciere/actions/runs/47524446449 (rétention jusqu'au 5 mars 2027). Le workflow utilise l'API publique GLEIF par lots de 200 et doit être conservé comme test reproductible, pas comme preuve d'exhaustivité mondiale.
- Les émetteurs issus de FIRDS devront ensuite être enrichis individuellement par des sources officielles de chaque société de gestion, uniquement lorsque les conditions autorisent la réutilisation et la redistribution des champs concernés.
- Les catalogues officiels Invesco et State Street/SPDR présentent des exports de données, mais les droits de réutilisation commerciale / extraction automatisée ne sont pas établis par les pages consultées ; ils restent donc en attente de clarification écrite. La simple présence d'un bouton XLS/XLSX ne vaut pas licence.
- La piste AMF GECO n'est pas retenue comme source d'alimentation : ses restrictions de réutilisation ne sont pas compatibles avec le besoin identifié.

### Ordre d'exécution actualisé

1. **Réalisé** — interroger l'API Solr FIRDS, récupérer l'archive complète CFI `C` du 5 décembre, vérifier son ouverture ZIP et parser le XML.
2. **Réalisé** — filtrer le groupe CFI `CE`, compter les ISIN uniques et les couples ISIN/MIC séparément.
3. **Réalisé techniquement** — extraire le LEI du champ `Issr` et rapprocher les 5 817 identifiants avec GLEIF ; la qualification des opérateurs de marché et le regroupement des entités par marque restent à faire.
4. Constituer un inventaire d'émetteurs et leur couverture observée dans FIRDS, avec date de référence, nombre d'ISIN uniques, nombre de listings et statut de source.
5. Pour chaque émetteur, chercher ensuite son catalogue officiel et ses conditions de réutilisation. Ne créer un connecteur de catalogue que si les droits, le périmètre et la récupération sont validés.
6. Ajouter les nouveaux connecteurs sur branches isolées, avec tests de parsing, ISIN, dédoublonnage, provenance et non-régression globale.
7. Aucun changement de production avant vérification indépendante, gates CI verts et revue métier.



## Contrôle de cohérence du rapport ESMA/GLEIF et re-sonde production — 2026-12-05 14:19 UTC

### Décompte BNP — distinction FUND / GENERAL

Le fichier de découverte courant contient 88 ISIN pour lesquels le nom légal GLEIF comporte « BNP PARIBAS » si l'on inclut toutes les catégories d'entités. Après application du périmètre strict annoncé dans cet audit — entités GLEIF de catégorie `FUND` uniquement — le décompte est bien de **37 LEI FUND et 87 ISIN distincts**. Le 88e ISIN (`LU3257630437`) est rattaché dans le fichier à `BNP PARIBAS ASSET MANAGEMENT LUXEMBOURG`, catégorie GLEIF `GENERAL` ; il est donc exclu du décompte FUND strict. Le chiffre de 87 est conservé pour ce périmètre, sans assimiler automatiquement une entité GENERAL à un fonds.

### Re-sonde des routes de production

Une première exécution de la sonde a renvoyé HTTP 404 sur les trois routes émetteurs. Pour éviter de conclure à une panne sur cette seule observation, le script de sonde a été complété avec deux contrôles indépendants : `/api/health` et le catalogue Amundi, qui sert de témoin de disponibilité du Worker et du routage API.

Sur le run GitHub Actions **47529793347**, terminé avec succès le 2026-12-05 vers 14:19 UTC, le résultat contrôlé est :
- `/api/health` : HTTP 200, statut `ok` ;
- catalogue Amundi : HTTP 200, 658 produits, 658 ISIN uniques et valides, zéro doublon, couverture `complete` ;
- BNP Paribas : HTTP 200, 6 produits, 6 ISIN uniques et valides, zéro doublon, couverture explicitement `partial` ;
- iShares : HTTP 502, source BlackRock HTTP 500 ;
- Xtrackers : HTTP 502, source HTTP 200 mais HTML Nuxt de 2 588 octets sans catalogue exploitable.

La première observation 404 n'est pas reproduite par cette re-sonde contrôlée et ne permet pas de conclure à une régression du Worker. La disponibilité d'Amundi et BNP est confirmée à la date/heure de ce second relevé. Les connecteurs iShares et Xtrackers restent indisponibles et exclus de toute certification ou intégration de données.


### Complément de stabilité — seconde exécution de la sonde — 2026-12-05 14:19:19 UTC

Une seconde exécution du même contrôle a confirmé le routage API (health 200, Amundi 200 avec 658 ISIN) mais a observé une indisponibilité amont intermittente de BNP : route Worker HTTP 502, `upstreamStatus: 503`. La sonde précédente, exécutée environ 36 secondes plus tôt, avait obtenu HTTP 200 et six produits BNP valides. Cette alternance 200/503 indique une instabilité temporaire de la source grand public BNP, pas une route Worker inexistante. Le connecteur reste partiel et doit gérer explicitement les réponses amont 503 ; aucun fallback de données périmées ou de remplacement n'est autorisé sans règle de fraîcheur et de provenance. iShares reste en HTTP 502 / amont 500 ; Xtrackers reste en HTTP 502 / format amont non exploitable.

La conclusion de la section précédente est donc précisée : Amundi est confirmé stable sur les deux sondes ; BNP a été confirmé fonctionnel à 14:18:46 UTC mais indisponible à 14:19:19 UTC à cause d'un HTTP 503 amont. Ne pas annoncer BNP comme disponible en continu sur la seule base d'un succès ponctuel.
