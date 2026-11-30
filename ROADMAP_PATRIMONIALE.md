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
