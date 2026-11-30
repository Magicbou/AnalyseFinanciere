# Sources de données — InvestPilot

## Catalogue des produits Amundi

Source primaire utilisée par le connecteur :
- https://www.amundietf.fr/fr/particuliers/produits-etf/recherche
- API observée : `POST https://www.amundietf.fr/mapi/ProductAPI/getProductsData`
- Contexte de requête : France (`FRA`), profil `RETAIL`, langue française.
- Audit réel exécuté le 28 novembre 2026 dans GitHub Actions.

### Audit API observé le 28 novembre 2026

La requête POST a répondu HTTP 200 avec un tableau JSON exploitable :
- 656 enregistrements API, dont 655 produits actifs.
- 654 produits visibles pour le contexte France / RETAIL.
- 654 ISIN valides et distincts ; 0 ISIN invalide et 0 doublon.
- Pour les 654 produits : devise, VL, date de VL et TER étaient présents. Le champ SRRI était présent dans la réponse brute, mais seuls 607/654 produits fournissaient une valeur exploitable sur l'échelle 1–7 utilisée par l'interface ; les autres restent indisponibles pour cet indicateur.
- Les champs génériques `TICKER` et `EXCHANGE_PLACE` étaient absents (0/654). Les informations de cotation sont exposées dans `MAIN_LISTINGS` (objet code pays → ticker suffixé) et `LISTING_PLACES` (liste de places), présents pour 654/654 produits.
- 1 550 tickers distincts sont extraits de `MAIN_LISTINGS` pour les 654 ISIN. Après rapprochement des suffixes BW → BX Swiss et PW → WSE, 1 541 lignes disposent d'une place reconnue ; 9 lignes restent non classées, avec les suffixes SP, IX et GF. Ces suffixes ne sont pas assimilés à une place tant qu'ils ne sont pas rapprochés.
- Le contrôle conservateur vérifie que chaque place inférée depuis un suffixe connu figure dans `LISTING_PLACES`. Résultat du dernier test Worker : 0 écart sur 654 produits. Les 9 lignes aux suffixes inconnus restent non vérifiées et ne sont pas forcées dans une place.
- Couverture des performances cumulées retournées par l'API : YTD 599/654, 1 an 593/654, 3 ans 491/654, 5 ans 416/654, 10 ans 240/654. Une valeur absente reste indisponible ; elle n'est jamais estimée.

### Cotations et limites de rapprochement

Le connecteur conserve les tickers distincts contenus dans `MAIN_LISTINGS` pour chaque ISIN, en regroupant les codes pays qui répètent le même ticker. Le suffixe du ticker est rapproché d'une table de places connue (FP, GY, LN, IM, SW, NA, BB, SM, GR, SS, BW, PW). Les codes BW et PW ont été rapprochés respectivement de BX Swiss et WSE à partir des codes pays CHE/POL dans `MAIN_LISTINGS` et des places déclarées par Amundi. Le suffixe SS est rapproché de Nasdaq Stockholm ; le libellé déclaré OMX est normalisé vers cette même place. Les places déclarées dans `LISTING_PLACES` peuvent être plus nombreuses que les tickers principaux de `MAIN_LISTINGS` : le contrôle exige donc que chaque place inférée soit déclarée, sans exiger l'égalité des deux listes. Les suffixes inconnus restent non vérifiés dans l'audit.

Cette extraction donne les principales cotations publiées par Amundi ; elle ne prouve pas à elle seule que la liste couvre toutes les lignes réellement négociables, ni que chaque symbole tiers correspond à l'ISIN. Le rapprochement indépendant ISIN + ticker + MIC et la validation des historiques restent obligatoires avant certification.

L'ISIN identifie le produit/compartiment ; chaque ticker/place identifie une ligne de cotation distincte. L'interface regroupe les cotations par ISIN et permet de les déplier.

### Contrôle d'exhaustivité

Le statut de complétude exige que tous les produits visibles retournés par l'API soient mappés, nommés, dotés d'un ISIN valide et sans doublon. Le seuil minimal de 500 produits sert de garde-fou contre une réponse anormalement tronquée ; il ne remplace pas une preuve indépendante de l'univers complet Amundi. La complétude du catalogue ISIN ne certifie ni les cotations, ni les cours, ni les historiques.

Les champs absents restent vides. Aucun ticker, ISIN, frais, cours ou historique n'est fabriqué.

