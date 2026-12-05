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

Une recherche documentaire fait remonter un PDF BNP Paribas Asset Management intitulé « BNP PARIBAS EASY — ETF FUNDS RANGE - PASSIVE », hébergé sur le domaine officiel DocFinder. Le document porte explicitement la mention « For professional investors - Do not disclose to external third parties ». L'utilisateur confirme être un investisseur professionnel : le document peut donc être consulté comme référence de travail dans ce cadre. Cette confirmation ne lève toutefois pas la restriction de non-divulgation : aucune table, ISIN, ticker, frais, actif sous gestion ni extraction issue de ce document ne doit être publiée dans le dépôt public, intégrée à l'application distribuée ou communiquée à des tiers. Il peut servir à des contrôles internes non diffusés, sous réserve des conditions applicables. La source destinée à alimenter un catalogue redistribuable reste l'export XLS officiel dont les droits et modalités d'utilisation doivent être vérifiés ; son téléchargement doit encore être rendu accessible et son contenu validé.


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
