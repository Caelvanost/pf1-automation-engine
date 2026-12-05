# Caractéristiques par scripts — PF1AE v1.52.21

> **Mise à jour de lecture (1.53.24+) :** le retrait du registre historique décrit ci-dessous a été partiellement remplacé à la demande du MJ. Les six types d'affaiblissement sont rétablis dans les instances natives, avec boutons séparés et option Action Results. Les autres opérations restent via API. Consulter [ACTION-RESULTS](ACTION-RESULTS.md) et [DECISIONS](DECISIONS.md) ADR-009/015 avant d'appliquer les recettes.

Foundry VTT 13, PF1 11.11. Activer les automatisations génériques et le calcul automatique des défenses ; désactiver Automate Damage. Depuis la v1.53.4, le registre et le réglage de compatibilité historique sont supprimés. Les caractéristiques se gèrent exclusivement via les API de scripts.

**Sécurité et règles.** Les scripts ci-dessous ne prouvent pas une touche, une sauvegarde ratée ou une résistance à la magie franchie. Le MJ confirme l'issue avant d'appliquer. `abilityDamage.apply` exige la propriété de la cible ou un MJ ; `abilityPenalties.apply` exige le MJ actif élu et le gestionnaire de durée. Aucun script joueur n'obtient de droits MJ. Utiliser un identifiant stable par événement et effet (même identifiant et même montant en cas de réexécution). Les reçus sont bornés ; un jet répété avec un nouvel identifiant est une nouvelle application. Les macros ci-dessous sont des exemples MJ, pas des automatismes de joueur ni des scripts à appeler au seul lancement de l'action.

## 1. Affaiblissement ou diminution — macro MJ après résolution

Sélectionner un seul token cible, renseigner l'identifiant de la carte, l'index de frappe et le montant déjà déterminé. Ne jamais relancer les dés sur un rejeu.

~~~js
const engine = game.modules.get("pf1-automation-engine")?.api;
if (!game.user.isGM || !engine?.abilityDamage?.isAvailable()) {
  throw Error("Moteur de caractéristiques indisponible ou droits MJ requis.");
}
const tokens = canvas.tokens.controlled;
if (tokens.length !== 1 || !tokens[0].actor) throw Error("Sélectionner une cible.");
const target = tokens[0].actor;
const messageId = "REMPLACER_PAR_ID_CARTE";
const attackIndex = 0;
const amount = 2; // valeur déjà évaluée, après JdS si applicable
const ability = "con"; // str, dex, con, int, wis, cha
const kind = "damage"; // damage = affaiblissement, drain = diminution
if (!game.messages.get(messageId)) throw Error("Carte source introuvable.");
const requestId = "script:" + messageId + ":" + attackIndex + ":loss";
const operations = [{ability, kind, operation: "inflict", amount}];
const preview = engine.abilityDamage.preview({actor: target, operations});
if (!preview.supported) throw Error(preview.reason);
if (!await foundry.applications.api.DialogV2.confirm({
  window: {title: "Confirmer la perte de caractéristique"},
  content: "<p>Confirmer la touche, le JdS, la RM et la cible selon le sort.</p>",
  rejectClose: false
})) return;
const result = await engine.abilityDamage.apply({actor: target, operations, requestId});
if (!result.supported) throw Error(result.reason);
console.log(result);
~~~

Utiliser un suffixe différent pour deux effets véritablement indépendants. Pour plusieurs caractéristiques d'un même effet, fournir toutes les opérations en un seul appel. En cas d'échec non confirmé, inspecter l'acteur et le reçu avant toute nouvelle intervention.

## 2. Restauration — macro MJ

La restauration ne réinitialise pas automatiquement les pénalités, niveaux négatifs ni les autres caractéristiques. Pour une restauration complète d'un type autorisé, utiliser un montant saturant stable, pas la perte actuelle. La cible morte doit être traitée par le MJ selon le sort.

