# Stratégie de validation

Les tests Node simulent Foundry (hooks, VM, Actor/Item, ChatMessage, DOM et settings). Ils ne démarrent pas Foundry ni PF1, et ne prouvent pas un schéma natif ni une mécanique en jeu. Les résultats sont datés, propres au périmètre et à la version. Voir [STATUS](STATUS.md), [KNOWN_ISSUES](KNOWN_ISSUES.md).

## État du gate (base b06f58b, 1.53.25)

73 fichiers tests/*.test.cjs, dont **66 maintenus** dans les workflows build-zip et publish-release, **7 historiques exclus** explicitement. L'inventaire du workflow de publication échoue si un fichier nouveau n'est pas classé. Les 66 suites, la construction et le paquet ont réussi dans [47578757367](https://github.com/Caelvanost/pf1-automation-engine/actions/runs/47578757367), publication du 05/12/2026. La PR 189 v1.53.24 a d'abord échoué ([47570718069](https://github.com/Caelvanost/pf1-automation-engine/actions/runs/47570718069), compteur fixture 5≠4), puis [47570882967](https://github.com/Caelvanost/pf1-automation-engine/actions/runs/47570882967) a réussi après isolation du scénario. Aucun de ces résultats ne valide les vrais hooks PF1. La restructuration documentaire ne modifie aucun test ; sa propre CI doit être contrôlée séparément.

Historique hors gate (conserver jusqu'à audit) :

- compendium-templates, duration-group, dynamic-effects, effect-groups, extension-f5, save-overrides, savebridge-install.
- Ces suites ne sont **pas comptées comme réussies** ; dernier état individuel exhaustif non disponible ici. Des tests maintenus couvrent des portions de ces domaines ; ne pas en déduire une couverture équivalente.

### Commandes ciblées

```bash
node --check scripts/equipped-objects.js
node tests/equipped-objects.test.cjs
node tests/action-results.test.cjs
node tests/damage-resolution.test.cjs
node tests/review-centre.test.cjs
```

Gate complet : lire le tableau `$tests` dans [.github/workflows/publish-release.yml](../.github/workflows/publish-release.yml), le reproduire dans PowerShell :

```powershell
$ErrorActionPreference = 'Stop'
# Extraire la liste exacte du gate à partir du workflow courant, pas d'une copie obsolète.
$workflow = Get-Content .github/workflows/publish-release.yml -Raw
$block = [regex]::Match($workflow, '(?s)\$tests\s*=\s*@\((.*?)\)').Groups[1].Value
$tests = @([regex]::Matches($block, "'([^']+)'") | ForEach-Object { $_.Groups[1].Value })
if ($tests.Count -eq 0) { throw 'Gate non trouvé' }
foreach ($name in $tests) {
  $file = Join-Path tests "$name.test.cjs"
  if (-not (Test-Path $file)) { throw "Missing $file" }
  node $file
  if ($LASTEXITCODE -ne 0) { throw "Failed $file" }
}
```

La commande ci-dessus est une recette de reproduction dérivée du YAML, non exécutée durant l'audit documentaire (pwsh absent). Le workflow reste le gate autoritatif, avec inventaire, vérification manifeste et paquet. Audit de toutes les suites, diagnostic séparé : [.github/workflows/regression-audit.yml](../.github/workflows/regression-audit.yml), ou sur Linux `for t in tests/*.test.cjs; do node "$t" || echo "FAIL $t"; done`. Cette boucle ne constitue pas un gate et ne doit pas masquer les échecs. [.github/workflows/cover-grades-regression.yml](../.github/workflows/cover-grades-regression.yml) cible couverture/defense, Node 22.

## Couverture automatisée par domaine

| Domaine | Suites pertinentes (noms sans suffixe .test.cjs) |
|---|---|
| Infrastructure et autorité | bootstrap, discovery, migration, neutrality, trusted-table, script-approval-menu, combat-cleanup, duration, effect-groups-silent, turn-phases, chat-actions, chat-action-bootstrap, i18n |
| Attaques et sauvegardes | attack-events, attack-outcomes, attack-resolution, attack-resolution-integration, attack-save-outcomes-integration, damage-events, native-save-bridge, native-save-context, native-save-outcome-dispatch, native-save-post-chatmessage, save-outcomes, template-save-outcomes, timed-save-outcomes, distraction |
| Munitions, action et déplacement | ammunition-properties, reload-core (historique source non distribué mais suite maintenue), weapon-properties-ui, item-default-action, range-automation, ranged-melee, tactical-positioning, high-ground, underwater-melee, movement-status-sync |
| Couverture, auras, défenses | defense-modifiers, defense-expiry-events, proximity-auras, passive-save-auras, directional-cover, cover-detection, cover-saves, cover-3d-diagnostics, cover-pf1-rules, native-cover-provenance, native-cover-attack-integration, cover-mode, cover-native-bridge |
| Santé, repos et résultats | rest-hooks, rest-daily, bleed, bleed-manual, bleed-display, death-defeated-sync, health-conditions, conditions, damage-resolution, negative-levels, periodic-healing, equipped-objects, massive-damage, native-damage-dialog, review-centre, action-results |

Ajouter des tests de cas positifs/négatifs, limites, idempotence, interruption et autorité ; préserver les fixtures et isoler les nouveaux appels qui changent des compteurs. Ne pas adapter une assertion à une régression réelle. Toute suite ajoutée doit figurer dans le gate maintenu des deux workflows (ou exclusion motivée). Le nombre de suites et l'inventaire doivent être adaptés explicitement.

## Validation réelle documentée (preuves historiques)

Source : [roadmap historique](../roadmap.md) et [DAMAGE-RESOLUTION](DAMAGE-RESOLUTION.md), déclarations MJ et cahier de tests enregistré dans ces documents. PDF originaux de validation non récupérés lors de cet audit ; ne pas inventer les détails manquants.

- v1.50.5 : 11 cas de dégâts de base, multiplicateur, RD, dialogue manuel confirmés ; RD/argent v1.51.1.
- Munitions : 9/9 cas de base confirmés avec Roll Bonuses désactivé : affichage, sauvegarde/F5, altération attaque/dégâts, non-cumul projectile/lanceur et maître, critique, RD, PF1FR. Ne pas additionner ces résultats au cahier A–K, ni déclarer L complet.
- Cahier A–K au 29/11/2026 : **62/106 validés, 44 non validés, aucun échec renseigné dans cases**. I02 bloqué malgré absence d'échec formel ; retest différé. Version installée exacte par essai non renseignée.

| Groupe | Validés / total | IDs validés |
|---|---:|---|
| A RD matériaux | 11/11 | A01–A11 |
| B alignements | 9/9 | B01–B09 |
| C RD combinées | 10/10 | C01–C10 |
| D capture persistante | 7/7 | D01–D07 |
| E armes naturelles | 10/10 | E01–E10 |
| F projectiles/armes de jet/PF1FR | 14/14 | F01–F14 |
| G solidité créatures | 0/10 | — |
| H objets inanimés | 1/7 | H04 |
| I affaiblissements | 0/15 | — |
| J immunités | 0/7 | — |
| K seuils/repos | 0/6 | — |

- Précision : trois cas directs validés ; immunité critique C01–C07 (7/7) validée selon roadmap, distincte du groupe C RD du cahier. Suppléments indépendants non validés.
- NL01–NL12 validés en 1.53.9 (NL11–12 blocages attendus), convention 1.53.10 et arrondi 1.53.11 : retester cas modifiés ; ne pas étendre aux variantes.
- EX01–EX10 reportés par décision du MJ jusqu'à besoin réel, pas validés. TP01–08 à vérifier. Les 44 cas A–K incluent I02, ne pas gonfler les succès.
- 09/11/2026 : MJ confirme disparition Étourdi après deleteCombat (1.16.3) et correction landSpeed pieds ; conversation partielle, pas de validation de toutes les durées.
- 1.53.25 BUG-001 : diagnostic réel de forme HP source/prepared, correctif simulé et release confirmés ; **pas encore de preuve de mutation réelle post-correctif**.

## Matrice de retests et validation future

| Priorité / scénarios | Guide | Attendu |
|---|---|---|
| BUG-001, EO01–10, OM01–07 | [EQUIPPED-OBJECTS](EQUIPPED-OBJECTS.md) | Armure visible, perte PV native, solidité, pas de porteur, Brisé et événement, F5. |
| AR01–10 | [ACTION-RESULTS](ACTION-RESULTS.md) | Rendu, six types, PV séparés, modèle/état, preuve cible, no replay. |
| G/H/I/J/K, EX, TP et cas modifiés NL | [DAMAGE-RESOLUTION](DAMAGE-RESOLUTION.md) | Règles et schémas natifs, non-cumul, exemptions ; EX seulement au besoin. |
| NV01–13, NA01–08 | [NEGATIVE-LEVELS](NEGATIVE-LEVELS.md) | energyDrain scalaire, max/offset, DC et seuil natif, multi-GM. |
| PH, RI01–06 | [PERIODIC-HEALING](PERIODIC-HEALING.md) | Ordre bleed/soins, fenêtre, protection Mort, interruption, effets externes. |
| MD01–12 | [MASSIVE-DAMAGE](MASSIVE-DAMAGE.md) | Jet natif, 1/20, immunités et régénération, Mort, aucune redondance. |
| ND01–11 | [NATIVE-DAMAGE-DIALOG](NATIVE-DAMAGE-DIALOG.md) | Maj+clic, contexte, fermeture confirmée, exceptions, objet, multi-cible en lecture. |
| RC01–10 | [REVIEW-CENTRE](REVIEW-CENTRE.md) | Menu, preuve/acteur exact, acquittement, corruption partielle, autorité. |
| Tests sauvegarde, effets, auras, santé, couverture | Guides dans [INDEX](INDEX.md) | Fonction native, absence d'effet doublon, permissions, interactions réelles. |

Pour chaque essai noter date, version module/Foundry/PF1/modules actifs, scénario, valeurs de départ, clics et résultat attendu/observé, logs expurgés, verdict (OK/échec/bloqué/non testé), éventuel commit de correctif et nouveau retest. Tester monde sauvegardé, MJ/joueur connecté et déconnecté, deux MJ, acteur lié/synthétique, changement de scène, F5, plusieurs attaques/cibles, suppression combat, temps monde, annulé/échoué. Ne pas tester à l'aveugle sur des données de campagne.

## Critères avant publication

Syntaxe et suites pertinentes, gate maintenu, inventaire exact, archive avec manifest racine et chemins valides, aucune donnée privée ni test ou reload-core dans ZIP, version/URL cohérentes. Diff limité, revue permissions et conflits, docs mises à jour. Pour une modification fonctionnelle, release et ZIP confirmés après fusion autorisée ; si CI ou release échoue, conserver état et informer. Pour qualifier une fonction « validée en jeu », exiger observation réelle de l'installation cible et noter périmètre. Aucun succès de CI ne remplace ce critère.

## Candidat 1.53.26 — KI-024 (07/12/2026)

Le diagnostic MJ en 1.53.25 confirme l'éligibilité de l'armure et la collision DOM ; ce n'est pas une validation complète de BUG-001. La suite maintenue equipped-objects.test.cjs reçoit des cas passant par eoChoose et le callback DialogV2, avec une collection simulant la méthode item et namedItem. Aucun nouveau fichier de test, inventaire du gate inchangé. Simulation JS isolée du code réel : sélection refusée avant, réussie après ; fermeture/champ absent préservent la cible, choix vide l'annule. Suite Node complète, 66 suites, ZIP et Foundry du candidat non exécutés ; ne pas les déclarer réussis. Retest réel dans [EQUIPPED-OBJECTS](EQUIPPED-OBJECTS.md).
