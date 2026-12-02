# Sources de données — InvestPilot

## Catalogue des produits Amundi

Source officielle consultée :
- https://www.amundietf.fr/fr/particuliers/produits-etf/recherche
- Le moteur de recherche Amundi affichait 654 produits lors du contrôle du 2 décembre 2026.

Mécanisme technique utilisé par le Worker : requête POST vers l'endpoint interne du site Amundi `/mapi/ProductAPI/getProductsData`, avec le contexte France / profil RETAIL et le type de produit PRODUCT. Cet endpoint sert les données du moteur Amundi ; il n'est pas documenté comme une API publique contractuelle et peut évoluer sans préavis. Il ne doit donc jamais être présenté comme une API garantie.

Le connecteur extrait les champs réellement fournis : ticker publié, WKN, nom, ISIN, devise de part, frais, encours, classification SFDR, exposition, valeur liquidative et date de VL, performances et SRRI. Les cotations multiples d'un même ISIN sont conservées séparément.

La CI vérifie la cohérence interne du catalogue France / RETAIL : ISIN valides et uniques, fiches complètes, source Amundi et compteurs internes concordants. Le compteur public du finder (654 au contrôle du 2 décembre 2026) est une référence distincte : l'écart observé avec le flux MAPI est affiché comme avertissement et n'est pas considéré comme résolu. Il ne bloque pas à lui seul la CI. Le nombre de lignes de cotation est contrôlé séparément et peut être supérieur au nombre de produits.

L'ISIN identifie le produit/compartiment dans InvestPilot. Le ticker accompagné du suffixe de place identifie la ligne de cotation publiée. Les lignes sont regroupées par ISIN et peuvent être dépliées dans l'interface.

### Contrôle d'exhaustivité

Le nombre annoncé par Amundi et le nombre de lignes réellement extraites sont comparés. La réponse API indique `completeness: complete` uniquement si les deux nombres concordent. Sinon, elle indique `partial`. Le connecteur suit les liens de pagination présents dans le HTML de la page ; si Amundi ne publie pas ces liens dans la réponse HTML, la collecte doit être complétée par le mécanisme officiel d'export avant de revendiquer l'exhaustivité.

Les champs absents restent vides. Aucun ticker, ISIN, frais, cours ou historique n'est fabriqué.

## Valeur liquidative et cours de Bourse

La VL Amundi est une valeur publiée par la société de gestion, avec sa propre date de calcul. Elle n'est pas assimilée au dernier cours négocié en Bourse. Les deux séries doivent être conservées séparément.

## Flux de marché

Pour les cotations Euronext, Euronext Web Services documente un accès HTTP/JSON REST aux cours, derniers prix, transactions et données de référence, en temps réel, différé ou historique. L'accès temps réel peut entraîner des frais. L'usage différé interne est annoncé gratuit sous conditions ; l'affichage ou la redistribution à des tiers peut nécessiter des accords et licences spécifiques.

Source documentation :
- https://www.euronext.com/en/data/how-access-market-data
- https://www.euronext.com/en/data/real-time-data/pricing-specs-agreements/market-data-pricing-policies
- https://www.euronext.com/en/data/pricing-specs-agreements/data-agreements-types

Pour les autres places (Xetra, Londres, SIX, Milan, etc.), un fournisseur couvrant chaque marché sera nécessaire. Un fournisseur unique ne sera retenu qu'après vérification de la couverture, des horodatages, des droits d'affichage, de l'historique, du coût et des conditions de redistribution.

## Statut de mise en service

- Catalogue Amundi : connecteur développé, validation d'exécution et d'exhaustivité encore requise.
- Cours temps réel : non connecté ; aucun droit de marché ni identifiant fournisseur n'est configuré.
- Cloudflare D1 : schéma initial présent dans `migrations/0001_initial.sql`, base et binding à créer.
- Production : non validée tant que CI, collecte réelle, migration D1, sécurité et tests de déploiement ne sont pas passés.

## Étude préliminaire des fournisseurs de cours

### Twelve Data — candidat à tester, pas encore retenu

Au 27 novembre 2026, l'offre individuelle Pro est affichée à 229 USD/mois avec 1 597 crédits API/minute et 1 500 crédits WebSocket. La page commerciale mentionne 70+ marchés et des données européennes en temps réel. En revanche, la matrice des places indique notamment Euronext Paris, Amsterdam, Xetra, Londres et SIX en fin de journée (EOD), tandis que Cboe Europe est identifié comme flux temps réel et add-on. La couverture temps réel de chaque ligne Amundi doit donc être vérifiée par ISIN/ticker et place, sans déduire qu'un marché entier est live à partir du nombre de places annoncées.

Les plans individuels sont limités à l'usage personnel/interne et n'autorisent ni redistribution ni affichage commercial à des tiers. Les plans business commencent avec Venture à 499 USD/mois affichés ; les données hors États-Unis nécessitent une approbation supplémentaire pour l'usage commercial, et la redistribution demande un accord distinct.

### EOD Historical Data — non retenu comme source de cours live de référence

Le fournisseur annonce une couverture européenne via Cboe pour les données différées et de fin de journée. Sa documentation précise que certains prix d'ETF/CFD proviennent de market makers et peuvent être indicatifs plutôt que des prix de marché exacts. Cela ne répond pas à l'exigence d'un dernier cours négocié vérifiable sur la place de cotation.

### Décision