~~~js
const engine = game.modules.get("pf1-automation-engine")?.api;
if (!game.user.isGM || !engine?.abilityDamage?.isAvailable()) throw Error("Moteur indisponible.");
const tokens = canvas.tokens.controlled;
if (tokens.length !== 1 || !tokens[0].actor) throw Error("Sélectionner une cible.");
const target = tokens[0].actor;
if (target.statuses?.has("dead")) throw Error("La restauration ne ressuscite pas.");
const messageId = "REMPLACER_PAR_ID_CARTE";
if (!game.messages.get(messageId)) throw Error("Carte source introuvable.");
const operations = [{ability: "str", kind: "damage", operation: "restore", amount: 3}];
const preview = engine.abilityDamage.preview({actor: target, operations});
if (!preview.supported) throw Error(preview.reason);
if (!await foundry.applications.api.DialogV2.confirm({
  window: {title: "Confirmer la restauration"},
  content: "<p>Confirmer le sort, sa cible et les pertes éligibles.</p>",
  rejectClose: false
})) return;
const result = await engine.abilityDamage.apply({
  actor: target, operations, requestId: "script:" + messageId + ":restore"
});
if (!result.supported) throw Error(result.reason);
console.log(result);
~~~

## 3. Rayon affaiblissant — pénalité temporaire

Le sort est une attaque de contact à distance, Vigueur moitié, RM oui. La formule est `1d6+min(5,floor(NLS/2))`, durée une minute par NLS, non-cumul avec lui-même. Ne pas utiliser une instance de dégâts. La macro ci-dessous prend le montant final déjà évalué, après sauvegarde, et le NLS vérifié. Chaque rayon a un identifiant indépendant et le même stackKey. Le moteur gère le minuteur et le maximum des occurrences. Le seuil de Force 1 reste conservateur : une pénalité susceptible de l'atteindre peut être refusée pour arbitrage ; aucun écrasement forcé du champ natif. Une dissipation confirmée appelle `abilityPenalties.remove({actor:target,id})` pour la seule occurrence.

~~~js
const engine = game.modules.get("pf1-automation-engine")?.api;
if (!game.user.isGM || !engine?.abilityPenalties?.isAvailable()) throw Error("Moteur de pénalités indisponible.");
const tokens = canvas.tokens.controlled;
if (tokens.length !== 1 || !tokens[0].actor) throw Error("Sélectionner une cible.");
const target = tokens[0].actor;
const messageId = "REMPLACER_PAR_ID_CARTE";
if (!game.messages.get(messageId)) throw Error("Carte source introuvable.");
const casterLevel = 5;
const amount = 4; // pénalité effectivement retenue après JdS et contrôle de Force
const data = {
  actor: target,
  id: "ray:" + messageId + ":0",
  sourceKey: "ray-of-enfeeblement",
  stackKey: "ray-of-enfeeblement",
  ability: "str",
  amount,
  duration: {value: casterLevel, unit: "minutes"}
};
if (amount === 0) return;
const preview = engine.abilityPenalties.preview(data);
if (!preview.supported) throw Error(preview.reason);
if (!await foundry.applications.api.DialogV2.confirm({
  window: {title: "Confirmer le rayon affaiblissant"},
  content: "<p>Confirmer la touche, la RM et le résultat de Vigueur.</p>",
  rejectClose: false
})) return;
const result = await engine.abilityPenalties.apply(data);
if (!result.supported) throw Error(result.reason);
console.log(result);
~~~

Cette pénalité gérée par source et minuteur n'est pas encore un ActiveEffect affiché sur le token. Le champ natif et la liste des sources font foi. Ne pas ajouter en parallèle un buff qui appliquerait le même malus.

## 4. Script Call après dégâts vérifiés

Dans **Après utilisation**, nom exact `PF1AE:damage:applied`. Le script peut être installé sur un objet source, mais l'événement est aussi envoyé aux autres abonnés du même acteur ; vérifier explicitement l'Item et l'Action. Ce signal confirme une perte effective de PV normaux, pas toute touche. Il ne fonctionne donc pas pour une ombre qui n'inflige que des pertes de caractéristiques. Il s'exécute sur le propriétaire joueur connecté ou le MJ selon les règles de Damage Events ; il ne transfère aucun privilège. Exemple volontairement limité à un MJ qui exécute le Script Call et confirme l'effet, pour une capacité qui inflige 1 point d'affaiblissement supplémentaire.

