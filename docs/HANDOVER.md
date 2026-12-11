# Passation — commencer ici après AGENTS.md et STATUS.md

Date : 11/12/2026. Référence fonctionnelle publiée 1.53.26 / `5ebcb60`, PR #192 et gates réussis. Dernière installation attestée 1.53.25, Foundry 13.351/PF1 11.11 ; état actuel inconnu. Nouvelle roadmap convergence NAS 3.0.2, [STATUS](STATUS.md), [ROADMAP](ROADMAP.md). Aucune fonctionnalité nouvelle dans cette révision documentaire. La publication fonctionnelle est autorisée par défaut depuis le 07/12, sauf consigne contraire (AGENTS).

## Début de reprise

1. Lire [AGENTS](../AGENTS.md), [STATUS](STATUS.md), ce fichier, [INDEX](INDEX.md). Puis `git status --short --branch`, `git diff`, `git diff --cached`, `git log -5 --oneline` ; si GitHub seulement, vérifier main/branches/PR/tags et annoncer état local inconnu.
2. Lire [REQUIREMENTS](REQUIREMENTS.md), [DECISIONS](DECISIONS.md), [MEMORY](MEMORY.md), [ROADMAP](ROADMAP.md) ; ne pas supposer que le numéro de version prévu autrefois est libre. Les anciens README/roadmap détaillés sont conservés comme historique ; les nouvelles pages sont l'entrée courante.
3. Vérifier la tâche et l'autorisation de publier. Préserver tous les travaux locaux, ne pas reset/force-push, ne pas importer .codex. La version fonctionnelle précédente a un ZIP et CI confirmés ; aucun bump nécessaire pour cette réorganisation.

## Contexte indispensable

PF1AE est un moteur générique Pathfinder 1e/Foundry 13/PF1 11.11. Le MJ veut remplacer les modules d'automatisation redondants, pas créer une collection de dons codés. Le système natif reste source des jets, ressources et documents. Les Script Calls des objets sont Utilisation (attacks), Après Utilisation, Basculer (state) ; toujours livrer le script complet modifié. Français/anglais, UI native discrète, exact Actor/Item/Action/ChatMessage, MJ élu, approbations, aucun code socket arbitraire, reçu durable et pas de replay. [ARCHITECTURE](ARCHITECTURE.md) cartographie tout le runtime.

## Dernier état et prochaines actions concrètes

**Priorité 1 : KI-024 puis BUG-001**. Sur 1.53.25, armure désormais visible mais sélection refusée : collision DOM confirmée. La 1.53.26 publiée corrige le callback ; les deux gates CI sont réussis, retest réel non confirmé. Retester sélection, fermeture, annulation, puis dégâts et persistance. Sur un monde de test sauvegardé, PF1AE 1.53.26, Foundry 13/PF1 11.11 ; désactiver les moteurs concurrents appropriés et activer les réglages nécessaires. Sélectionner un token portant une armure intacte 35 PV/solidité 10. Clic droit/HUD « Cibler un objet équipé ». Contrôler le diagnostic :

```js
const api = game.modules.get("pf1-automation-engine").api;
const actor = canvas.tokens.controlled[0]?.actor;
if (!actor) { ui.notifications.warn("Sélectionner un token."); return; }
console.table(api.equippedObjects.inspect(actor));
```

Arme non adamantium, attaque tranchante 15, choisir l'armure et appliquer depuis carte : attendu 30 PV et offset source −5, porteur inchangé ; recharger et contrôler. Ne pas faire ces essais sur un personnage de campagne sans sauvegarde. Le diagnostic d'origine est confirmé, **le nouveau scénario réel n'est pas encore confirmé**. Lire [EQUIPPED-OBJECTS](EQUIPPED-OBJECTS.md), [KNOWN_ISSUES](KNOWN_ISSUES.md).

**Priorité 2 : AR**. Lire [ACTION-RESULTS](ACTION-RESULTS.md). Activer actionResultsEnabled, automatisations génériques et défenses automatiques, recharger ; vérifier six types, sections et carte mixte. Console `api.actionResults.diagnostic()` pour registre/rendu. Essayer un état non suivi par piste et un modèle approuvé. Vérifier carte de sauvegarde sans attaque et double clic/F5. Le déclencheur reste indicatif et application manuelle. Si le DOM/contrat natif est absent, obtenir le fichier exact PF1 11.11 ou diagnostic expurgé, ne pas coder au hasard.

**Priorité 3 : extensions**. Après retests, l'ergonomie des résultats (drag-drop, formules, permanent, multicible, styles natifs) puis pistes et sauvegardes. Numéro à choisir après vérification des releases ; 1.53.25 déjà utilisé. Les autres opérations restent API, pas de restauration de tout le registre sans demande. Audit de coexistence NAS 3.0.2 en priorité avant extension : ID, réglages, hooks/wrappers, registres et flags ; puis buffs/résultats/dégâts, moteur de bonus, états, métamagie, grimoires et suivi des actions selon ROADMAP. Pas de promesse de remplacement complet sans validation réelle. [ROADMAP](ROADMAP.md).

## Pièges prioritaires

- Valeurs source omises par défaut ≠ zéro universel ; BUG-001. Ne pas recalculer la solidité magique, ni les PV après energyDrain.
- Ne pas appeler ActorPF.applyDamage via nouvelle surcharge non configurable ni déduire type/provenance d'une baisse PV. Les voies de carte possèdent un ordre de garde (affaire réservée, objet, régénération, mixte).
- Un reçu pending signifie que l'écriture *peut* avoir eu lieu. Consulter le centre MJ et l'API propriétaire ; aucun replay ou purge automatique. Pas de verrou distribué, pas de rattrapage de jets.
- Les tests Node sont des simulations. Les 66 maintenus passent pour la release 1.53.25, sept historiques sont hors gate. Les chiffres A–K sont datés, pas une validation complète. [TESTING](TESTING.md).
- Ne pas construire de ZIP à partir d'un répertoire avec .codex, données de monde ou fichiers sensibles non suivis ; le build ignore seulement certaines catégories. Checkout propre obligatoire.

## Connaissances non disponibles / à transmettre si retrouvées

Mémoire locale Codex, modifications non commités, historique intégral des chats, PDF de validation original et résultats récents, code exact PF1 installé, modules réellement actifs/versionnés, données de campagne : non accessibles à cette session. Demander uniquement les éléments nécessaires et expurgés lors d'un blocage réel ; ne jamais stocker de compte, token ou contenu personnel. Les autres dépôts ne sont pas audités ici.

## Fin de reprise

Mettre à jour STATUS/HANDOVER, puis MEMORY/DECISIONS/KNOWN_ISSUES/ROADMAP/REQUIREMENTS/ARCHITECTURE selon changements, CHANGELOG et guides. Exécuter tests pertinents, inspecter diff et état du ZIP/release si autorisé ; signaler tout blocage. Cette passation est à réviser, pas à accumuler sous forme de journal : l'historique durable va dans MEMORY/DECISIONS/CHANGELOG.

