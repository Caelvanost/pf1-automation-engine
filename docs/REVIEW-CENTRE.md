# Centre d'arbitrage MJ — PF1AE 1.53.23

## Utilisation

Dans Configuration des paramètres > Paramètres de module > PF1 Automation Engine > Centre d'arbitrage MJ. Menu réservé au MJ, aucune option d'activation nécessaire. Le centre n'active ni les défenses ni les services optionnels. Il affiche la capacité, la disponibilité des API et une vérification structurelle minimale de chaque registre. Ce n'est pas un validateur exhaustif de toutes les règles PF1, des documents ou des schémas internes.

Les sept registres historiques, plus le registre des résultats d'action en 1.53.24, restent dans leur format historique : aucun transfert vers une nouvelle collection, aucune réécriture automatique, aucune purge à l'ouverture. Une erreur de structure dans un registre n'empêche pas la consultation des autres. Une valeur « OK » signifie que le registre a franchi la vérification structurelle du centre et que le service expose l'autorité requise ; pas qu'un test Foundry réel a été effectué.

| Service | État consultable | Décision proposée |
|---|---|---|
| Saignement | pending | Acquitter sans rejeu |
| Soins périodiques | pending, review | Acquitter pending ; review manuel |
| Régénération | damageReview, fenêtre de suppression | Consultation ; décision manuelle avec periodicHealing.suppress |
| Niveaux négatifs | pending, autoSave, deathClaim | Commit/abort du reçu pending seulement |
| Équipement | pending | Acquitter sans rejeu |
| Dégâts massifs | review, rolling, death-pending | Acquitter sans rejeu |
| Dialogue natif | pending | Acquitter sans rejeu |
| Résultats d'action | pending | Acquitter sans rejeu |

Une fenêtre de suppression active ou un deathClaim n'est pas nécessairement une erreur : le centre les présente pour inspection. Les divergences non encore enregistrées et les documents supprimés ne font pas l'objet d'une réparation automatique. Les validations de chaque service restent déterminantes.

Cliquer « Inspecter » pour afficher le reçu et les valeurs natives actuelles, puis contrôler la fiche, le chat et l'historique du combat. Pour un reçu incertain, résoudre manuellement ce qui devait être résolu, puis acquitter. L'acquittement n'applique ni dégât, ni soin, ni jet, ni état. Pour les niveaux négatifs, **commit** confirme une écriture déjà constatée au compteur natif, **abort** confirme son absence ; le service propriétaire vérifie le compteur. Une autoSave interrompue doit être résolue avec les résultats disponibles ou manuellement via les procédures du service (pas de relance automatique). Un acteur ou objet manquant, une API désactivée ou non disponible rend l'action indisponible : ne pas activer un moteur uniquement pour vider un reçu sans avoir évalué les conséquences. Le centre ne change aucun paramètre de campagne.

## Contrat et concurrence

Les lectures sont accessibles aux MJ ; seules les décisions du MJ élu sous Foundry 13/PF1 11.11 sont acceptées. Le centre compare le reçu et l'instantané des ressources réellement inspectées, puis appelle l'API du service. Les méthodes existantes acceptent désormais un paramètre facultatif `expectedRecord` et le vérifient dans leur propre file/transaction. Les appels antérieurs sans ce paramètre restent compatibles. Cette vérification protège contre une décision portant sur un reçu devenu obsolète, mais ne constitue pas un verrou distribué des ressources natives : ne pas modifier simultanément le même Actor depuis une autre session.

Le registre de saignement conserve désormais ses reçus pending même à la limite de 5000. Seuls les reçus terminés peuvent être évincés ; si tous sont pending, aucune nouvelle application. Une nouvelle échéance du même Actor est bloquée jusqu'à acquittement de l'incertitude. Les autres registres conservent leurs propres politiques (capacités, éviction ou arrêt prudent). Aucune garantie globale de rejeu historique après éviction. Les reçus ne constituent pas une sauvegarde du monde.

La migration de l'ancien espace `pf1-combat-automation` préserve les valeurs du nouvel espace et les originaux. La disponibilité de `WorldSettings.getItem` est vérifiée d'après l'[API Foundry 13](https://foundryvtt.com/api/v13/classes/foundry.documents.collections.WorldSettings.html). Si le stockage n'est pas accessible, la migration ne doit pas être déclarée réussie. Le statut expose la dernière erreur de la session ; une migration déjà terminée n'est pas relancée. Le centre ne change pas la version de migration et ne répare pas les données historiques.

## API MJ

`const api = game.modules.get("pf1-automation-engine").api;`

- `api.reviewCentre.snapshot()` : rapport structurel en lecture seule, tableau services et rows (copies des données), statut migration. Aucun scan exhaustif de tous les acteurs.
- `await api.reviewCentre.inspect({service,recordId})` : reçu exact, valeurs natives actuelles et disponibilité.
- `await api.reviewCentre.review({service,recordId,decision,expectedRecord,expectedLive,adjudicated:true})` : décision explicite portant sur le reçu et l'instantané inspectés. Ne jamais automatiser le choix à partir du seul état pending.
- `api.reviewCentre.eventCatalog()` : noms d'événements et de Script Calls, portée (attaquant, acteur affecté, objet source, hook), mécanisme de découverte si applicable. La liste décrit les abonnements de ce périmètre, pas tous les événements natifs PF1.

Exemple de lecture uniquement :

```js
const api = game.modules.get("pf1-automation-engine").api;
const rapport = api.reviewCentre.snapshot();
if (!rapport.supported) {
  ui.notifications.warn(rapport.reason);
  return;
}
console.table(rapport.services);
console.table(rapport.rows.map(({ record, ...row }) => row));
```

