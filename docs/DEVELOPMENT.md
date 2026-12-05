# Développement, installation et publication

Référence v1.53.25. Ne pas traiter les versions proposées par la roadmap comme des prérequis installés. Respecter [AGENTS](../AGENTS.md), [CONVENTIONS](CONVENTIONS.md) et les permissions de publication.

## Prérequis

- Git, un éditeur JavaScript/Markdown ; Node.js (les tests utilisent les modules standard et VM ; aucun npm install/package.json dans ce dépôt). Node 22 est un environnement recommandé/repris dans la CI couverture, pas une contrainte runtime vérifiée pour tous les environnements.
- Windows PowerShell pour le build de référence (`windows-latest` dans les workflows) ; PowerShell 7 pour le script de gate CI. Le build utilise .NET ZIP et des chemins Windows ; ne pas prétendre avoir testé le build Linux. Le conteneur d'audit n'a pas pwsh.
- Foundry VTT 13, version de référence 13.351 ; système Pathfinder 1e 11.11. Une installation licenciée et un monde de test sauvegardé sont nécessaires pour les tests réels. Pas de secrets, données de monde ou fichiers de licence dans ce dépôt. Les valeurs du manifeste minimum/vérifié ne prouvent pas que toutes les combinaisons ultérieures fonctionnent.
- Lib-wrapper, PF1 Skull & Shackles, PF1 Waters sont recommandés dans module.json ; leurs versions ne sont pas épinglées. PF1FR fournit reload séparément. Roll Bonuses (`ckl-roll-bonuses`), Automate Damage et Improved Conditions ne sont pas des dépendances obligatoires ; la compatibilité effective dépend du service et des guards. Koboldworks Resting conservé en attendant décision.
- Documentation officielle [Foundry v13](https://foundryvtt.com/api/v13/), [PF1 source upstream](https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/tree/v11.11), [pathfinder-fr.org](https://www.pathfinder-fr.org/). Vérifier que les fichiers correspondent au tag/local 11.11 ; certaines sources exactes ont manqué. Les livres PF1 ne sont pas inclus ; utiliser une copie licite, sans publier leur contenu intégral.

## Reprendre un checkout

```bash
git clone https://github.com/Caelvanost/pf1-automation-engine.git
cd pf1-automation-engine
git status --short --branch
git diff
git diff --cached
git log -5 --oneline
git branch -vv
git ls-files --others --exclude-standard
git remote -v
```

Avant fetch/checkout, protéger les travaux en cours et suivre AGENTS. Vérifier `module.json`, tags, branche et état de la release. `git fetch origin` n'écrase pas les fichiers de travail ; ne jamais reset ou clean aveuglément. Créer une branche dédiée depuis la base vérifiée uniquement si autorisé. Le connecteur GitHub peut lire/écrire des commits distants mais ne voit pas un disque local ; si c'est le seul accès, ne pas annoncer un worktree propre ni un test local.

## Installer et configurer

Dans Foundry > Add-on Modules > Install Module, utiliser le manifeste stable :

```text
https://raw.githubusercontent.com/Caelvanost/pf1-automation-engine/main/module.json
```

Ou télécharger le ZIP de la [release GitHub](https://github.com/Caelvanost/pf1-automation-engine/releases), extraire dans `Data/modules/pf1-automation-engine/` (module.json directement à la racine du dossier), redémarrer/activer dans un monde de test. L'URL `download` de module.json doit correspondre au ZIP de la version, non à une archive source GitHub. Vérifier la release et son asset avant installation. Si ancien namespace, suivre [MIGRATION-V1.5](../MIGRATION-V1.5.md), sauvegarder le monde et désactiver l'ancien module ; les originaux ne sont pas supprimés. Ne pas recopier une ancienne fiche de personnage privée dans Git.

Configuration par paramètres de module. `genericEnabled` est true par défaut ; vérifier les réglages optionnels du service. Exemples : défenses automatiques, healthConditions (probe et compatibilité), automaticNegativeLevels, automaticPeriodicHealing, automaticMassiveDamage, nativeDamagePreview, actionResultsEnabled. Les derniers sont opt-in ; vérifier les noms exacts et defaults dans le code/lang. Les types de résultats exigent rechargement. Activer uniquement les fonctionnalités nécessaires ; ne pas faire fonctionner deux moteurs concurrents. MJ élu = MJ actif dont ID est premier selon le tri du moteur.

Utilisation en jeu : ouvrir un Item sur Actor, Script Calls ou actions natives, configurer paramètres/approbations ; voir guides [INDEX](INDEX.md). Sélectionner la cible exacte selon l'API ; le moteur n'utilise pas forcément les cibles de l'action. Ne jamais appliquer un total ambigu. Menu Centre d'arbitrage pour les reçus incertains : [REVIEW-CENTRE](REVIEW-CENTRE.md).

## Débogage

Dans console F12 d'un monde de test, vérifier sans muter :

```js
const mod = game.modules.get("pf1-automation-engine");
console.log({version: mod?.version, foundry: game.version, system: game.system.version,
  active: mod?.active, leader: mod?.api?.generic?.isLeader?.()});
console.log(mod?.api?.migration?.status?.());
console.log(mod?.api?.reviewCentre?.snapshot?.());
console.log(mod?.api?.actionResults?.diagnostic?.());
```

Ne pas transmettre le contenu intégral des flags, des approbations ou des acteurs ; expurger données de campagne et noms identifiants. Pour diagnostic équipement voir [HANDOVER](HANDOVER.md). Examiner la cause de refus stable et le code ; activer logs génériques seulement si besoin. Reproduire sur fixture minimale, comparer source vs préparé. Pour un reçu pending : vérifier l'état réel et le journal, ne jamais répéter aveuglément une mutation ; suivre API propriétaire. Toute modification d'une règle de script doit fournir le script intégral.

## Compilation et tests

Pas de compilation/transpilation de JS ; le build archive les fichiers de module et contrôle chemins/syntaxe lorsque Node présent. Commandes de base (Windows) :

```powershell
node --check scripts/damage-resolution.js
node tests/damage-resolution.test.cjs
node tests/action-results.test.cjs
node tests/equipped-objects.test.cjs
powershell -NoProfile -File .\build_release.ps1
# ou .\build_release.bat
```

`build_release.ps1 -OutputDirectory <dossier>` permet une sortie différente ; `-SkipSyntaxCheck` existe mais n'est pas à utiliser pour une validation de release. Produit `dist/pf1-automation-engine-v<version>.zip` avec chemins ZIP slash et module.json racine. Exclut Git, CI, tests, outils, reload-core et diverses extensions/répertoires ; voir fonction `Test-PackagedFile`. **.gitignore n'est pas un filtre de packaging** : toujours construire dans un checkout propre et sans fichiers sensibles. Ne pas utiliser un répertoire Codex/données privées comme racine de build. Inspecter le contenu ZIP avant partage, notamment les docs versionnées. Tests complets et commandes dans [TESTING](TESTING.md).

## Déploiement GitHub (si autorisé)

1. Branche dédiée, commits ciblés ; avant publication relire diff (source/test/manifest/docs), vérifier la base et aucun changement non demandé.
2. Pour modification fonctionnelle, incrémenter version, conserver ID, manifeste stable et `download` versionné, esmodules/lang/socket. Mettre à jour changelog, docs et deux gates si nouvelle suite.
3. Ouvrir PR ; [.github/workflows/build-zip.yml](../.github/workflows/build-zip.yml) construit, teste et valide archive. Ne pas fusionner un gate en échec.
4. Si fusion autorisée, vérifier main et le workflow [.github/workflows/publish-release.yml](../.github/workflows/publish-release.yml) (push main sur module.json/workflow ou manuel). Vérifie URL, inventaire de tests, package, publie release expérimentale `v<version>` et asset versionné ; peut mettre à jour l'asset d'un tag existant, ne pas le déclencher pour docs seules. Confirmer l'état du workflow et l'existence de l'asset, pas seulement le manifest. Si encore en cours, le dire.
5. Le workflow [.github/workflows/prune-merged-branches.yml](../.github/workflows/prune-merged-branches.yml) ne supprime que les branches PR fusionnées admissibles dont la tête est inchangée (préfixes feat/feature/fix/docs/chore/test/release/dev). Ne pas supprimer branche avec travaux non intégrés ; vérifier liste finale.
6. Documentation seule : pas de bump, pas de release fonctionnelle artificielle ; le gate PR peut tout de même tourner. Mettre à jour STATUS/HANDOVER/notes. Aucun push forcé. État de publication à actualiser dans passation.

Si seule la préparation est autorisée : laisser les changements sur worktree/branche appropriée, fournir le diff et demander explicitement l'autorisation de publier. Les références Git et commandes sont reproductibles sans compte ChatGPT.

