# InvestPilot — Audit fonctionnel et feuille de route patrimoniale

> Document de cadrage établi le 30 novembre 2026 à partir de la branche `develop`.
> Audit documentaire du code et des PR accessibles via GitHub. Les tests n'ont pas été exécutés dans un environnement local/CI pendant cet audit. Les éléments non inspectés sont explicitement signalés.

## 1. Vision produit

Faire d'InvestPilot un outil personnel complet de **gestion patrimoniale et d'aide à la décision**, et pas seulement un catalogue de produits financiers.

L'application doit permettre de :
- recenser les actifs, les dettes, les revenus, les flux et les enveloppes ;
- consolider la valeur du patrimoine et suivre son évolution ;
- comparer les placements sur des données fiables et datées ;
- simuler des décisions (versements, arbitrages, financement, retraite, fiscalité) ;
- expliquer chaque résultat avec ses données d'entrée, ses formules, ses hypothèses et ses limites.

### Règles non négociables

1. **Aucune donnée inventée.** Une donnée absente reste absente ; aucune interpolation ou extrapolation silencieuse.
2. **Traçabilité.** Chaque donnée externe porte une source, une date de collecte, une date d'observation/publication si distincte, une devise, une méthode et un statut de vérification.
3. **Typage financier strict.** Distinguer au minimum valeur liquidative, cours de marché, cours ajusté, transaction, prix d'exécution, valeur estimée et valeur déclarative.
4. **Faits / calculs / hypothèses / scénarios séparés.** Une projection n'est jamais présentée comme une performance future certaine.
5. **Gratuité prioritaire absolue.** Sources publiques et solutions gratuites uniquement. Aucun abonnement, API payante ou service payant sans autorisation explicite.
6. **Respect des droits des sources.** L'accès technique à un endpoint ne vaut pas autorisation de collecte automatisée, stockage, affichage ou redistribution.
7. **Sécurité et confidentialité.** Les données patrimoniales personnelles ne doivent pas être publiées ni exposées dans des endpoints publics.
8. **Développement Node.js / TypeScript.** Pas de Java ni PHP.
9. **Pas de fusion ni déploiement sans validation explicite.** Travailler sur des branches dédiées ; ne pas développer directement sur `main`.
10. **Tests systématiques.** Typecheck, tests unitaires, build, audit dépendances et smoke tests ; tests navigateur et scénarios métier à ajouter.

## 2. État constaté sur `develop`

### 2.1 Application et socle technique

Éléments confirmés dans les fichiers inspectés :
- Frontend React 18 + TypeScript + Vite.
- Worker Cloudflare écrit en TypeScript.
- Scripts npm présents : `dev`, `build`, `preview`, `typecheck`, `test` (Vitest).
- Compilation séparée du frontend et du Worker.
- Configuration TypeScript stricte avec `noUnusedLocals` et `noUnusedParameters`.
- Version applicative affichée : 0.5.0.
- Le dépôt a pour branche par défaut `main` ; cette feuille de route est basée sur `develop`.

