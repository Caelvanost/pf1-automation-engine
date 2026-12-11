# AGENTS.md — PF1 Automation Engine

Ce dépôt est la mémoire de référence du projet. Aucune mémoire ChatGPT, Codex ou machine locale n'est nécessaire pour comprendre le contexte versionné. Lire ce fichier avant toute intervention. Les précisions et décisions sont dans [docs/INDEX.md](docs/INDEX.md).

## Mission et contraintes permanentes

- Moteur générique Pathfinder **1re édition**, Foundry VTT **13** (manifest vérifié 13.351), système **PF1 11.11**. Ne pas transposer les règles PF2/D&D. Vérifier la règle et le code du tag exact ; voir [REQUIREMENTS](docs/REQUIREMENTS.md) et [DEVELOPMENT](docs/DEVELOPMENT.md).
- Priorité au natif : ne pas recalculer deux fois une statistique, un jet, les défenses, un effet, le repos ou une durée. Aucun don/sort/classe codé individuellement dans le moteur. Réutiliser les services existants ; les recettes restent sur les Items PF1.
- Script Calls natifs : **Utilisation** (`use`, tableau `attacks`), **Après Utilisation** (`postUse`, après résolution), **Basculer** (`toggle`, `state`). Si le MJ demande de modifier un script, fournir le script **complet**, prêt à copier-coller. Ne pas présumer que toutes les variables sont disponibles dans tous les contextes.
- Interfaces intégrées aux fiches, menus et cartes natifs ; FR/EN ; identifiants techniques inchangés. Éviter les préfixes visibles PF1AE sur les éléments usuels ; les conserver dans les diagnostics et abonnements techniques.
- Provenance exacte Actor/Item/Action/ChatMessage/attaque/cible ; distinguer acteurs synthétiques et liés. Autorité du MJ élu, approbation du contenu natif pour les scripts joueurs selon le service, validation des données, aucun code socket arbitraire. Échec incertain : conserver le reçu, arbitrage explicite, jamais de rejeu automatique.
- Ne pas réintroduire par défaut des couches de rétrocompatibilité PF1AE retirées ; compatibilité ciblée et intégrations tierces explicitement prévues demeurent. Ne jamais effacer les données du monde automatiquement.
- Ne pas modifier le moteur pour une préférence d'organisation documentaire ; pas de refactorisation hors demande. Préserver les travaux existants et les anciennes décisions.

## Début de session (obligatoire, dans cet ordre)

1. Lire AGENTS.md, [STATUS](docs/STATUS.md), [HANDOVER](docs/HANDOVER.md), [INDEX](docs/INDEX.md).
2. Lire les sections pertinentes de [MEMORY](docs/MEMORY.md), [DECISIONS](docs/DECISIONS.md), [KNOWN_ISSUES](docs/KNOWN_ISSUES.md), [ROADMAP](docs/ROADMAP.md), [ARCHITECTURE](docs/ARCHITECTURE.md) et les guides spécialisés.
3. Vérifier Git : `git status --short --branch`, `git diff`, `git diff --cached`, `git log -5 --oneline`, `git branch -vv` ; examiner les fichiers non suivis. Si accès uniquement distant : relever SHA/branches/PR/releases, dire que l'état local est inconnu, ne jamais prétendre qu'il est propre. Comparer les sources datées.
4. Identifier les contraintes, le résultat attendu, les risques et les tests ; partir du code réel et du manifeste, non d'une ancienne réponse d'assistant.

## Pendant la session

- Petites modifications cohérentes, nommage/style existants ; tests ciblés et de régression. Toute décision nouvelle importante rejoint DECISIONS ; problème significatif dans KNOWN_ISSUES ; fait durable dans MEMORY. Ne pas répéter une approche rejetée sans justification.
- Distinguer **implémenté**, **test simulé réussi**, **validé en jeu**, **proposé**, **inconnu** ; citer fichier/symbole/commit/test/date. Ne pas inventer les causes ni la validation. Le code est le comportement implémenté, REQUIREMENTS le comportement attendu.
- Commandes : `node tests/<suite>.test.cjs` ; `node --check scripts/<fichier>.js` ; sur Windows `powershell -NoProfile -File .\build_release.ps1` (ou `build_release.bat`). Le gate exact de 66 suites et les sept historiques sont dans [TESTING](docs/TESTING.md) et `.github/workflows/publish-release.yml`. Ne pas appeler un test jamais exécuté « réussi ».
- Les modules spécialisés PF1FR, PF1 Waters, Skull & Shackles, Settlements restent indépendants. Ne pas écrire dans un autre dépôt hors demande.

## Git, sécurité et publication

- Aucun reset destructif, nettoyage aveugle, réécriture d'historique, push forcé, suppression d'une branche non intégrée, secret/données personnelles dans Git. Ne pas importer `.codex` ni les identifiants d'authentification ; sauvegarder le monde avant migration.
- Pas de commit ni de push sans autorisation explicite, sauf consigne permanente contraire applicable. Le MJ a historiquement autorisé le développement et la publication sur les dépôts nommés dans [MEMORY](docs/MEMORY.md) ; cela n'autorise ni une action hors périmètre ni un push forcé. Pour une tâche autorisée sur GitHub, branche dédiée, diff, tests, PR, fusion seulement après contrôles et si autorisée. En cas d'ambiguïté sur une publication, conserver les modifications et demander l'autorisation, sans la supposer.
- Autorisation permanente PF1AE donnée le 07/12/2026 : pour les tâches demandées, fusionner dans main après gate réussi et publier les mises à jour fonctionnelles ; une instruction contraire explicite prime. Les modifications exclusivement documentaires ne nécessitent aucune release.
- Pour chaque **mise à jour fonctionnelle** autorisée : version/URL dans module.json, changelog, PR et gate réussis, release avec ZIP réellement vérifié, nettoyage uniquement des branches intégrées sans modification restante. Une restructuration documentaire sans changement fonctionnel ne justifie pas une nouvelle version du module. Ne pas republier un tag existant pour des docs seules.
- Ne jamais empaqueter un espace de travail contenant des données privées ; le build actuel parcourt le système de fichiers et n'applique pas .gitignore. Utiliser un checkout propre. Voir [KNOWN_ISSUES](docs/KNOWN_ISSUES.md).

## Fin de session (obligatoire)

1. Examiner diff, état Git, modifications et portée ; exécuter les tests pertinents si possible et noter commandes/résultats, erreurs et limites.
2. Actualiser **STATUS et HANDOVER** avec version, SHA/base, état de branche/PR/release, tests, blocages et prochaine action exacte.
3. Actualiser MEMORY si connaissance durable, DECISIONS si choix, KNOWN_ISSUES si problème, ROADMAP si priorité, REQUIREMENTS/ARCHITECTURE/guides si contrat, CHANGELOG si changement significatif. Lier plutôt que dupliquer. Préserver l'historique ; ne jamais supprimer une décision remplacée.
4. Vérifier liens et cohérence. Fournir un bilan des modifications et vérifications effectivement faites, ce qui reste à faire et ce qui n'était pas accessible. Si autorisation de publier absente, ne pas publier.

