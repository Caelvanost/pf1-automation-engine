# Architecture technique

Base auditable : v1.53.25, [module.json](../module.json), commit b06f58b. Ce document décrit l'organisation et les contrats observés, pas une réécriture proposée. Les signatures détaillées et guards sont dans les fichiers associés ; les APIs historiques peuvent diverger. Voir [INDEX](INDEX.md).

## Environnement et chargement

Module ES JavaScript sans bundler ni package.json, chargé par Foundry. 57 chemins esmodules, 58 scripts dans Git : `reload-core.js` est volontairement non chargé et exclu du paquet, conservé pour tests. `socket:true` dans le manifeste. Foundry minimum 13, vérifié 13.351 (métadonnée, non preuve de validation exhaustive), PF1 minimum/vérifié 11.11 ; nombreux guards exigent **exactement** la version 11.11. Recommandations non obligatoires du manifeste : lib-wrapper, pf1-skull-and-shackles, pf1-waters. PF1FR fournit reload séparément. FR/EN, templates HBS (approbations, centre MJ), icônes de conditions SVG. Sources et tests ne sont pas des données de monde.

```mermaid
flowchart TD
 A[Item et Action PF1 natifs] --> B[Hooks ActionUse / Script Calls]
 B --> C[Capture carte et provenance]
 C --> D[ChatMessage PF1]
 B --> E[Services génériques de jets]
 E --> D
 D --> F[Confirmation ou résultat natif vérifié]
 F --> G[MJ élu : plan, contrôle exact, reçu]
 G --> H[Dégâts / état / effet / caractéristique]
 H --> I[Actor / Item / ActiveEffect natifs]
 I --> J[Preuve avant-après et reçu final]
 J --> K[Événements et Script Calls autorisés]
 L[Temps monde / combat] --> M[Durées, échéances et nettoyage]
 M --> I
 N[Centre d'arbitrage MJ] --> G
```

Le cycle exact diffère selon service : le schéma synthétise les chemins contrôlés récents, pas chaque hook natif. `init` : settings et hooks ; hooks de registre PF1 pour conditions/types ; `ready` : API et restauration après migration, scans/échéances si autorisés. `generic-automation.js` attend `api.migration.whenReady()` avant restauration ; tous les services n'ont pas la même garde. Les hooks `updateActor/Item/ActiveEffect`, `combatTurnChange`, `updateCombat`, `updateWorldTime`, `canvasReady`, `updateUser` soutiennent la réconciliation. Aucun minuteur réel ne doit remplacer le temps du monde pour une durée PF1.

## Cartographie des scripts (tous les fichiers sous scripts/)