## Script Calls de dégâts massifs

Dans **Après Utilisation**, sur un objet appartenant à la créature qui a subi le jet :

- `PF1AE:massiveDamage:saved` : Vigueur réussie et reçu enregistré.
- `PF1AE:massiveDamage:death` : Mort native confirmée et reçu enregistré.

Les événements required et review sont des hooks uniquement, pas des noms d'abonnement. Les scripts sont des notifications : le jet et Mort sont déjà résolus, ils ne doivent pas les appliquer de nouveau. Exécution par le MJ élu, avec approbation native obligatoire pour un Actor ou Item possédé par un joueur. Les deux nouveaux noms ne sont pas ajoutés à la liste de dérogations Trusted Table Mode ; les approbations individuelles existantes restent utilisables. Le service revendique la livraison en persistant `scriptDispatch.state="claimed"` avant les scripts, puis les exécute hors de sa file. Aucun rattrapage automatique après un crash et aucune garantie de livraison exactement une fois. Le reçu n'est pas une preuve d'exécution de chaque script.

Script Call complet, nom `PF1AE:massiveDamage:saved` :

```js
if (event.type !== "massiveDamage:saved") return;
console.log("Jet de Vigueur contre les dégâts massifs réussi", {
  actorUuid: event.targetActorUuid,
  damage: event.damage,
  threshold: event.threshold,
  dc: event.dc,
  roll: event.roll
});
```

## Index des API et des guides

Les API ci-dessous sont celles du moteur existant ; consulter leur contrat détaillé plutôt que supposer des méthodes homogènes. La disponibilité et les permissions diffèrent selon le service. Les chemins de mutation ne deviennent pas accessibles aux joueurs par l'ouverture du centre.

| Périmètre | API principale | Guide |
|---|---|---|
| Dégâts et défenses | damageResolution | [DAMAGE-RESOLUTION](DAMAGE-RESOLUTION.md) |
| Caractéristiques | abilityDamage, abilityPenalties, abilityThresholds | [ABILITY-SCRIPT-RECIPES](ABILITY-SCRIPT-RECIPES.md), [DAMAGE-RESOLUTION](DAMAGE-RESOLUTION.md) |
| Santé, conditions | healthConditions, conditions | [HEALTH-CONDITIONS](HEALTH-CONDITIONS.md), [CONDITIONS](CONDITIONS.md) |
| Niveaux négatifs | negativeLevels | [NEGATIVE-LEVELS](NEGATIVE-LEVELS.md) |
| Soins et régénération | periodicHealing | [PERIODIC-HEALING](PERIODIC-HEALING.md) |
| Saignement | bleed | [BLEED](BLEED.md) |
| Équipement | equippedObjects | [EQUIPPED-OBJECTS](EQUIPPED-OBJECTS.md) |
| Dégâts massifs | massiveDamage | [MASSIVE-DAMAGE](MASSIVE-DAMAGE.md) |
| Dialogue natif | nativeDamageDialog | [NATIVE-DAMAGE-DIALOG](NATIVE-DAMAGE-DIALOG.md) |
| Résultats d'action | actionResults | [ACTION-RESULTS](ACTION-RESULTS.md) |
| Attaques et événements | attackEvents, attackOutcomes, damageEvents | [ATTACK-EVENTS](ATTACK-EVENTS.md), [ATTACK-OUTCOMES](ATTACK-OUTCOMES.md), [DAMAGE-EVENTS](DAMAGE-EVENTS.md) |
| Sauvegardes et repos | saveOutcomes, restDaily | [SAVE-OUTCOMES](SAVE-OUTCOMES.md), [PF1-NATIVE-REST](PF1-NATIVE-REST.md) |
| Approbations | scriptApprovals | [SCRIPT-FALLBACK-APPROVALS](SCRIPT-FALLBACK-APPROVALS.md) |
| Auras | proximityAuras, conditionalSaveAuras | [proximity-auras](proximity-auras.md), [passive-save-auras](passive-save-auras.md) |
| Général | generic, migration, bootstrap | [TECHNICAL-GUIDE](TECHNICAL-GUIDE.md), [BOOTSTRAP](BOOTSTRAP.md) |

## Validation en jeu

| ID | Scénario |
|---|---|
| RC01 | Menu MJ en français/anglais, aucun reçu : aucune écriture à l'ouverture. |
| RC02 | Un reçu pending de chaque service ; vérifier UUID synthétiques, PV/solidité et compteur. |
| RC03 | Modifier le reçu ou les ressources après inspection : refus de décision périmée. |
| RC04 | Acquittement après interruption/F5 : pas de nouvelle application. |
| RC05 | Niveaux négatifs : commit/abort selon compteur, autoSave et fenêtres en lecture seule. |
| RC06 | Deux MJ et un joueur : seule l'autorité élue décide ; aucune mutation par le centre sur client joueur. |
| RC07 | Service désactivé, document manquant, registre corrompu : consultation sans réparation automatique. |
| RC08 | Saignement : pending empêche la prochaine échéance de cet Actor, autres Actors inchangés. |
| RC09 | Dégâts massifs sauvés/mort : Script Calls de l'Actor affecté, approbation et absence de doublon après F5. |
| RC10 | Monde ancien avec registres déjà existants : aucune suppression, erreur de migration visible. |

Les tests de régression sont des simulations Node. Le rendu réel, les données natives et la concurrence multijoueur restent à valider. Les variantes et arbitrages non automatisés documentés dans les guides précédents ne sont pas supprimés de la roadmap.