Fichiers inspectés : `package.json`, `README.md`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/worker.ts`, `src/lib/catalog.ts`, `vite.config.ts`, `vite.worker.config.ts`, `tsconfig.app.json`, `wrangler.toml` et le référentiel FCPE JSON.

**Non vérifié pendant cet audit :** exécution réelle des scripts npm, résultats CI actuels, couverture de tests, audit SonarQube, tests de navigateur, configuration complète des secrets et bindings Cloudflare, état de toutes les migrations et contenu exhaustif du dépôt.

### 2.2 Modules existants ou amorcés

| Module | État observé | Limites / suite nécessaire |
|---|---|---|
| Vue d'ensemble | Écran présent, repères BCE et principes de qualité | Les indicateurs patrimoniaux sont des placeholders ; pas de consolidation de patrimoine |
| Catalogue ETF Amundi | Recherche, filtres, regroupement par ISIN, cotations, VL et performances issues du catalogue | Exhaustivité, identité des parts, fraîcheur et méthode à vérifier instrument par instrument |
| Transactions Euronext | Worker qui récupère un fichier différé ETFs/Funds Paris, parse CSV/ZIP et renvoie la dernière transaction identifiée | Paris uniquement ; fenêtre dernière heure ; devise, MIC, horodatages, cas limites et droits d'usage à auditer |
| Taux de change BCE | Taux de référence USD, GBP, CHF, JPY ; observations âgées de plus de 7 jours masquées | Taux de référence non assimilable à un prix de transaction ; couverture des devises à étendre si nécessaire |
| Assurance-vie | Comparateur descriptif alimenté par deux jeux de données ouverts data.gouv.fr (frais et fonds euros), rapprochement par slug | Qualité, date, complétude, cohérence des champs et périmètre des contrats à contrôler ; ce n'est pas encore un comparateur personnalisé |
| Épargne salariale / FCPE | Référentiel local de 68 ISIN, identités et catégories de parts documentées | Couverture explicitement partielle ; VL, performances et frais non importés dans le JSON observé |
| Portefeuille | Onglet visible dans l'application | Sur `develop`, l'écran est encore un placeholder. Les travaux de la PR #40 et les fonctionnalités de la PR #38 ne doivent pas être considérés comme intégrés à `develop` sans rapprochement/merge contrôlé |
| Sources & qualité | Onglet visible | Écran placeholder ; construire un registre de provenance et un tableau de santé des sources |
| SCPI / immobilier direct | Non identifié dans les écrans et fichiers inspectés | À concevoir |
| PER individuel / collectif | Des références PER existent dans le référentiel FCPE ; aucun module de gestion PER autonome confirmé | À concevoir en séparant enveloppe, contrat, supports, frais et fiscalité |
| Fiscalité patrimoniale | Non identifié dans les écrans inspectés | À concevoir avec règles datées et explicites |
| Retraite / succession | Non identifié dans les écrans inspectés | À concevoir |
| Comptes, synchronisation, sauvegarde | Non établis dans les fichiers inspectés | Décision d'architecture et sécurité indispensables avant données personnelles durables |

### 2.3 Points importants issus des PR ouvertes / historiques

État consulté le 30 novembre 2026 :
- **PR #40** : portefeuille en parts ou montant initial et DCA ; ouverte, cible `develop`, signalée non fusionnable par GitHub au moment de la consultation. Son CI et son diff doivent être examinés avant toute intégration.
- **PR #41** : statuts de qualité des champs ETF ; ouverte, cible `main`, CI à contrôler selon sa description.
- **PR #42** : recherche de sources VL/performance FCPE ; ouverte en brouillon, cible `main`. Il s'agit d'une PR de recherche ; elle ne doit pas injecter de données sans correspondance démontrée entre ISIN, catégorie de part, identifiant technique, date et devise.
- **PR #38** : l'historique de PR mentionne un portefeuille local et des alertes stockés dans `localStorage`, ainsi qu'un blocage important sur l'utilisation automatisée de l'endpoint Yahoo et les droits de stockage/affichage/redistribution. Cette PR est historique et ne prouve pas que ces fonctions sont présentes sur `develop`.

**Règle d'intégration :** avant toute fusion, comparer les bases et les têtes des PR, examiner le diff, vérifier la CI, les conflits et les dépendances entre PR. Ne pas fusionner automatiquement des branches qui ciblent des bases différentes.

## 3. Architecture cible

### 3.1 Référentiel patrimonial central

Créer un modèle de données indépendant des écrans et des fournisseurs :

- **Personne / foyer** : titulaire, co-titulaire, quote-part et droits d'accès.
- **Compte / enveloppe** : compte-titres, PEA, assurance-vie, PER, PEE, PER collectif, compte bancaire, compte espèces.
- **Contrat** : assureur, distributeur, dates, frais, clauses, modalités de sortie.
- **Instrument** : ISIN ou identifiant stable, type d'actif, devise, émetteur, catégorie de part.
- **Position** : instrument, compte, quantité, date de valorisation, prix et valeur, source.
- **Transaction** : achat, vente, versement, retrait, dividende, coupon, frais, fiscalité, transfert.
- **Actif non coté / immobilier** : bien, quote-part, valeur déclarée ou estimée, date et méthode d'estimation.
- **Passif** : prêt, capital restant dû, taux, échéancier, assurance, garanties.
- **Flux** : revenus, loyers, charges, versements programmés et dépenses.
- **Observation de marché** : type de prix explicite, source, date d'observation, date de collecte, devise, qualité.
- **Hypothèse / scénario** : paramètres, horizon, date de création, auteur et version du moteur de calcul.

Chaque objet financier doit être historisé. Une nouvelle valorisation ne doit pas écraser l'historique antérieur.

### 3.2 Séparation des couches

1. **Connecteurs de sources** : collecte, authentification éventuelle, quotas, droits, cache et statut.
2. **Normalisation** : validation des identifiants, devises, dates, unités et catégories de parts.
3. **Stockage** : référentiel, transactions, observations et audit trail.
4. **Moteur de calcul** : valorisations, performance, allocation, frais, fiscalité et projections.
5. **API métier** : expose uniquement les données autorisées au titulaire.
6. **Interface** : tableau de bord, fiches, historiques, simulations et explications.

Ne pas mélanger le parsing d'une source, les calculs financiers et les composants React.

### 3.3 Sécurité et stockage

Avant d'enregistrer un patrimoine personnel :
- définir le modèle d'authentification et les autorisations ;
- choisir un stockage privé (Cloudflare D1 peut être étudié, sous réserve de contraintes et de sauvegardes) ;
- séparer strictement les données publiques de catalogue et les données privées de l'utilisateur ;
- prévoir export, sauvegarde, restauration et suppression ;
- protéger les secrets dans l'environnement serveur ;
- ne jamais placer de données personnelles ou financières privées dans un bundle frontend, un dépôt Git ou un endpoint public ;
- documenter les risques d'un stockage local navigateur : perte, absence de synchronisation, accès depuis un appareil partagé.

## 4. Feuille de route priorisée

### Phase 0 — Fiabiliser le socle (prérequis)

- [ ] Cartographier toutes les routes, composants, fonctions, migrations, tests et workflows CI.
- [ ] Relever l'état réel des PR #40, #41 et #42 : diff, CI, conflits, branches de base.
- [ ] Exécuter localement `npm ci`, `npm run typecheck`, `npm test`, `npm run build` et `npm audit`.
- [ ] Ajouter des tests de parsing pour dates, nombres français, devises, CSV/ZIP et réponses amont invalides.
- [ ] Vérifier les droits d'utilisation de chaque source avant stockage ou affichage.
- [ ] Traiter le point de conformité Yahoo comme bloquant tant qu'une autorisation ou une source de remplacement autorisée n'est pas établie.
- [ ] Mettre en place des tests navigateur sur les parcours essentiels.
- [ ] Définir les règles de migration et de compatibilité entre `develop` et `main`.

**Sortie attendue :** socle reproductible, CI verte, dépendances et sources documentées, aucun blocage de conformité masqué.

### Phase 1 — Portefeuille financier fiable

- [ ] Finaliser le modèle compte / enveloppe / instrument / position / transaction.
- [ ] Intégrer le suivi de positions ETF, FCPE et fonds avec quantité réelle et prix d'exécution réel.
- [ ] Distinguer capital versé, coût d'acquisition, valeur actuelle, plus/moins-value latente et réalisée.
- [ ] Gérer les frais, dividendes, coupons, opérations sur titres, liquidités et mouvements.
- [ ] Gérer le DCA comme un calendrier prévisionnel ; seuls les achats exécutés alimentent les positions.
- [ ] Historiser les valorisations et afficher la date / source de chaque cours.
- [ ] Ajouter export CSV/JSON et sauvegarde/restauration.

**Critères de validation :** aucun achat futur ajouté aux positions ; calculs reproductibles ; rapprochement des quantités et flux ; absence de prix admissible clairement signalée.

### Phase 2 — Épargne salariale, AV et PER

- [ ] Terminer la recherche FCPE : résolution univoque ISIN ↔ identifiant technique ↔ catégorie de part.
- [ ] Valider chaque VL avec date, devise, fréquence, source et statut.
- [ ] Importer les historiques uniquement lorsque la série est démontrée et légalement exploitable.
- [ ] Conserver les catégories de parts distinctes, même lorsque le fonds sous-jacent est identique.
- [ ] Ajouter PEE, PERECO/PERCO, PER individuel et assurance-vie comme enveloppes avec leurs règles propres.
- [ ] Modéliser frais sur versement, gestion, arbitrage, supports et options de sortie.

**Critères de validation :** aucun mélange de parts ; aucune VL sans date/devise ; historique contrôlable par ISIN ; frais manquants explicitement inconnus.

### Phase 3 — Patrimoine immobilier et actifs réels

- [ ] Ajouter immobilier détenu en direct : valeur déclarée/estimée, quote-part, loyers, charges, vacance, travaux et fiscalité.
- [ ] Ajouter prêts : capital restant dû, taux, durée, échéancier, assurance et coût total.
- [ ] Calculer patrimoine brut, dette et patrimoine net.
- [ ] Ajouter SCPI : parts, prix de souscription, valeur de retrait, distribution, frais, dates et sources.
- [ ] Distinguer rendement distribué, rendement calculé sur prix d'achat et variation de valeur.
- [ ] Ajouter liquidités, livrets, comptes bancaires, épargne de précaution et autres actifs.

**Critères de validation :** valeurs datées et qualifiées (déclarées, estimées, officielles) ; passifs déduits une seule fois ; revenus et charges non confondus avec les plus-values.

### Phase 4 — Consolidation et pilotage du foyer

- [ ] Tableau de bord par classe d'actifs, enveloppe, titulaire, devise et niveau de liquidité.
- [ ] Répartition géographique et sectorielle lorsque les données sont disponibles.
- [ ] Concentration par émetteur, fonds, société de gestion et sous-jacent.
- [ ] Historique du patrimoine net et des flux entrants/sortants.
- [ ] Détection des données obsolètes, manquantes, incohérentes et des actifs non valorisés.
- [ ] Vue des échéances : prêts, disponibilité des enveloppes, retraite et besoins de liquidité.

### Phase 5 — Aide à la décision et simulations

- [ ] Simulations de versements périodiques et ponctuels.
- [ ] Comparaison de scénarios de frais, allocation et enveloppes.
- [ ] Simulations de remboursement anticipé / conservation d'un crédit.
- [ ] Projections retraite avec hypothèses modifiables et scénarios prudent / central / dynamique.
- [ ] Fiscalité par enveloppe et situation, avec barèmes datés et règles versionnées.
- [ ] Analyse de sensibilité : inflation, rendement, frais, fiscalité, durée et volatilité.
- [ ] Scénarios de baisse de marché, perte de revenus, hausse de taux et besoin de liquidité.
- [ ] Analyse des risques : concentration, volatilité, drawdown historique disponible, liquidité, change et risque de contrepartie.
- [ ] Comparateur d'arbitrages avec coût, fiscalité, risque et impact sur le patrimoine net.

**Règle de présentation :** chaque simulation doit afficher les hypothèses, la date des règles fiscales, les formules, les données manquantes et une fourchette de résultats. Aucune projection ne doit être qualifiée de garantie.

### Phase 6 — Transmission et vision long terme

- [ ] Scénarios de transmission et de succession, avec hypothèses juridiques et fiscales datées.
- [ ] Démembrement, donations et détention à plusieurs uniquement après modélisation juridique fiable.
- [ ] Scénarios de dépendance, décès, protection du conjoint et disponibilité des liquidités.
- [ ] Export de synthèse patrimoniale et dossier de préparation à un rendez-vous professionnel.

## 5. Ordre de réalisation recommandé

Priorité proposée :
1. Socle qualité / conformité / CI (Phase 0).
2. Portefeuille et transactions réels (Phase 1).
3. FCPE, AV et PER (Phase 2).
4. Référentiel immobilier, SCPI et dettes (Phase 3).
5. Consolidation patrimoniale (Phase 4).
6. Fiscalité, risques et simulations (Phase 5).
7. Transmission (Phase 6).

Ne pas construire un moteur fiscal ou de projection avancé tant que le référentiel des positions, transactions, dates, frais et enveloppes n'est pas fiable.

## 6. Définition du « prêt à fusionner »

Une PR ne peut être proposée à la fusion que si :
- elle cible la branche convenue et n'écrase aucun travail concurrent ;
- son périmètre est limité et documenté ;
- typecheck, tests unitaires, build et contrôles de sécurité passent ;
- les tests couvrent les cas limites et les données manquantes ;
- les sources, droits, dates, devises et méthodes sont documentés ;
- aucune donnée financière n'est fabriquée ou mélangée ;
- le diff et les conflits sont examinés ;
- les smoke tests post-déploiement sont prévus si un déploiement est ultérieurement autorisé.

**Ce document ne constitue ni une validation des PR en cours, ni une autorisation de fusion ou de déploiement.**


## 7. Revue approfondie des PR au 30 novembre 2026

### PR #40 — Portefeuille / DCA (base `develop`)

État GitHub observé : ouverte, non fusionnable à la consultation ; aucun workflow GitHub Actions associé au SHA de tête n'a été retourné par l'API consultée.

Le diff couvre 38 fichiers et dépasse largement le seul portefeuille : Worker, historique ETF, référentiel ESMA FIRDS, catalogue Amundi, assurance-vie, sécurité, CI, configuration Cloudflare, scripts et migrations.

**Blocages à traiter avant intégration :**
- Deux fichiers portent le même préfixe de migration `0002` : `0002_assurance_vie_history.sql` et `0002_market_history_and_assurance_rates.sql`.
- Des tables sont déclarées plusieurs fois avec des définitions différentes : `assurance_euro_rates` apparaît dans les migrations `0002_market_history_and_assurance_rates.sql` et `0003_assurance_history.sql` ; `etf_market_history` apparaît dans `0002_market_history_and_assurance_rates.sql` et `0004_etf_market_history.sql`. Les schémas ne sont pas identiques. Il faut consolider une seule définition canonique par table et renuméroter les migrations dans un ordre unique avant application sur D1.
- La PR ajoute une configuration Worker séparée avec identifiant de compte Cloudflare, base D1 et cron. Vérifier la cohérence avec les environnements réels et le workflow de déploiement ; ne pas supposer que cette configuration est portable.
- Les historiques ETF passent par Yahoo Finance. L'audit documentaire de la PR indique lui-même que les droits d'accès, de stockage, d'affichage et de redistribution restent à confirmer. Ce point reste bloquant pour certifier ou exploiter ces historiques en production.
- Le portefeuille et les alertes sont enregistrés dans `localStorage` : pas de synchronisation, sauvegarde serveur ou récupération automatique sur un autre appareil. Cette limite doit être explicitement affichée à l'utilisateur.
- Le moteur de valeur globale accepte uniquement des cours bruts EUR frais et de même date pour toutes les positions. C'est prudent, mais les positions en devises autres que l'EUR ne sont pas consolidées ; il faut une conversion FX datée et traçable avant de promettre une valeur totale multidevise.
- Les achats saisis et les plans DCA doivent rester séparés : le plan futur ne doit jamais augmenter les quantités ni la valeur du portefeuille avant un achat réellement exécuté.

**Décision :** ne pas fusionner #40 en l'état. Scinder si possible les changements transverses (catalogue, historique, assurance-vie, ESMA, configuration) du module portefeuille/DCA. Faire passer les tests, migrations D1 sur une base vierge et une base de test déjà migrée, et vérifier les droits des données avant réexamen.

### PR #41 — Statuts qualité ETF (base `main`)

État GitHub observé : ouverte, non fusionnée, CI terminée avec succès. Les étapes vérifiées dans le workflow incluent `npm ci`, `npm audit --audit-level=high`, typecheck, tests, contrôle du bulk ESMA réel, sonde POST Amundi, sonde ESMA FIRDS, build et smoke test Cloudflare.

**Points positifs :**
- Les statuts sont séparés par famille de données et par horizon de performance.
- Une valeur publiée n'est pas assimilée à une série de marché certifiée.
- Les performances absentes ne sont ni estimées ni interpolées.
- Les tests couvrent notamment dates calendaires impossibles, ajouts manuels et rapprochement des cotations.

**Limites restantes :**
- La validation d'identité utilise le format ISIN à 12 caractères, pas le contrôle de clé ISIN (checksum).
- Le statut de fiche « Vérifiée » est fondé sur la provenance Amundi, le format et la présence du nom ; il ne signifie pas que tous les attributs ou le ticker/MIC sont vérifiés.
- La VL est déclarée publiée sur la base d'une valeur positive et d'une date valide, sans contrôle explicite de fraîcheur dans le module de qualité.
- La PR cible `main`, alors que la branche de travail de référence est `develop`. Ne pas la retargeter sans comparer les deux bases et résoudre les dépendances.

**Décision :** bonne amélioration de transparence ; à intégrer seulement après alignement de base et ajout de contrôles checksum/fraîcheur ou libellés explicitant exactement le niveau de validation.

### PR #42 — Historique FCPE Amundi (base `main`, brouillon)

État GitHub observé : ouverte en brouillon, CI terminée avec succès. Le workflow a exécuté le typecheck, les tests, l'audit npm, les sondes Amundi/ESMA, le build, le smoke test et le script d'import FCPE. L'import produit un artefact CI séparé ; il ne modifie pas le référentiel de production.

**Résultat réel de l'artefact du premier run du 30 novembre 2026 (tête `5553132`) :**
- 68 parts/ISIN examinés.
- 62 correspondances vérifiées (91,2 %), 6 non vérifiées, 0 indisponible.
- 120 721 observations de VL conservées pour les 62 correspondances vérifiées.
- Les 62 historiques vérifiés sont en EUR ; la période la plus ancienne commence le 1er décembre 2016.
- Les six non vérifiées : cinq ISIN absents de la réponse Amundi ; un libellé Amundi différent du fonds attendu (`QS0009130087`). Aucune correspondance ne doit être devinée.
- Trois historiques vérifiés ont toutefois une dernière VL ancienne au regard de la date de collecte : deux au 24 février 2026 et un au 4 juillet 2024.

**Contrôle de fraîcheur présent dans la dernière tête de PR consultée (SHA `7282a989`) :** `verifyProduct` calcule `latestNavAgeDays` et classe séparément la dernière VL en `fresh` ou `stale`, avec un seuil de 30 jours ; le rapport synthétique expose les comptes `fresh` et `stale`. C'est la bonne séparation entre identité/historique vérifiés et fraîcheur de la dernière VL. Le rapport artefact disponible provenait toutefois de la tête précédente (`5553132`) et ne contenait pas encore ces champs : les trois historiques anciens identifiés étaient datés du 24 février 2026 (deux parts) et du 4 juillet 2024 (une part). Il faut attendre et contrôler le nouvel artefact produit par la CI du SHA `7282a989` pour confirmer que ces trois cas sont bien classés `stale` et que la mise à jour du libellé de `QS0009130087` permet une correspondance correcte. Le seuil de 30 jours est une règle de fraîcheur InvestPilot, pas une fréquence de publication garantie par Amundi ; il doit rester explicite et paramétrable si certaines parts ont une périodicité différente.

Le calcul de performance n'interpole pas les données et exige un point de départ à moins de 10 jours de l'anniversaire visé : c'est une bonne règle de prudence. Il faut néanmoins afficher explicitement les dates de début et de fin de chaque calcul et distinguer performance cumulée et annualisée.

**Décision :** résultat très prometteur pour le chantier FCPE, mais ne pas importer automatiquement les 62 lignes dans le catalogue actif. Produire un rapport durable, intégrer le statut de fraîcheur, conserver les six non-résolues en anomalie, puis soumettre les données à une revue instrument par instrument. La PR cible `main` : alignement de base nécessaire avant intégration dans `develop`.

### 7.4 Ordre de traitement immédiat

1. Clarifier les bases de branche et les dépendances entre #40, #41 et #42.
2. Traiter les migrations D1 conflictuelles et la configuration Worker de #40.
3. Valider les droits d'utilisation des historiques Yahoo ou choisir une source autorisée.
4. Ajouter fraîcheur indépendante aux historiques FCPE ; isoler les six ISIN non résolus.
5. Intégrer le statut qualité ETF de #41 sur la bonne base, avec checksum ISIN et fraîcheur.
6. Rejouer l'ensemble de la CI et les smoke tests sur une branche d'intégration dédiée ; aucun déploiement sans accord explicite.


**Mise à jour de suivi :** la tête de PR #42 a évolué vers `7282a989a2749539f116a6134c03c9536cf402e0` pendant l'audit ; le workflow correspondant était encore en cours d'exécution à la dernière vérification. La PR reste un brouillon et cible toujours `main`.


## 8. Divergence des branches — blocage d'intégration

Comparaison GitHub réalisée le 30 novembre 2026 entre `develop` et `main` :
- état : `diverged` ;
- `main` contient 246 commits non présents dans `develop` ;
- `develop` contient 36 commits non présents dans `main` ;
- base commune : `7093b7a39fe694bbd9e2aa64bd060ab2da24b9ec`.

Cette divergence est substantielle. Elle explique pourquoi #40 cible `develop`, tandis que #41 et #42 ciblent `main`. Les PR #41 et #42 ont passé leur CI sur leur branche basée sur `main`, mais ce résultat ne certifie pas leur compatibilité avec `develop`. À l'inverse, la PR #40 ne doit pas servir de pont implicite entre les deux historiques.

**Décision d'architecture Git recommandée :** suspendre les fusions fonctionnelles tant que la branche de référence n'est pas décidée. Si `develop` reste la branche d'intégration, créer une branche d'intégration dédiée depuis `develop`, y réconcilier explicitement les 36 commits propres à `develop` avec les 246 commits de `main` (ou décider que l'une des deux lignées est abandonnée), puis réappliquer les changements utiles par PR petites et séquentielles. Ne jamais faire un merge aveugle de `main` vers `develop` ni l'inverse.

Avant la reprise :
1. inventorier les commits propres à chaque branche et les changements métier qu'ils portent ;
2. identifier les fonctionnalités présentes seulement sur `main` (dont les modules qualité ETF/FCPE) et celles présentes seulement sur `develop` ;
3. choisir formellement la branche de référence ;
4. créer une branche d'intégration temporaire et faire valider la CI complète ;
5. ne fermer, retargeter ou fusionner aucune PR existante avant cette décision.


### 8.1 Résultat du dernier run FCPE — tête `7282a989`

Le workflow GitHub Actions `InvestPilot CI` du SHA `7282a989a2749539f116a6134c03c9536cf402e0` est terminé avec succès le 30 novembre 2026. Toutes les étapes sont vertes : audit npm, typecheck, tests, contrôles publics ESMA/Amundi, import FCPE, build, smoke test Cloudflare et publication des artefacts.

Le nouvel artefact confirme :
- **63 parts vérifiées sur 68 (92,6 %)** ;
- **60 historiques frais** selon la règle de la PR (dernière VL âgée de 30 jours maximum) ;
- **3 historiques anciens** ;
- **5 parts non vérifiées**, toutes absentes de la réponse Amundi ;
- **121 892 observations** de VL pour les 63 historiques vérifiés, toutes en EUR.

Les trois historiques anciens sont :
- `FR0014001D71` : dernière VL du 24 février 2026, âge 279 jours ;
- `FR0014001CP6` : dernière VL du 24 février 2026, âge 279 jours ;
- `FR0014001AA2` : dernière VL du 4 juillet 2024, âge 879 jours.

Le cas `QS0009130087` est maintenant résolu dans la tête actuelle : le nom attendu a été rapproché du libellé Amundi « AMUNDI IMPACT OBLIG VERTES ESR - F », tout en conservant l'ancien nom dans `previousNames`. Les cinq ISIN toujours absents restent non vérifiés.

**Conclusion mise à jour :** la séparation entre identité/historique vérifiés et fraîcheur est bien implémentée dans la tête actuelle de #42. Le résultat est suffisamment prometteur pour passer à une revue de données, mais pas à un import automatique en production. La règle des 30 jours doit être affichée comme une règle de fraîcheur InvestPilot, pas comme une garantie de fréquence Amundi. L'artefact CI reste un rapport de validation, pas une intégration dans le catalogue actif.


### 8.2 Évolutions FCPE ajoutées pendant la poursuite de l'audit

Sur la branche `feat/amundi-fcpe-values`, tête `caae4548` :
- ajout de l'endpoint Worker `GET /api/fcpe/history?isin=...`, qui demande l'historique à Amundi par ISIN et refuse les identités ambiguës, les catégories de parts différentes, les dates/VL/devises invalides et les doublons contradictoires ;
- ajout de `latestNavAgeDays` et du statut `fresh` / `stale` au retour API ; une VL future est rejetée ;
- raccordement de l'onglet Épargne salariale : bouton de chargement à la demande par ISIN, affichage de la dernière VL, de sa date et de son ancienneté ; les parts non résolues restent en erreur explicite ;
- ajout de tests unitaires pour VL récente, VL ancienne, date future, catégorie de part incorrecte, ISIN non résolu et ISIN mal formé ;
- réduction des permissions GitHub Actions : le job de qualité reste en lecture seule ; le job séparé de rafraîchissement du résumé FCPE reçoit seul le droit `contents: write`, et checkout le SHA exact testé avant de pousser le résumé.

Le workflow CI du SHA `caae4548` est maintenant terminé avec succès : `npm audit`, typecheck, tests, sondes Amundi/ESMA, import FCPE, build, smoke test Cloudflare et publication des artefacts sont tous verts. Le dernier artefact confirme à nouveau 63 parts vérifiées, 60 fraîches, 3 anciennes et 5 non résolues.

Ces changements sont sur la PR #42, toujours brouillon et toujours basée sur `main`. Ils ne sont pas fusionnés ni déployés. L'interface charge les VL individuellement à la demande ; elle ne charge pas automatiquement 68 historiques complets au démarrage.


Le job de rafraîchissement automatique du résumé n'est exécuté que sur un événement `push` de la branche FCPE ; il est volontairement ignoré sur l'événement `pull_request` utilisé pour cette validation. Le résumé complet reste donc disponible dans l'artefact CI, pas encore dans un fichier versionné de la branche au moment de ce contrôle.


### 8.3 Résultat final de la validation FCPE du 30 novembre

La tête de code `52f2a95a` a passé l'intégralité de la CI : audit npm, typecheck, tests, contrôles réels ESMA/Amundi, import FCPE, build, smoke test Cloudflare et publication des artefacts. Les tests incluent le fallback CA ELS pour les parts PER CA, mais ce fallback reste validé par mocks ; les cinq ISIN concernés ne sont pas encore confirmés par une correspondance réelle dans le rapport d'import global.

Le job séparé de publication a ensuite généré le commit `975bb6fe` (`data(fcpe): refresh summary`) et ajouté `data/amundi-epargne-salariale-history-summary.json` à la branche. Ce résumé est daté du 30 novembre 2026 à 19:41 UTC et confirme :
- 63 vérifiées / 68 ;
- 60 fraîches ;
- 3 anciennes ;
- 5 non vérifiées ;
- 0 indisponible.

L'artefact complet (observations) reste disponible dans le rapport CI ; le fichier versionné est un résumé compact. La PR #42 reste en brouillon et cible `main`.

**Revue du graphique FCPE :** le pourcentage entre la première et la dernière VL est une variation de VL observée, pas nécessairement une performance totale officielle (notamment si une part distribue des revenus). L'interface et les libellés doivent conserver cette distinction explicite. Les performances officielles restent non importées à ce stade.


### 8.4 Derniers contrôles de cohérence FCPE

La tête `38e63fa8` ajoute deux contrôles :
- devise de chaque série comparée à la devise du référentiel, dans le script d'import et dans l'endpoint Worker ;
- calculs 1, 3 et 5 ans dérivés des VL observées, sans interpolation, uniquement si le point de départ est à 10 jours maximum de l'anniversaire visé.

Tests dédiés ajoutés : rejet d'une devise source différente de la devise attendue et vérification des calculs cumulés/annualisés. Sur le workflow CI de cette tête, audit npm, typecheck, tests, contrôles réels ESMA/Amundi, import FCPE et build sont passés ; le smoke test Cloudflare était encore en cours à la dernière consultation.

Ces calculs sont des variations mathématiques de VL. Ils ne doivent pas être présentés comme une performance totale officielle si les distributions éventuelles ne sont pas incluses. La règle des 10 jours et le seuil de fraîcheur de 30 jours restent des conventions explicites de l'application.


Le résumé FCPE a été rafraîchi une nouvelle fois après la CI complète ; la couverture reste inchangée à 63 vérifiées, 60 fraîches, 3 anciennes et 5 non vérifiées. Le commit de rafraîchissement le plus récent est `bdb50002`.
