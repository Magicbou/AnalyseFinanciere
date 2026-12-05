# Audit des droits et de la disponibilité des sources émetteurs — 2026-12-05

## Décision de principe

Un endpoint public et techniquement accessible n'est pas, à lui seul, une autorisation d'extraction automatisée, de stockage ou de redistribution. Les sources dont les conditions interdisent la copie/reproduction/distribution sans accord écrit ne sont pas utilisées pour alimenter un catalogue publié par InvestPilot, sauf autorisation écrite spécifique.

## iShares / BlackRock — exclu de l'ingestion de catalogue sans accord

Source technique actuellement appelée par le connecteur :
- `https://www.blackrock.com/es/profesionales/product-screener/product-screener-v3.1.jsn`

Contrôle de disponibilité effectué le 2026-12-05 :
- endpoint InvestPilot en production : HTTP 502, zéro produit retourné ;
- source BlackRock appelée directement : HTTP 500, réponse HTML de 83 271 octets au lieu du JSON attendu ;
- le parseur n'a donc pas été validé sur une réponse courante et ne peut pas être considéré comme un catalogue fonctionnel.

Droits :
- Conditions officielles iShares : https://www.ishares.com/uk/individual/en/compliance/terms-and-conditions
- La page réserve l'usage au personnel/interne, exclut l'usage commercial hors exception précise, interdit la copie, publication, distribution, modification, reproduction et création d'œuvres dérivées ; la copie de données requiert une approbation préalable.

Décision :
- ne pas basculer vers un autre domaine régional ou un endpoint alternatif pour contourner l'erreur HTTP ;
- ne pas automatiser l'ingestion, conserver ou republier les données du screener ;
- garder le connecteur existant isolé/non certifié jusqu'à obtention d'une autorisation écrite qui couvre explicitement extraction, stockage, enrichissement et redistribution dans InvestPilot ;
- les exemples de tests du modèle canonique sont des fixtures synthétiques, pas des données iShares réelles importées.

## Xtrackers / DWS — exclu de l'ingestion de catalogue sans accord

Source technique actuellement appelée par le connecteur :
- `https://etf.deutsche-am.com/en-be/product-finder/`

Contrôle de disponibilité effectué le 2026-12-05 :
- endpoint InvestPilot en production : HTTP 502, zéro produit retourné ;
- source directe : HTTP 200 mais HTML d'application Nuxt de 2 588 octets, sans tableau de produits exploitable ; le parseur actuel ne récupère donc pas de catalogue.

Droits :
- Conditions officielles DWS / Xtrackers (Belgique) : https://etf.dws.com/en-be/footer/terms-of-use/
- Les articles 5.1 indiquent que les données et contenus sont protégés et que le téléchargement, la reproduction ou la distribution du site ou de ses contenus requiert un consentement écrit préalable, hors exceptions légales.
- Ressources officielles : https://etf.dws.com/en-us/resources/ — rappelle également l'exigence d'approbation préalable pour reproduire des informations ou données.

Décision :
- les PDF de gamme et exports de la page ne sont pas ingérés ni répliqués tant que les droits d'extraction, de stockage et de redistribution ne sont pas explicitement autorisés ;
- ne pas remplacer le HTML par le PDF comme simple contournement technique des conditions ;
- conserver le connecteur existant isolé/non certifié jusqu'à clarification écrite ;
- les exemples de tests du modèle canonique sont des fixtures synthétiques, pas des données Xtrackers importées.

## Référentiel réglementaire utilisable : ESMA FIRDS + GLEIF

Sources :
- ESMA FIRDS : https://registers.esma.europa.eu/publication/searchRegister?core=esma_registers_firds_files
- Notice légale ESMA Registers : https://registers.esma.europa.eu/publication/legalNoticePage
- Instructions ESMA : https://www.esma.europa.eu/sites/default/files/library/esma65-8-5014_firds_-_instructions_for_download_of_full_and_delta_reference_files.pdf
- GLEIF : https://www.gleif.org/en/meta/lei-data-terms-of-use

L'ESMA autorise la réutilisation des informations du registre sauf mention contraire, sous réserve de respecter sa notice légale, notamment attribution, identification des transformations et absence de fausse approbation. Les données LEI GLEIF sont publiées sous CC0.

Le workflow `.github/workflows/esma-regulatory-discovery.yml` construit un inventaire de découverte à partir du fichier complet ESMA :
- une ligne canonique par ISIN ;
- toutes les cotations conservées par MIC ;
- CFI, nom complet, nom court, devise nationale et dates réglementaires ;
- LEI émetteur rapproché avec nom légal, catégorie et statut GLEIF ;
- conflits d'émetteur conservés et signalés ;
- aucune conversion de devise nationale en devise de cotation ;
- aucune assimilation automatique du LEI de fonds à une marque commerciale ou à une société de gestion.

Le fichier complet ESMA du 5 décembre 2026 avait précédemment livré 113 367 enregistrements CFI CE, 8 281 ISIN distincts et 90 MIC. Le nouveau pipeline doit recalculer et contrôler ces chiffres à partir du schéma vérifié, sans réutiliser ces chiffres comme constantes.

Limites :
- univers FIRDS/EEE, pas catalogue mondial ;
- ne couvre pas nécessairement les parts non admises/négociées ;
- ne fournit pas de VL, TER, SRRI, performances, encours ou éligibilité AV/PEA ;
- CFI CE sert à découvrir les instruments classés ETF ; il ne constitue pas un jeu de données commerciales complet ;
- le LEI décrit une entité juridique, pas nécessairement la marque de distribution ni le gestionnaire commercial ;
- tout mapping de marque doit être validé séparément, sans rapprochement flou.

## Mesure réelle des connecteurs en production

Sonde en lecture seule du 2026-12-05 sur `https://analysefinanciere.boudas-pascal.workers.dev` :
- BNP Paribas : HTTP 200, 6 produits, 6 ISIN valides, 0 doublon ; champs ticker, TER, VL, performance 1 an, SRRI et AV/PEA non renseignés dans la réponse contrôlée.
- iShares : HTTP 502 ; source amont BlackRock HTTP 500.
- Xtrackers : HTTP 502 ; page amont HTTP 200 mais HTML d'application sans catalogue.
- Aucun changement n'a été fait sur le Worker de production par cette sonde.

## Conséquences pour la livraison

- Ne pas présenter iShares/Xtrackers comme des connecteurs opérationnels ou leurs catalogues comme récupérés.
- Ne pas fusionner de données de test ou de données d'agrégateurs pour remplir artificiellement les manques.
- Utiliser ESMA/GLEIF pour le socle réglementaire de découverte et conserver la provenance de chaque champ.
- Demander les autorisations écrites iShares et DWS si les données commerciales de ces émetteurs doivent être ingérées dans une application redistribuant les données.
- Aucun changement runtime, aucune modification de `develop`, aucune fusion ni aucun déploiement n'est autorisé par cet audit.
