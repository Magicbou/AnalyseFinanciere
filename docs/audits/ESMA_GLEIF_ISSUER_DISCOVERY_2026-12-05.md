# Inventaire réglementaire de découverte des ETF — ESMA FIRDS + GLEIF

Date de collecte : 2026-12-05 13:39:54 UTC  
Fichier ESMA : `FULINS_C_20261205_01of01.zip`  
Publication ESMA : 2026-12-05  
Checksum ESMA : `4763cdb617809c4819487979d4a8181c`  
Pipeline : `.github/workflows/esma-regulatory-discovery.yml`  
Artefact GitHub Actions : `esma-etf-regulatory-discovery` (rétention 90 jours, run 47526215222).

## Résultat de la collecte et du contrôle

| Indicateur | Résultat |
|---|---:|
| Enregistrements ESMA CFI commençant par CE | 113 367 |
| ISIN distincts | 8 281 |
| Couples ISIN / MIC distincts | 113 367 |
| MIC distincts | 90 |
| LEI émetteurs distincts | 5 817 |
| LEI résolus dans GLEIF | 5 817 / 5 817 |
| Entités GLEIF catégorie FUND | 5 751 |
| Entités GLEIF catégorie GENERAL | 66 |
| Lignes ISIN/MIC dupliquées | 0 |
| ISIN invalides (contrôle Luhn) | 0 |
| Lignes sans LEI émetteur | 0 |
| Lignes sans MIC | 0 |
| ISIN avec plusieurs LEI émetteurs contradictoires | 0 |

Le pipeline regroupe une ligne par ISIN et conserve toutes les cotations par MIC. Il conserve le CFI, le nom complet et court, la devise nationale, le LEI émetteur, les dates de négociation/publication et les données légales GLEIF. Le fichier JSON complet est conservé comme artefact, pas commité comme donnée de production.

## Ce que ces chiffres prouvent — et ne prouvent pas

Ils prouvent que le fichier ESMA complet du jour a pu être téléchargé, parsé et rapproché de GLEIF sans erreur de structure ou de validation détectée dans le périmètre analysé.

Ils ne prouvent pas :
- que les 8 281 ISIN couvrent tous les ETF mondiaux ou toutes les classes de parts non admises/négociées dans l'EEE ;
- que le nom légal GLEIF est la marque commerciale ou la société de gestion ;
- que les 113 367 couples ISIN/MIC sont 113 367 fonds ;
- que la devise nationale ESMA est la devise de négociation de chaque listing ;
- que les champs VL, TER, encours, SRRI, performances ou éligibilité AV/PEA sont connus ;
- que chaque entité GLEIF catégorie GENERAL est un émetteur de fonds plutôt qu'un opérateur de marché ou une autre entité à examiner.

Le modèle de sortie conserve la devise nationale sous son nom réglementaire et ne la transforme pas en devise de cotation. Les cotations sont identifiées par ISIN/MIC. Les noms légaux sont conservés sans les remplacer par une marque estimée.

## Candidats de regroupement par nom légal — non validés comme marques

Un comptage exploratoire a été fait en recherchant une sous-chaîne exacte dans le nom légal GLEIF et en ne conservant que les entités catégorie FUND. Il s'agit de candidats de regroupement, pas d'une validation d'appartenance à un groupe commercial. Les nombres ne sont pas additifs et les recherches peuvent manquer des filiales dont le nom légal n'inclut pas la marque.

| Sous-chaîne du nom légal | Entités FUND | ISIN distincts | Listings ISIN/MIC |
|---|---:|---:|---:|
| BNP PARIBAS | 37 | 87 | 1 890 |
| iSHARES | 928 | 1 457 | 23 142 |
| XTRACKERS | 167 | 246 | 5 361 |
| AMUNDI | 392 | 682 | 16 921 |
| LYXOR | 7 | 7 | 47 |
| INVESCO | 348 | 469 | 7 061 |
| STATE STREET | 235 | 266 | 4 147 |
| SPDR | 220 | 285 | 4 654 |
| VANGUARD | 132 | 215 | 3 651 |
| HSBC | 54 | 85 | 1 614 |
| JPMORGAN | 96 | 221 | 3 308 |
| WISDOMTREE | 109 | 152 | 2 380 |
| UBS | 172 | 423 | 6 330 |

Ces correspondances sont volontairement des filtres littéraux sur les noms légaux. Exemple : un fonds juridiquement enregistré sous une entité de fonds iShares apparaît dans le filtre iSHARES, mais cela ne valide pas à lui seul le gestionnaire, le groupe parent ou la marque du produit. Les regroupements devront être corroborés par des relations GLEIF Level 2 ou une source officielle réutilisable avant de devenir des libellés de marque dans InvestPilot.

## Traitement des catégories GLEIF

- `FUND` : entité déclarée comme fonds dans les données GLEIF. C'est le périmètre retenu pour les compteurs ci-dessus.
- `GENERAL` : conservé dans l'inventaire brut mais non assimilé automatiquement à un fonds. L'échantillon comprend notamment des sociétés de gestion, mais aussi des opérateurs de marché tels que Bloomberg Trading Facility B.V., Tradeweb EU B.V. et Tradeweb Europe Limited.
- Aucun LEI n'est supprimé du jeu brut sur la seule base de son nom ou de sa catégorie.

## Sources et droits

- ESMA FIRDS : données réglementaires de référence des instruments ; attribution et conditions de réutilisation selon la notice ESMA Registers.
- GLEIF : données LEI et Legal Entity Reference Data fournies gratuitement sous licence CC0 1.0 Universal. Respecter l'interdiction de laisser croire à une approbation ou association de GLEIF.
- iShares/BlackRock et DWS/Xtrackers : les catalogues commerciaux de leurs sites restent exclus de l'ingestion/redistribution sans accord écrit, conformément à leurs conditions officielles. Voir `ISSUER_SOURCE_RIGHTS_2026-12-05.md`.

## Suite technique

1. Conserver cet inventaire comme référentiel réglementaire de découverte indépendant des catalogues commerciaux.
2. Ajouter la mise à jour quotidienne par delta ESMA et une réconciliation périodique avec le fichier complet.
3. Conserver les changements de statut, annulations, modifications d'émetteur et MIC au lieu d'écraser l'historique.
4. Construire un crosswalk marque / gestionnaire uniquement sur relations légales vérifiables ou sources réutilisables.
5. Compléter les champs commerciaux uniquement à partir de sources autorisant explicitement l'extraction, le stockage et la redistribution.
6. Maintenir les données réglementaires séparées des données financières et des classifications AV/PEA.
7. Faire relire le pipeline et les règles de mapping par un agent indépendant avant toute intégration à l'application.

## Liens

- Registre ESMA FIRDS : https://registers.esma.europa.eu/publication/searchRegister?core=esma_registers_firds_files
- Notice légale ESMA : https://registers.esma.europa.eu/publication/legalNoticePage
- Instructions ESMA : https://www.esma.europa.eu/sites/default/files/library/esma65-8-5014_firds_-_instructions_for_download_of_full_and_delta_reference_files.pdf
- GLEIF Data Terms of Use : https://www.gleif.org/en/meta/lei-data-terms-of-use
- Workflow : https://github.com/Magicbou/AnalyseFinanciere/actions/runs/47526215222