~~~js
if (typeof event !== "undefined" && event?.type === "damage:applied") {
  if (!game.user.isGM) {
    ui.notifications.warn("PF1AE : application de cette perte réservée au MJ.");
    return;
  }
  if (event.itemUuid !== item.uuid || event.actionId !== "REMPLACER_ACTION_ID") return;
  const target = await fromUuid(event.targetActorUuid);
  if (target?.documentName !== "Actor") return;
  const engine = game.modules.get("pf1-automation-engine")?.api;
  if (!engine?.abilityDamage?.isAvailable()) throw Error("Moteur indisponible.");
  const operations = [{ability: "str", kind: "damage", operation: "inflict", amount: 1}];
  if (!await foundry.applications.api.DialogV2.confirm({
    window: {title: "Appliquer l'affaiblissement supplémentaire ?"},
    content: "<p>Confirmer toutes les conditions de la capacité.</p>",
    rejectClose: false
  })) return;
  const result = await engine.abilityDamage.apply({
    actor: target, operations, requestId: "rider:" + event.eventId
  });
  if (!result.supported) throw Error(result.reason);
}
~~~

Pour un poison, préférer une action séparée à JdS. Le déclencheur d'action de suivi `attackOutcomes` existe déjà après dégâts PV vérifiés ; voir [ATTACK-OUTCOMES](ATTACK-OUTCOMES.md). Il ne prouve pas une touche sans perte de PV.

## 5. Pont de sauvegarde vérifiée — notification locale MJ

Le hook `pf1aeVerifiedSave` informe les scripts locaux de confiance sur le MJ élu, après le service de sauvegarde existant, pour les sauvegardes natives corrélées à la carte. Pas de relance, pas de notification sur rejeu. L'événement contient `saveMessageId, sourceMessageId, sourceItemUuid, sourceActionId, targetActorUuid, saveType, saveDC, normalTotal, effectiveTotal`. Il ne décide pas du succès réglementaire (1/20 naturel, exceptions, effets partiels). Pas de script joueur automatiquement exécuté sur le MJ, ni de listener persistant à travers F5. Exemple de macro MJ installant une observation de diagnostic locale pour un seul objet/action :

~~~js
if (!game.user.isGM) throw Error("Réservé au MJ.");
const key = "__pf1aeAbilitySaveRecipeHook";
if (globalThis[key] != null) Hooks.off("pf1aeVerifiedSave", globalThis[key]);
const sourceItemUuid = "REMPLACER_UUID_ITEM";
const sourceActionId = "REMPLACER_ACTION_ID";
globalThis[key] = Hooks.on("pf1aeVerifiedSave", event => {
  if (event.sourceItemUuid !== sourceItemUuid || event.sourceActionId !== sourceActionId) return;
  console.log("[PF1AE] JdS corrélé :", event);
  // Le MJ peut maintenant appliquer une perte ou une pénalité via les
  // recettes ci-dessus, avec un identifiant dérivé de saveMessageId.
});
~~~

Pour retirer ce listener :
~~~js
if (globalThis.__pf1aeAbilitySaveRecipeHook != null) {
  Hooks.off("pf1aeVerifiedSave", globalThis.__pf1aeAbilitySaveRecipeHook);
  delete globalThis.__pf1aeAbilitySaveRecipeHook;
}
~~~

Ce pont est une notification, pas une autorisation d'écriture. Les règles déclaratives existantes de `saveOutcomes` restent disponibles pour les effets sur échec. La résolution automatique des deux issues d'un sort, des touches sans PV, de la RM et de la fréquence des poisons reste à développer et à valider dans Foundry. Ne pas cumuler un script de perte avec une ancienne instance native pour le même effet.