| Domaine | Fichiers et API/symboles | Rôle |
|---|---|---|
| Migration | [module-migration.js](../scripts/module-migration.js), `migration.whenReady/status` | Copie namespace historique de settings/flags/macros, préserve originaux et valeurs modernes. |
| Infrastructure | [generic-automation.js](../scripts/generic-automation.js), `generic.register/schedule/scheduleTurn/expireEffectAt/listEvents/listTimers/isLeader` ; [auto-discovery.js](../scripts/auto-discovery.js), `discovery` ; [bootstrap.js](../scripts/bootstrap.js), `bootstrap` | Abonnements et délais persistants, découverte et réinstallation des déclarations natives. |
| Sécurité | [script-approvals.js](../scripts/script-approvals.js), `saCheck/saFingerprint`, `scriptApprovals` | Approbations source exacte, Trusted Table limité, menu HBS. |
| Effets | [effect-manager.js](../scripts/effect-manager.js), ancien gestionnaire ; [effect-groups.js](../scripts/effect-groups.js), `effectGroups.applyGroup/stopGroup/extendGroup/approveTemplate`, ponts `_createTemplateOutcome/_createDynamicOutcome` ; [dynamic-effects.js](../scripts/dynamic-effects.js), `effects` ; [duration-manager.js](../scripts/duration-manager.js), `duration` | Copies natives Buff/AE, source/groupe, mécanique ItemChange, stacking, expiration et suppression exacte. |
| Cartes/actions | [item-default-action.js](../scripts/item-default-action.js), `defaultAction/actionOptions` ; [chat-actions.js](../scripts/chat-actions.js), `chatActions` ; [chat-action-bootstrap.js](../scripts/chat-action-bootstrap.js), `chatActionBootstrap` ; [action-results.js](../scripts/action-results.js), `actionResults` | Options par action, boutons persistants et autorisés, nouvelles sections Résultats, applications manuelles. |
| Résolution attaque | [attack-resolution.js](../scripts/attack-resolution.js), `attackResolution` ; [attack-events.js](../scripts/attack-events.js), `attackEvents` ; [attack-outcomes.js](../scripts/attack-outcomes.js), `attackOutcomes`, `aoReportControlledDamage` ; [damage-events.js](../scripts/damage-events.js), `damageEvents` | Comparaison au jet existant, événements touche, preuve de dégâts source native, suivi par scripts. |
| Sauvegardes | [save-context.js](../scripts/save-context.js), `saveContext` ; [save-overrides.js](../scripts/save-overrides.js), `saveOverrides` ; [save-outcomes.js](../scripts/save-outcomes.js), `saveOutcomes` | Liaison carte référence, jet natif, total effectif, conséquences typées et modèles. |
| Dégâts | [damage-resolution.js](../scripts/damage-resolution.js), `damageResolution`, `drOnApply/drCapture/drCardPlan/drPreviewCard/drApplyMixedCard` ; `abilityDamage/abilityPenalties/abilityThresholds` ; [native-damage-dialog.js](../scripts/native-damage-dialog.js), `nativeDamageDialog` | Ratio/instances, défense et matériau, exceptions, aperçu et application séparée ; caractéristiques via API. |
| Objets | [equipped-objects.js](../scripts/equipped-objects.js), `equippedObjects`, `eoSnapshot/eoInspect/eoRouteCard` | HUD, sélection locale exacte, durabilité native, reçus et événements dédiés. |
| Santé | [health-conditions.js](../scripts/health-conditions.js), `healthConditions` ; [conditions.js](../scripts/conditions.js), `conditions` ; [death-defeated-sync.js](../scripts/death-defeated-sync.js), `deathDefeated` | Source native d'état, probe de compatibilité, seuils/agonie, Mort ↔ défait, conditions indépendantes. |
| Santé avancée | [negative-levels.js](../scripts/negative-levels.js), `negativeLevels` ; [periodic-healing.js](../scripts/periodic-healing.js), `periodicHealing` ; [massive-damage.js](../scripts/massive-damage.js), `massiveDamage` | Comptage natif/sources, récupération, soins/régénération, option dégâts massifs, claims. |
| Saignement/repos | [bleed.js](../scripts/bleed.js), `bleed` ; [bleed-manual.js](../scripts/bleed-manual.js), `manualBleed` ; [bleed-display.js](../scripts/bleed-display.js), `bleedDisplay` ; [rest-automation.js](../scripts/rest-automation.js), `restRecovery` ; [rest-daily.js](../scripts/rest-daily.js), `restDaily` | Plus fort saignement HP, intervention native, affichage, récupération et Script Calls de repos. |
| Modificateurs/auras | [defense-modifiers.js](../scripts/defense-modifiers.js), `defenseModifiers` ; [proximity-auras.js](../scripts/proximity-auras.js), `proximityAuras` ; [passive-save-auras.js](../scripts/passive-save-auras.js), `conditionalSaveAuras` | Défenses conditionnelles par source, copies et lumière d'aura, bonus de JS sans écriture permanente. |
| Couverture | [cover-detection.js](../scripts/cover-detection.js), `coverDetection` ; [cover-3d-diagnostics.js](../scripts/cover-3d-diagnostics.js) ; [cover-mode.js](../scripts/cover-mode.js), `coverMode` ; [directional-cover.js](../scripts/directional-cover.js), `directionalCover` ; [cover-pf1-rules.js](../scripts/cover-pf1-rules.js) ; [cover-native-bridge.js](../scripts/cover-native-bridge.js), `coverNativeBridge` ; [cover-saves.js](../scripts/cover-saves.js), `coverSaves` ; [native-cover-provenance.js](../scripts/native-cover-provenance.js), `nativeCover` | Géométrie, interprétation PF1, provenance CA native et couverture Réflexes ; diagnostic 3D conservateur. |
| Position/portée | [range-automation.js](../scripts/range-automation.js), `range` ; [ranged-melee.js](../scripts/ranged-melee.js), `rangedMelee` ; [tactical-positioning.js](../scripts/tactical-positioning.js), `tacticalPositioning` ; [high-ground.js](../scripts/high-ground.js), `highGround` ; [melee-reach.js](../scripts/melee-reach.js), `meleeReach/actionRange` | Incréments, tir en mêlée, allonges, géométrie des cases, position élevée. |
| Eau/mouvement | [underwater-ranged.js](../scripts/underwater-ranged.js), `underwaterRanged` ; [underwater-melee.js](../scripts/underwater-melee.js), `underwaterMelee` ; [movement-status-sync.js](../scripts/movement-status-sync.js) | Dégâts/attaque sous eau, source d'immersion, synchronisation Vol/Nager et escalade/états. |
| Équipement/munitions | [ammunition-properties.js](../scripts/ammunition-properties.js), `ammunition`, flag `ammunitionProperties` ; [weapon-properties-ui.js](../scripts/weapon-properties-ui.js) ; [reload-adapter.js](../scripts/reload-adapter.js), `reloadDelegated/reload` ; [reload-core.js](../scripts/reload-core.js) historique | Bonus/propriétés munitions, arme improvisée, délégation de reload à PF1FR. |
| Arbitrage | [review-centre.js](../scripts/review-centre.js), `reviewCentre.snapshot/inspect/review/eventCatalog` | Vue non destructive de huit registres/profils, méthodes déléguées, pas de mutation directe des ressources. |

## Flux de preuves et points d'extension