## Référentiel indépendant des places — ESMA FIRDS (interface depuis InvestPilot 0.8.0)

Source officielle :
- Registre public ESMA FIRDS : https://registers.esma.europa.eu/publication/searchRegister?core=esma_registers_firds
- Point de consultation public utilisé par le Worker : `https://registers.esma.europa.eu/solr/esma_registers_firds/select`
- Spécification fonctionnelle ESMA FIRDS : https://www.esma.europa.eu/sites/default/files/library/esma65-8-9568_-_firds_reference_data_functional_specifications_v2.10.pdf

L'API consulte les enregistrements les plus récents par ISIN (`latest_received_flag=1`) et restitue le MIC, le libellé de l'instrument, le CFI, les dates de cotation et le statut ESMA. L'interface de l'API InvestPilot est `/api/market/reference/esma?isin={ISIN}`.

Dans l'interface du catalogue ETF, le bouton « Places déclarées (ESMA) » ouvre ce contrôle à la demande pour un ISIN. La requête n'est pas lancée pour les 654 produits au chargement ; les résultats sont conservés en mémoire pendant la session. Le panneau affiche les MIC, les statuts, les dates de début/fin et les enregistrements terminés, avec un avertissement visible : ce résultat ne donne ni ticker de négociation ni devise de transaction et ne valide donc pas un symbole Yahoo.

### Vérification réelle du 29 novembre 2026

Sur l'ISIN iShares Core MSCI World UCITS ETF `IE00B4L5Y983`, le registre a renvoyé HTTP 200 et 75 lignes courantes :
- 39 `UNCH` / Unchanged ;
- 1 `MODF` / Modified ;
- 35 `TERM` / Terminated.

Le contrôle valide ensemble les codes et libellés de statut : `NEWS` / New, `UNCH` / Unchanged, `MODF` / Modified, `TERM` / Terminated et `CANC` / Cancelled. Seuls les trois premiers peuvent être considérés actifs, et une date de fin antérieure contradictoire ramène la ligne à « unknown ». Un code ou un libellé non reconnu n'est jamais réputé actif. L'API ne présente pas un résultat tronqué comme exhaustif.

### Contrôle en direct sur cinq émetteurs — 29 novembre 2026

La CI a interrogé séparément le registre FIRDS pour cinq ISIN documentés sur les sites des émetteurs. Tous les appels ont répondu et ont renvoyé des enregistrements courants marqués `latest_received_flag=1`.

| Émetteur | ISIN de test | Enregistrements ESMA | Codes NEWS/UNCH/MODF | Codes TERM/CANC |
|---|---|---:|---:|---:|
| iShares / BlackRock | IE00B4L5Y983 | 75 | 40 | 35 |
| State Street / SPDR | IE000XZSV718 | 40 | 37 | 3 |
| Invesco | IE0032077012 | 67 | 37 | 30 |
| Vanguard | IE00BFMXXD54 | 57 | 35 | 22 |
| Xtrackers / DWS | IE00BJ0KDQ92 | 61 | 37 | 24 |

