# Rapport de comparaison différentielle ETF — 03/12/2026

## Périmètre et références

- Ancien moteur de référence : **InvestPilot 0.9.5**, commit `48c74361dfd3`. Le code convertissait les valeurs MAPI Amundi numériques sans unité par `×100`.
- Moteur actuel : **InvestPilot 0.12.3**, commit de comparaison `2a205aa58019e2ddbd7377194c618a1681c8b673`.
- 8 ISIN demandés, 14 cotations officielles listées par le catalogue Amundi.
- 12 cotations ont fourni un historique Yahoo exploitable ; 1 cotation était indisponible chez Yahoo et 1 symbole avait un format non pris en charge.
- Pour chaque cotation, une seule réponse brute Yahoo Finance (10 ans, quotidien, événements dividendes/splits) a été récupérée puis rejouée dans les deux traitements. La comparaison porte donc sur les mêmes données d'entrée, pas sur deux téléchargements à des instants différents.
- Fenêtre des cours : du premier point disponible au 01/12/2026 (un historique allait jusqu'au 02/12/2026). Les fenêtres 1/3/5/10 ans sont ancrées au 01/12/2026 ; lorsque le point de départ visé précédait de seulement un jour le premier point disponible, le premier point a été utilisé et sa date réelle est conservée.

## Résultat global des cotations

| Indicateur | Résultat |
|---|---:|
| Valeurs OHLCV comparées sur dates communes ou dates manquantes | 134 808 |
| Valeurs identiques | 121 078 |
| Concordance globale OHLCV | **89,8151 %** |
| Cours de clôture comparés | 22 468 |
| Clôtures identiques | 8 738 |
| Concordance sur le champ de clôture | **38,8909 %** |
| Fenêtres 1/3/5/10 ans, champs comparés (dates, prix départ/fin, rendement) | 180 |
| Champs de fenêtres identiques | 132 |
| Concordance globale des fenêtres | **73,3333 %** |
| Rendements de fenêtres identiques | 12 / 36 |
| Concordance des rendements de fenêtres | **33,3333 %** |
| Cotations avec historique exploitable | 12 / 14 |
| Couverture des cotations testées | **85,71 %** |

Le taux OHLCV global de 89,82 % est tiré vers le haut par cinq champs inchangés (cours brut, ouverture, plus haut, plus bas et volume : 100 % chacun). Le champ réellement déterminant pour le graphe, la clôture utilisée, ne concorde qu'à **38,89 %**. Le taux de concordance des rendements calculés sur les fenêtres n'est que de **33,33 %**.

### Détail par champ

| Champ | Identiques / comparés | Concordance |
|---|---:|---:|
| Clôture utilisée | 8 738 / 22 468 | **38,8909 %** |
| Clôture brute | 22 468 / 22 468 | 100 % |
| Ouverture | 22 468 / 22 468 | 100 % |
| Plus haut | 22 468 / 22 468 | 100 % |
| Plus bas | 22 468 / 22 468 | 100 % |
| Volume | 22 468 / 22 468 | 100 % |

## Rendements de fenêtres avant / après

Les rendements ci-dessous sont calculés sur les clôtures produites par chaque moteur à partir du même snapshot Yahoo. Ce sont des rendements de cours de la série Yahoo utilisée, pas les performances officielles Amundi.

| ISIN | Symbole Yahoo | Points ancien / actuel | 1 an ancien → actuel | 3 ans ancien → actuel | 5 ans ancien → actuel | 10 ans ancien → actuel |
|---|---|---:|---:|---:|---:|---:|
| FR0007052782 | CAC.PA | 2 559 / 2 559 | 4,80 % → 1,84 % | 22,32 % → 12,25 % | 38,20 % → 22,81 % | 140,24 % → 87,23 % |
| FR0013380607 | CACC.PA | 2 040 / 2 040 | 4,89 % → 4,89 % | 22,46 % → 22,46 % | 38,38 % → 38,38 % | Non disponible (historique depuis 13/12/2018) |
| FR001400ZGQ9 | CA40.PA | 382 / 382 | 4,80 % → 4,80 % | Non disponible | Non disponible | Non disponible |
| FR0010655704 | CF1.PA | 2 559 / 2 559 | -3,90 % → -3,90 % | 13,36 % → 13,36 % | 24,09 % → 24,09 % | 111,94 % → 111,94 % |
| LU2439735890 | CNYE.DE | 1 020 / 1 020 | 17,47 % → 17,47 % | 19,36 % → 19,36 % | Non disponible | Non disponible |
| LU3206583067 | C002.DE | 229 / 229 | Moins d'un an de recul | Non disponible | Non disponible | Non disponible |
| LU2611732046 | C001.DE | 2 499 / 2 499 | 7,90 % → 5,72 % | 53,81 % → 47,57 % | 61,13 % → 45,22 % | 131,91 % → 84,08 % |
| LU0496786574 | SP5.PA | 2 557 / 2 557 | 17,31 % → 16,16 % | 67,44 % → 62,13 % | 77,45 % → 67,52 % | 285,77 % → 234,65 % |

### Exemples de prix de départ et de fin

Format : ancien moteur : prix de départ → prix de fin ; moteur actuel : prix de départ → prix de fin. Devise selon le flux Yahoo.

- **FR0007052782 / CAC.PA**
  - 1 an : 79,63 → 83,46 ; actuel 81,95 → 83,46
  - 3 ans : 68,23 → 83,46 ; actuel 74,35 → 83,46
  - 5 ans : 60,39 → 83,46 ; actuel 67,96 → 83,46
  - 10 ans : 34,74 → 83,46 ; actuel 44,58 → 83,46
- **LU2611732046 / C001.DE**
  - 1 an : 176,33 → 190,26 ; actuel 179,96 → 190,26
  - 3 ans : 123,70 → 190,26 ; actuel 128,93 → 190,26
  - 5 ans : 118,08 → 190,26 ; actuel 131,01 → 190,26
  - 10 ans : 82,04 → 190,26 ; actuel 103,36 → 190,26
- **LU0496786574 / SP5.PA**
  - 1 an : 60,10 → 70,50 ; actuel 60,69 → 70,50
  - 3 ans : 42,11 → 70,50 ; actuel 43,48 → 70,50
  - 5 ans : 39,73 → 70,50 ; actuel 42,08 → 70,50
  - 10 ans : 18,28 → 70,50 ; actuel 21,07 → 70,50

Les écarts sont concentrés sur les séries dont la réponse Yahoo comporte une série `adjclose` partielle. L'ancien code activait le mode ajusté dès qu'un seul point ajusté était présent, puis basculait ponctuellement sur la clôture brute pour les points manquants : il mélangeait donc deux bases de prix dans une même série. Le code actuel exige que toute la série ajustée soit complète ; sinon, il utilise les clôtures brutes pour toute la période. Cela supprime le mélange, mais la série devient une série de prix bruts qui ne réintègre pas les distributions. Il faut donc obtenir une série ajustée complète ou signaler l'historique ajusté indisponible, et rendre explicitement visible le recours au prix brut.

### Cotations secondaires et limites

- FR0007052782 : `CACX.L` a également répondu ; rendement 1/3/5/10 ans ancien/current : -3,33/-3,36 %, 9,43/9,33 %, 20,66/20,52 %, 85,83/85,37 %.
- LU2439735890 : `CNYF.DE` a également répondu ; rendement 1/3 ans : 9,73 % et 19,33 %, identiques dans les deux traitements.
- LU2611732046 : `CBDAX.SW` — source Yahoo indisponible.
- LU0496786574 : `LYPS.DE` et `SPX.MI` ont répondu ; `LYPS.PW` n'est pas reconnu par la correspondance de symboles actuelle.
- Ces résultats couvrent les 8 ISIN de référence et les 14 cotations que le catalogue Amundi a renvoyées pour eux. Ils ne constituent pas encore un recensement des 658 ETF ni des autres émetteurs.

## Résultat des performances Amundi

Comparaison sur le même snapshot MAPI figé du 03/12/2026, pour les 8 ISIN et 5 périodes (YTD, 1, 3, 5, 10 ans).

| Indicateur | Ancien 0.9.5 | Actuel 0.12.3 |
|---|---:|---:|
| Emplacements testés | 40 | 40 |
| Valeurs brutes présentes dans MAPI | 30 | 30 |
| Couverture calculée | **30/40 = 75 %** | **0/40 = 0 %** |
| Concordance ancien / actuel sur les 30 valeurs présentes | — | **0/30 = 0 %** |

Le moteur 0.9.5 multipliait les valeurs numériques Amundi par 100. Le moteur actuel rejette ces valeurs lorsque l'unité n'est pas renseignée. La PR candidate #114 rétablit ce comportement uniquement pour `shareCumulativePerformance` Amundi et reproduit donc l'ancien résultat sur le snapshot (30/30, 100 % de concordance avec l'ancien calcul). **Cela ne démontre pas que les chiffres ainsi calculés sont financièrement justes.**

### Contrôle externe Amundi

Le catalogue officiel Amundi affichait pour LU0496786574, données au 25/11/2026 : YTD 13,67 %, 1 an 14,05 %, 3 ans 63,14 %, 5 ans 66,88 %, 10 ans 266,23 %. Le snapshot MAPI du 01/12/2026 converti par l'ancien `×100` donne respectivement 17,92 %, 17,44 %, 66,24 %, 82,51 %, 283,84 %. Les dates ne sont pas identiques ; ces valeurs ne sont donc pas comptabilisées dans le taux global, mais les écarts imposent une réconciliation sur une date et une définition strictement identiques avant de rétablir le calcul.

Pour les deux parts CAC 40, les pages Amundi datées du 24/11/2026 affichent 1/3/5 ans autour de 4,05 % / 20,5 % / 32,0 %, tandis que le snapshot MAPI converti donne environ 4,68 % / 22,43 % / 38,2 %. Là encore, le décalage de date interdit un taux de concordance officiel exact, mais la divergence doit être expliquée avant toute fusion.

## Conclusion et décision

1. **Cotations :** la transformation des clôtures n'est pas équivalente entre les deux moteurs. L'ancien mélangeait des prix ajustés et bruts ; le nouveau évite ce mélange mais retombe en prix bruts lorsque la série ajustée est partielle. Il ne faut pas revenir au mélange historique. La correction cible est de fournir une série ajustée complète ou de déclarer clairement l'absence de rendement total.
2. **Performances :** le moteur actuel a perdu 30 valeurs calculables sur 40 dans le snapshot MAPI. Le retour au `×100` reproduit l'ancien comportement, mais la comparaison externe Amundi n'est pas encore réconciliée.
3. **Pas de fusion ni de déploiement** de la PR #114 à ce stade. Le rapport est un diagnostic comparatif, pas une validation financière de l'ancien calcul.
4. Extension nécessaire : répéter ce protocole sur le catalogue complet Amundi et sur Fortuneo, iShares, Xtrackers et BNP Paribas, avec les mêmes snapshots de sources pour chaque ancien/nouveau traitement.

## Exécution

- CI de comparaison : [run 47044911956](https://github.com/Magicbou/AnalyseFinanciere/actions/runs/47044911956) — réussite.
- Rapport JSON détaillé : artifact `investpilot-differential-report` du run CI.
- Issue de suivi : [#112](https://github.com/Magicbou/AnalyseFinanciere/issues/112).
- PR candidate non fusionnée : [#114](https://github.com/Magicbou/AnalyseFinanciere/pull/114).