Aucun fournisseur n'est retenu à ce stade. Le choix exige un test de couverture sur un échantillon représentatif d'ETF Amundi (ISIN, ticker, MIC), la vérification des horodatages et du type de prix, puis une confirmation écrite des droits d'affichage correspondant à l'usage réel d'InvestPilot. Aucun abonnement ne sera activé sans accord explicite.


## Indicateurs de risque par contrat d'assurance-vie

Les niveaux SRI sont rattachés au couple contrat + ISIN. Ils ne constituent jamais un score global du contrat et ne sont pas déduits d'un fonds similaire.

### Fortuneo Vie

- Source : [document officiel des supports Fortuneo Vie](https://mabanque.fortuneo.fr/document-assurance-vie/PERFSUPPORT).
- Date de mise à jour lue sur le document : 22 juillet 2026.
- Extraction InvestPilot vérifiée le 1er décembre 2026 : 24 ETF identifiés dans le tableau des supports, avec leur SRI publié.
- Contrôle technique : 24 ISIN sur 24 passent la validation de clé ISIN.
- Le référentiel est limité aux ETF identifiés dans le document ; il ne prétend pas couvrir toutes les unités de compte du contrat.

### Lucya CNP

- Source : annexe officielle de gestion libre du 3 avril 2026.
- Référentiel actuel : 15 ETF explicitement listés dans les tableaux ETF.
- Couverture partielle du contrat ; la date du document doit être rafraîchie dès qu'une nouvelle annexe est publiée.

### Bourse Direct Vie — non intégré à ce stade

- La page officielle annonce 46 ETF dans l'univers du contrat : https://www.boursedirect.fr/fr/assurance-vie/bourse-direct-vie.
- La page de liste des supports est accessible ici : https://www.boursedirect.fr/fr/assurance-vie/liste-des-supports-bourse-direct-vie.
- Le document précontractuel PDF (https://www.boursedirect.fr/pdf/Bourse_Direct_Vie_DIP.pdf) contient des ISIN et des SRI, mais précise que certains supports listés peuvent être réservés à des partenaires et ne pas être accessibles à tous les assurés. Son millésime de performances est 2024.
- Aucun SRI n'est importé pour ce contrat tant que la liste courante des supports effectivement accessibles et les DIC correspondants n'ont pas été rapprochés par ISIN.

### Yomoni Vie — non intégré à ce stade

- Le tableau officiel détaillé des supports retrouvé est daté du 27 septembre 2023 : https://static.yomoni.fr/documents/yomonivie_tableau_UC_mandat.pdf. Il est trop ancien pour prouver l'univers de supports actuellement accessible.
- Le DIC du contrat disponible est daté de novembre 2025 : https://static.yomoni.fr/documents/yomonivie-informations-cles.pdf. Il décrit le produit d'assurance-vie, mais ne remplace pas une liste à jour des ETF et leurs DIC individuels.
- Aucun ancien support n'est repris comme disponible aujourd'hui sans confirmation documentaire récente.

### Règle d'import

Un support n'est ajouté que si son ISIN, son appartenance au contrat, son niveau SRI/SRRI, la date du document et une source officielle sont vérifiés. Les valeurs inconnues ou les supports non confirmés restent absents du référentiel ; elles ne sont jamais reconstituées à partir d'un autre contrat.


## Élargissement du catalogue ETF — audit des sources émetteurs

Le connecteur de catalogue en production de cette branche reste limité à Amundi. Les pages officielles suivantes ont été examinées comme pistes d'intégration gratuites ; leur existence ne signifie pas que les données sont déjà intégrées dans le catalogue.

### State Street SPDR — source candidate, connecteur non implémenté

- Recherche officielle : https://www.ssga.com/fr/fr/intermediary/fund-finder.
- Bibliothèque officielle de documents : https://www.ssga.com/fr/fr/investor/prospectuses-etf-information.
- Les pages produit individuelles peuvent publier l'ISIN, la devise de part, les frais, le domicile, le ticker et les places de cotation avec leurs tickers respectifs, ainsi que les documents KID et prospectus. Exemple contrôlé : https://www.ssga.com/fr/fr/intermediary/etfs/state-street-spdr-stoxx-europe-600-sri-ucits-etf-acc-zpdx-gy.
- La page produit exemple distingue Deutsche Börse, Euronext Amsterdam, Borsa Italiana et SIX, ce qui confirme qu'un ticker seul ne suffit pas à identifier une ligne de cotation. Chaque association ticker/place devra être conservée séparément.
- Le moteur de recherche officiel est rendu dynamiquement ; la page consultable ne fournit pas à elle seule une liste statique exploitable et exhaustive. Le connecteur ne doit donc pas supposer que les premiers résultats constituent tout l'univers.
- Décision : source candidate prioritaire pour une intégration par produit/ISIN, mais aucun produit SPDR n'est ajouté au catalogue général dans cette passe. Il faut d'abord fiabiliser la découverte de l'univers complet, puis vérifier individuellement l'ISIN, la devise, les frais, le ticker, le MIC/place et les dates de publication. Le SRI/SRRI ne sera ajouté qu'après lecture du KID/DIC propre à la part et daté.

### Règle commune aux futurs émetteurs

Aucun connecteur multi-émetteurs ne doit normaliser silencieusement les tickers ou agréger plusieurs places sous un seul cours. Les champs non publiés ou non confirmés restent nuls/absents, avec l'état de couverture correspondant. Les sources payantes, abonnements et API commerciales sont exclus sans accord explicite.