Identité des échantillons confirmée dans les sources officielles : [BlackRock/iShares](https://www.blackrock.com/fr/particuliers/products/251882/), [SPDR](https://www.ssga.com/fr/fr/intermediary/etfs/state-street-spdr-sp-500-ucits-etf-acc-spyl-gy), [Invesco](https://www.invesco.com/fr/fr/financial-products/etfs/invesco-eqqq-nasdaq-100-ucits-etf-dist.html), [Vanguard](https://fund-docs.vanguard.com/ie00bfmxxd54_priipskid_fr.pdf) et [Xtrackers](https://etf.dws.com/fr-fr/IE00BJ0KDQ92-msci-world-ucits-etf-1c/).

Ces nombres comptent des enregistrements ESMA pour chaque ISIN ; ils ne sont ni des nombres de places actives certifiées, ni des nombres d'ETF uniques. Les colonnes de statut sont des comptages par code brut. L'adaptateur applique ensuite les contrôles code/libellé/date et conserve les cas contradictoires en « unknown ». La devise notionnelle renvoyée par FIRDS n'est pas considérée comme devise de transaction.

Une recherche large `gnr_cfi_code:CEOGES AND latest_received_flag:1` a renvoyé 39 793 enregistrements au même instant. Cette valeur est uniquement un nombre de lignes ESMA. Le regroupement global par ISIN a expiré en HTTP 504 ; aucun nombre d'ISIN uniques ou d'ETF européens n'est donc revendiqué. La collecte exhaustive de ce vaste jeu ne sera pas lancée par une requête synchrone coûteuse.

### Limites à respecter

- ESMA est un référentiel de données de référence MiFIR alimenté par les entités déclarantes et les plateformes du périmètre réglementaire. Il ne constitue pas un inventaire mondial de toutes les places et de tous les ETF.
- Un MIC identifie un marché ou une plateforme déclarée ; il ne fournit pas le ticker utilisé par un fournisseur de cours.
- Le champ de devise notionnelle du registre ne doit pas être repris comme devise de transaction de la ligne.
- Une présence ESMA ne prouve ni l'éligibilité chez un courtier, ni l'existence d'un historique coté, ni l'identité d'un symbole Yahoo.

ESMA est donc un contrôle indépendant ISIN/MIC, complémentaire des sources de chaque émetteur. Il ne remplace jamais leur preuve du ticker exact et de la devise de transaction.

## Émetteurs autres qu'Amundi — état de l'étude des sources officielles

Les sources publiques repérées ci-dessous sont des pistes à intégrer par adaptateur dédié. Aucune ligne n'est certifiée simplement parce que l'émetteur apparaît dans cette liste.

| Émetteur | Source officielle vérifiée | Données visibles | État pour InvestPilot |
|---|---|---|---|
| Xtrackers / DWS | [Product Overview Xtrackers](https://etf.dws.com/download/asset/01a2c15e-b85b-4a79-803f-18580892cc80) | Catalogue d'environ 300 produits, ISIN, devise de part et ticker Bloomberg. | Bon contrôle ISIN/ticker principal ; une fiche de cotation par place reste nécessaire. |
| Vanguard | [Factsheets Vanguard UCITS](https://fund-docs.vanguard.com/) | Les factsheets consultées publient, selon la part, la place, le ticker de Bourse, la devise de transaction, le code Reuters et le code Bloomberg. | Candidat prioritaire pour un adaptateur de cotations multi-places, après validation des fichiers et droits de réutilisation. |
| State Street / SPDR | [Fiche produit SPYL](https://www.ssga.com/fr/fr/intermediary/etfs/state-street-spdr-sp-500-ucits-etf-acc-spyl-gy) | ISIN de la part et tableau de cotations avec Bourse, devise de transaction, ticker, SEDOL, Bloomberg et Reuters. | Candidat prioritaire ; il reste à identifier un catalogue complet et à vérifier le parcours de consultation autorisé pour le public cible. |
| Invesco | [Screener ETF France](https://www.invesco.com/fr/fr/financial-products/etfs.html) | Plus de 300 produits affichés, ISIN, ticker, devise de VL et fonction de téléchargement des données. | Bon candidat pour un catalogue ISIN/ticker ; la liste exhaustive des lignes de cotation et leurs devises n'est pas démontrée par le screener consulté. |
| BNP Paribas Easy | [Gamme ETF passive](https://docfinder.bnpparibas-am.com/api/files/b299abc1-0995-4088-b6af-242099b89425) | Document avec ISIN, ticker Bloomberg, places de cotation et devises de transaction. | Exclu de l'ingestion automatique et de l'affichage externe à ce stade : le document porte la mention « Professional investors — Do not disclose to external third parties ». Accord écrit requis avant réutilisation. |
| iShares / BlackRock | Pages produits officielles avec données de cotation par place. | Des pages consultées détaillent ISIN, ticker, place et devise. | Pas de collecte automatisée tant que les conditions de copie, d'extraction et de redistribution n'autorisent pas explicitement cet usage. |
| WisdomTree | Pages produits officielles avec des informations de cotation par fonds. | Des informations de listing sont présentées sur des fiches individuelles. | À étudier ; catalogue complet, automatisation et droits de réutilisation à confirmer. |

### Ordre d'intégration retenu

1. Maintenir Amundi comme connecteur émetteur déjà en place.
2. Exploiter ESMA comme contrôle de référence ISIN/MIC commun aux émetteurs européens.
3. Développer en priorité les adaptateurs Vanguard et SPDR, dont les factsheets/pages produits exposent les données de cotation par place.
4. Ajouter ensuite les catalogues Xtrackers et Invesco pour enrichir l'univers des ISIN et tickers, sans présenter leur ticker principal comme la liste exhaustive des cotations.
5. N'activer aucune collecte BNP Paribas Easy ou BlackRock/iShares tant que les droits d'utilisation et d'affichage ne sont pas explicitement établis.

Chaque adaptateur devra conserver l'URL de la source, la date de récupération, le type de document, le statut de parsing et les champs bruts qui justifient le mapping. Les lignes sans preuve ISIN + ticker + place/MIC + devise de transaction restent « non vérifiées ». Aucun service payant ou abonnement n'est ajouté.

## Valeur liquidative et cours de Bourse

La VL Amundi est une valeur publiée par la société de gestion, avec sa propre date de calcul. Elle n'est pas assimilée au dernier cours négocié en Bourse. Les deux séries doivent être conservées séparément.

## Flux de marché

Pour les cotations Euronext, Euronext Web Services documente un accès HTTP/JSON REST aux cours, derniers prix, transactions et données de référence, en temps réel, différé ou historique. L'accès temps réel peut entraîner des frais. L'usage différé interne est annoncé gratuit sous conditions ; l'affichage ou la redistribution à des tiers peut nécessiter des accords et licences spécifiques.

Source documentation :
- https://www.euronext.com/en/data/how-access-market-data
- https://www.euronext.com/en/data/real-time-data/pricing-specs-agreements/market-data-pricing-policies
- https://www.euronext.com/en/data/pricing-specs-agreements/data-agreements-types

### Fichier de transactions Euronext réellement utilisé par le code
- Le Worker interroge le fichier public `ETFS_FUNDS/LAST_HOUR/PAR` (transactions ETF/Funds, dernière heure, marché Paris), puis retient la transaction valide la plus récente par ISIN demandé.
- Ce fichier n'est pas un flux temps réel, ni un historique complet, ni un cours de clôture. L'absence de transaction dans la fenêtre reste « aucune transaction » ; elle n'est jamais remplacée par une VL.
- L'interface ne doit afficher ce prix que pour une ligne de cotation Euronext Paris. Un ISIN ayant aussi une cotation Xetra, Londres ou autre ne doit pas recevoir par erreur le prix Paris sur ses autres lignes.
- Euronext indique que les fichiers différés sont publiés au plus tard 15 minutes après la publication initiale et restent disponibles au moins 24 heures. Les horodatages sont UTC. Euronext précise également que ces données sont fournies à titre informatif, sans garantie d'exhaustivité, d'exactitude ou d'actualité.
- Les conditions Euronext demandent l'attribution de la source et un avertissement visible lorsque les données sont redistribuées. Elles limitent aussi la redistribution et l'exploitation commerciale sans autorisation/licence appropriée. La gratuité de l'accès différé ne doit donc pas être assimilée à une licence générale de redistribution.

Sources officielles :
- https://marketdata.euronext.com/data-reporting-service/trades-file
- https://www.euronext.com/en/data/real-time-data/pricing-specs-agreements/market-data-pricing-policies
- https://www.euronext.com/en/data/pricing-specs-agreements/data-agreements-types

Pour les autres places (Xetra, Londres, SIX, Milan, etc.), un fournisseur couvrant chaque marché sera nécessaire. Un fournisseur unique ne sera retenu qu'après vérification de la couverture, des horodatages, des droits d'affichage, de l'historique, du coût et des conditions de redistribution.

## Statut de mise en service au 29 novembre 2026

- Catalogue Amundi : le CI exécute le POST réel du site émetteur et contrôle le JSON, le nombre de produits, l'unicité des ISIN, la présence de lignes de cotation et un exemple de performance. Cela ne signifie pas que chaque champ est renseigné : les absences restent nulles et doivent rester visibles.
- Transactions Euronext : fichier différé de dernière heure pour Paris uniquement ; ce n'est ni un flux temps réel ni une couverture des autres places.
- Historiques Yahoo : séries quotidiennes utilisées pour les graphiques et le portefeuille, avec rapprochement ISIN/ticker et symbole, mais validation indépendante MIC/devise et droits d'accès/réutilisation encore incomplets. Ne pas les qualifier de cours certifiés.
- Taux de change : références quotidiennes BCE, avec date d'observation et règle de fraîcheur de 7 jours.
- Assurance-vie : jeux de données Savoir Placer publiés sur data.gouv.fr sous Licence Ouverte 2.0 ; chaque taux conserve sa source principale et sa date de relevé.
- Cloudflare D1 : migrations versionnées dans `migrations/`; le CI applique désormais toutes les migrations à une base D1 locale et vérifie les tables et le curseur. Le binding de production est déclaré dans `wrangler.worker.toml`, mais cette revue n'a pas effectué de migration distante ni de déploiement.
- Production : non validée par cet audit ; aucune fusion ni aucun déploiement n'ont été effectués.

## Étude préliminaire des fournisseurs de cours

### Twelve Data — candidat à tester, pas encore retenu

Au 27 novembre 2026, l'offre individuelle Pro est affichée à 229 USD/mois avec 1 597 crédits API/minute et 1 500 crédits WebSocket. La page commerciale mentionne 70+ marchés et des données européennes en temps réel. En revanche, la matrice des places indique notamment Euronext Paris, Amsterdam, Xetra, Londres et SIX en fin de journée (EOD), tandis que Cboe Europe est identifié comme flux temps réel et add-on. La couverture temps réel de chaque ligne Amundi doit donc être vérifiée par ISIN/ticker et place, sans déduire qu'un marché entier est live à partir du nombre de places annoncées.

Les plans individuels sont limités à l'usage personnel/interne et n'autorisent ni redistribution ni affichage commercial à des tiers. Les plans business commencent avec Venture à 499 USD/mois affichés ; les données hors États-Unis nécessitent une approbation supplémentaire pour l'usage commercial, et la redistribution demande un accord distinct.

### EOD Historical Data — non retenu comme source de cours live de référence

Le fournisseur annonce une couverture européenne via Cboe pour les données différées et de fin de journée. Sa documentation précise que certains prix d'ETF/CFD proviennent de market makers et peuvent être indicatifs plutôt que des prix de marché exacts. Cela ne répond pas à l'exigence d'un dernier cours négocié vérifiable sur la place de cotation.

### Décision

Aucun fournisseur n'est retenu à ce stade. Le choix exige un test de couverture sur un échantillon représentatif d'ETF Amundi (ISIN, ticker, MIC), la vérification des horodatages et du type de prix, puis une confirmation écrite des droits d'affichage correspondant à l'usage réel d'InvestPilot. Aucun abonnement ne sera activé sans accord explicite.


## Historiques ETF et graphiques

Les graphiques ETF utilisent le point d'accès public de graphiques historiques de Yahoo Finance, sans clé API ni abonnement, à partir du ticker de cotation Amundi et de sa place (ex. CW8 FP → CW8.PA). La série quotidienne peut remonter jusqu'à dix ans selon l'ancienneté et la couverture de chaque ligne. Lorsque Yahoo fournit une série de clôtures ajustées, InvestPilot l'utilise pour calculer les rendements annuels ; sinon le graphique signale que les clôtures sont non ajustées. Les performances par année sont calculées sur les dernières clôtures observées de deux années successives ; l'année en cours est indiquée « à date ».

Limite importante : l'endpoint de graphique Yahoo Finance est public mais non documenté comme une API contractuelle. Sa disponibilité, sa couverture et ses règles d'accès peuvent évoluer. Les valeurs sont attribuées à Yahoo Finance, jamais présentées comme des données Euronext officielles. La cotation récente Euronext reste une source distincte et différée.

Les graphiques assurance-vie utilisent les taux annuels publiés du fonds euros dans le jeu de données ouvert « taux des fonds euros des contrats d'assurance vie et PER ». Ils ne décrivent ni les unités de compte, ni les performances du contrat complet. Les années sans taux publié restent visibles comme « n.c. » et ne sont ni interpolées ni estimées.

La collecte Euronext différée toutes les 15 minutes n'est pas un historique intraday : la publication réglementaire a jusqu'à 15 minutes de délai et les fichiers de transactions récents ne constituent pas une base historique durable. Aucun relevé intraday n'est reconstitué artificiellement.


## Règle qualité obligatoire — ETF (à appliquer à chaque ISIN et à chaque cotation)

Aucune valeur ETF ne doit être affichée comme vérifiée sur la seule base d'une correspondance de ticker supposée. Cette règle s'applique à l'ensemble du catalogue, et pas uniquement à un échantillon ou aux ETF Amundi.

### Identité et rapprochement
- L'ISIN est l'identifiant de la part/fonds ; il ne suffit pas à identifier une ligne de cotation.
- Chaque cotation doit être décrite par le triplet ISIN + ticker exact publié par l'émetteur + place/MIC, avec devise et type de cotation.
- Une conversion de suffixe (par exemple « FP » vers « .PA ») est une hypothèse technique, pas une preuve d'identité.
- Avant d'associer un historique à un ISIN, vérifier que la source de marché retourne une identité de cotation compatible (symbole, place, devise) et que cette ligne est explicitement rattachée à l'ISIN dans une source officielle. Si le rapprochement n'est pas démontré, refuser la série et afficher « non vérifié »/« indisponible ».

### Hiérarchie des sources
1. Émetteur/gestionnaire (Amundi pour ses fonds) : identité, caractéristiques de la part, devise, politique de distribution, valeur liquidative, dates de VL, distributions et performances officielles publiées.
2. Place de cotation officielle : transactions/cours de marché et métadonnées de cotation, dans la limite des droits et délais documentés.
3. Fournisseur tiers (ex. Yahoo Finance) : source secondaire de série historique uniquement après validation instrument par instrument ; ne jamais la présenter comme source officielle de la place ou de l'émetteur.

### Séries et calculs à ne pas confondre
- VL, cours de clôture coté, cours ajusté et performance officielle sont quatre notions distinctes.
- Une VL Amundi ne doit jamais être présentée comme un cours négocié.
- Un cours ajusté tiers ne doit pas être présenté comme une VL ni comme une performance officielle.
- Pour une part distribuante, vérifier le traitement des dividendes et fractionnements. Si la série ajustée, les distributions et leur réinvestissement ne sont pas documentés et contrôlés, ne pas qualifier le rendement de « total return ».
- Les périodes, devises, dates de début/fin et conventions de calcul doivent être visibles et cohérentes. Aucun remplissage, interpolation, extrapolation ou remplacement silencieux d'une donnée absente.

### Statut de validation par donnée
Chaque série affichée doit exposer au minimum : ISIN, ticker et place/MIC rapprochés, source et URL, nature de la donnée (VL/cours/clôture ajustée/performance officielle), devise, date de l'observation la plus récente, date de récupération, statut temps réel/différé/EOD, méthode de calcul et statut de validation.
- « Vérifié » uniquement si l'identité, la provenance, la devise, les dates et la méthode ont passé les contrôles.
- « Partiellement vérifié » si un contrôle secondaire manque ; afficher explicitement lequel et ne pas présenter la donnée comme certifiée.
- « Non vérifié » ou « indisponible » si l'identité ou la provenance ne peut pas être démontrée ; ne pas tracer de courbe ni calculer de performance à partir de cette série.

### Audit exhaustif avant certification du catalogue
L'audit doit couvrir 100 % des ISIN du catalogue et 100 % des lignes de cotation utilisées dans les graphiques, et non un simple échantillon. Pour chaque ligne, conserver le résultat de résolution, la source consultée, les champs comparés, l'horodatage, les écarts et la décision. Les échecs et absences doivent être comptés et consultables. La complétude du catalogue ne signifie pas que les historiques ou les cotations sont validés.

### État réel au 29 novembre 2026
- Le catalogue et les caractéristiques Amundi sont récupérés depuis le site officiel de l'émetteur. Pour l'historique, le Worker recherche l'ISIN dans ce catalogue et exige que le ticker demandé figure dans les lignes de cotation publiées pour cet ISIN.
- Le Worker convertit ensuite le suffixe du ticker Amundi en symbole Yahoo au moyen d'une table de correspondance explicite. Les suffixes non pris en charge sont refusés ; aucun symbole de remplacement n'est inventé.
- La réponse Yahoo est rejetée si le champ `meta.symbol` ne correspond pas exactement au symbole attendu. Ce contrôle confirme le symbole technique attendu, mais ne constitue pas une confirmation indépendante du MIC : le code ne rapproche pas encore `meta.exchangeName` d'un MIC officiel ni de manière exhaustive du lieu de cotation Amundi.
- La devise utilisée par le portefeuille est celle renvoyée par Yahoo. Elle n'est pas encore rapprochée d'une devise de transaction publiée indépendamment pour chaque ligne de cotation. La devise de part Amundi est conservée séparément et ne lui est jamais substituée.
- Le portefeuille utilise exclusivement `rawClose` (clôture brute), refuse les clôtures futures, anciennes, nulles ou sans devise exploitable et n'utilise jamais une clôture ajustée pour ses seuils. Les graphiques historiques peuvent utiliser une série ajustée complète ; si elle est incomplète, ils basculent sur une série brute homogène et l'indiquent.
- **Statut : historique Yahoo partiellement vérifié, jamais certifié à ce stade.** L'identité ISIN/ticker est contrôlée par l'émetteur et le symbole Yahoo est contrôlé à la réponse, mais la validation indépendante MIC/devise de transaction et les droits de réutilisation restent à établir.
- L'endpoint de graphique Yahoo utilisé par le Worker (`query1.finance.yahoo.com/v8/finance/chart`) n'est pas documenté dans les API publiques Yahoo consultées. Les conditions officielles Yahoo interdisent l'accès automatisé par des moyens autres que les Yahoo APIs et encadrent strictement l'usage des données API. Nous n'avons pas établi que cet endpoint non documenté constitue un accès autorisé ni obtenu de licence de stockage/affichage/redistribution. **Blocage de mise en production : ne pas considérer Yahoo comme une source approuvée tant que Yahoo n'a pas confirmé par écrit le droit d'accès et d'utilisation ou qu'une source officielle autorisée ne l'a pas remplacé.**
- Référence contractuelle Yahoo : https://legal.yahoo.com/us/en/yahoo/terms/product-atos/apitnc/index.html
- La fiche officielle Amundi et l'historique de VL doivent être privilégiés pour contrôler la part. Les cours boursiers restent une série distincte et ne sont jamais présentés comme une VL.

Cette règle est bloquante : aucune couverture de 654 produits, aucun taux de réussite global et aucune courbe ne peut être qualifié de fiable si les lignes concernées n'ont pas passé leurs propres contrôles.


## Affichage obligatoire du statut de certification

Le libellé de statut de chaque donnée (et non un badge global qui masquerait les différences entre champs) utilise exactement trois niveaux :
- **Vert — Certifié** : contrôles d'identité, source primaire, rapprochement indépendant quand disponible, devise, dates, fraîcheur et méthode tous satisfaits. Le libellé affiché est « Certifié ».
- **Orange — Partiellement vérifié** : une partie des contrôles est satisfaite, mais au moins un contrôle important reste manquant ou non concluant. Le libellé affiché est « Partiellement vérifié », avec le contrôle manquant explicité.
- **Rouge — Non vérifié** : aucune vérification suffisante, identité/provenance non démontrée, source invalide ou donnée indisponible. Le libellé affiché est « Non vérifié » ou « Indisponible » selon le cas. Une série rouge ne doit pas alimenter un graphique ni un calcul de performance.

Le statut est attribué **par donnée et par période/série**, jamais par fournisseur entier, par fonds entier ou par simple présence dans le catalogue. Une donnée officielle Amundi peut être certifiée pour la VL publiée à une date donnée, sans certifier automatiquement le cours coté ni l'historique tiers du même ETF. Une donnée manuelle est non vérifiée tant que ses justificatifs n'ont pas été contrôlés.

État de l'interface au 30 novembre 2026 : les statuts sont évalués champ par champ. La fiche est verte (« Vérifiée ») lorsque la source est l'API officielle Amundi, que l'ISIN respecte le format attendu et que le nom est présent ; les ajouts manuels restent rouges. La VL est verte (« Publiée ») uniquement si sa valeur est numérique, positive et si sa date de publication est une date calendaire valide. Le SRRI est vert (« Publié ») uniquement pour une valeur de 1 à 7. Les performances sont désormais séparées par horizon (YTD, 1, 3, 5 et 10 ans) : chaque valeur numérique fournie par l'API officielle est orange (« Publiée »), car la date de référence et la méthodologie détaillée de chaque horizon ne sont pas validées indépendamment ; un horizon absent est rouge (« Non publiée »), sans estimation ni interpolation. Les cotations sont orange (« MIC à confirmer ») lorsque les suffixes et places déclarées par Amundi sont cohérents, mais le MIC n'a pas encore été rapproché indépendamment ; les suffixes inconnus ou les écarts sont rouges. Les cours et historiques tiers restent rouges jusqu'à validation du triplet ISIN + ticker + MIC, de la nature du prix, de la fraîcheur, de la méthode et des droits d'utilisation. La présence d'une valeur n'est jamais assimilée à une certification complète.

Les couleurs ne remplacent jamais le texte : toujours afficher le libellé explicite, accessible et compréhensible sans couleur. Les mêmes règles doivent s'appliquer dans le catalogue, les graphiques, les fiches détaillées, les comparaisons et les exports.