`pf1CreateActionUse` et les hooks pré-jet servent aux modificateurs d'attaque (portée, couverture, tir en mêlée, munitions, etc.). `pf1PreDisplayActionUse` capture la provenance de dégâts et de résultats : les flags de carte ne sont pas des instructions exécutables. `pf1ApplyDamageTargetOptions` lie la carte et l'indice à l'application native ; `pf1ApplyDamage` garde et calcule les options ; `updateActor` confirme ressources. `attackOutcomes` émet `pf1aeVerifiedDamage` seulement après preuve, consommé par damageEvents et massiveDamage ; `pf1aeAttackResolution` alimente couverture et événements d'attaque. Les contrôles dépendent du chemin : consulter le code exact avant d'ajouter un hook.

`damageResolution.previewCard` vérifie carte réelle, instantané, instance et défense ; `previewObjectCard` ignore précision/NL/critique selon contrat et n'applique pas les défenses du porteur. `actionResults` délègue à `abilityDamage`, `conditions`, `effectGroups`, `damageResolution` ; les types d'affaiblissement réservés sont bloqués dans le chemin HP natif. `nativeDamageDialog` offre un chemin compagnon qui ferme l'instance native avant mutation ; pas de reprise implicite des ajustements saisis dans le formulaire natif. Régénération et objet passent par leurs services dédiés. `saveContext` vérifie `rollOptions.reference` ; `saveOverrides` ne relance pas le d20, calcule le total effectif ; `saveOutcomes` gère les conséquences liées. Les boutons Action Results actuels ne déduisent pas encore le succès/échec de ce service.

## Persistance et sécurité

Le namespace des settings/flags est `pf1-automation-engine`. On distingue : settings world pour coordination, flags Actor/Item/ChatMessage pour contexte et provenance, documents natifs pour effets réellement actifs, caches session (Map/WeakMap/WeakSet) non persistants. Les noms ci-dessous sont des points d'entrée et non un schéma stable global ; lire la validation dans le service.

| Setting/flag | Structure/rôle |
|---|---|
| eventRegistry, timerRegistry | Abonnements et échéances persistantes génériques |
| managedEffectGroups, effectTemplateApprovals, durationRegistry | Sessions de copies/approbations, échéances monde |
| bootstrapRegistry, autoApprovals, scriptFallbackApprovals | Déclarations restaurables, autorisations et empreintes exactes |
| saveOverrideRegistry, saveOverrideProcessed | Règles et déduplication de sauvegarde |
| damageDefenseExceptions | Exception exacte carte/index/Actor (borne 200) |
| abilityDamageReceipts | Opérations caractéristiques avec identifiant/confirmation |
| negativeLevelLedger | Records par Actor (baseline, sources, reçus, pending, autoSave, deathClaim) |
| periodicHealingProfiles, periodicHealingReceipts | Modes/taux, arbitrage, fenêtre de suppression et reçu de tour |
| bleedTurnReceipts | Reçu exact de tour, pending/applied/skipped, 5000 |
| equippedObjectDamageReceipts | Reçu Item/Actor/token, pending/applied/reviewed, 2000 |
| massiveDamageReceipts, massiveDamageExemptions | Claim jet/mort, exemption Actor, 5000 reçus |
| nativeDamagePreviewReceipts | Reçu de dégâts ordinaires du panneau, 2000 |
| actionResultReceipts, Item flag actionResults, ChatMessage flag actionResultsSnapshot | Reçu carte/index/Actor/canal ou ligne, 5000 ; config par Action ID et snapshot |
| namespaceMigrationVersion, legacyMacroBackups | Migration unique, copie conservant originaux |

Le centre couvre huit registres : bleed, periodicHealing (reçus et profils), negativeLevels, equippedObjects, massiveDamage, nativeDamageDialog, actionResults. Ce n'est pas un gestionnaire transactionnel global. Certains registres arrêtent à saturation, d'autres évacuent seulement les reçus terminés. Les écritures séquentielles et vérifications réduisent le risque, pas de garantie atomique distribuée. Un reçu final n'est pas une preuve de livraison de chaque notification.

Sécurité : `api.generic.isLeader()` choisit l'autorité active ; selon API, exécution locale propriétaire ou requête authentifiée et validée par MJ, jamais commande JavaScript transportée. `scriptApprovals` empreinte la source native et lie Actor/Item/Script ID, contrôle la liste Trusted Table explicitement autorisée. `fromUuid` doit correspondre exactement (y compris `Scene...Token...Actor`) ; éviter d'utiliser seulement actor.id. Séparer lecture de mutation, ne pas étendre les permissions d'une API interne. Les nouveaux réglages d'automatisation sont souvent opt-in, pas tous : vérifier leurs defaults.

## Dépendances et dette

[DEVELOPMENT](DEVELOPMENT.md) détaille installation/build. [KNOWN_ISSUES](KNOWN_ISSUES.md) inventorie limitations et points à retester. Le moteur générique des bonus déclaratifs (1.54) reste à créer ; défense et auras fournissent des briques mais ne constituent pas le remplacement intégral de Roll Bonuses. Aucun changement de structure source n'est requis pour la mémoire documentaire.

