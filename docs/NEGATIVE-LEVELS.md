# Niveaux négatifs — PF1AE 1.53.15
 
## Contrat natif audité

Sources publiques du tag **v11.11** de PF1 : 
- [base-character.mjs](https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/raw/v11.11/module/documents/actor/abstract/base-character.mjs) : compteur et retour visuel ; malus d'attaque (l. 491), DMD (534), sauvegardes (611), compétences (770), PV/vigueur (882) ; traits préparés (1133).
- [actor-pf.mjs](https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/raw/v11.11/module/documents/actor/actor-pf.mjs) : réduction du niveau de lanceur (748), PV actuels = maximum + offset (1330), normalisation du compteur (2086), tests de caractéristique (3131), niveaux de classes dans les données de jet (4431).
- [config.mjs](https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/raw/v11.11/module/config.mjs) : identifiant natif d'immunité `energyDrain` (2361).

Le seul champ numérique Actor écrit est `system.attributes.energyDrain`. Aucun changement direct des PV, dégâts de PV, buff de malus, perte de DV/niveau de classe ni nouveau type de dégâts. Les comportements finaux (dont BMO, initiative, variantes de santé, seuil létal) doivent être vérifiés en jeu ; les tests simulés ne prouvent pas ces calculs.

Règles : [niveaux négatifs](https://legacy.aonprd.com/coreRulebook/glossary.html), [absorption d'énergie](https://legacy.aonprd.com/bestiary/universalMonsterRules.html), [restauration](https://legacy.aonprd.com/coreRulebook/spells/restoration.html). Les récupérations différentes sont exprimées en paramètres, jamais déduites du nom d'un sort.

## API et permissions

`game.modules.get("pf1-automation-engine").api.negativeLevels` ; réservée au MJ élu (automatisations génériques et défenses automatiques actives, Automate Damage inactif). Pas de requête joueur ni de traitement automatique du chat, des repos ou des objets. Le réglage opt-in décrit ci-dessous observe l'horloge. Le MJ confirme préalablement l'application, les protections particulières, le nombre de niveaux et le DD. Les immunités explicites natives et les types artificiel/mort-vivant bloquent l'ajout ; les traits libres/incomplets imposent un arbitrage. `ignoreImmunity: true` uniquement après arbitrage explicite du MJ, notamment pour des effets qui ne sont pas de l'absorption d'énergie.

| Méthode | Contrat |
|---|---|
| `inspect(actor)` | Compteur natif, DV, seuil létal, sources, niveaux non classés, échéances et éventuel reçu incertain. Ne modifie rien. |
| `apply({actor,id,source,amount,mode,durationSeconds?,dc?,ignoreImmunity?,adjudicated:true})` | Ajoute une source ; l'identifiant stable et unique permet de ne jamais appliquer deux fois le même octroi. |
| `expire({actor,id,operationId,dueAt,adjudicated:true})` | Retire les niveaux temporaires d'une source à expiration. |
| `resolveSave({actor,id,operationId,dueAt,results,adjudicated:true})` | Un booléen par niveau temporaire ; true = réussite, false = échec. Aucun jet nouveau. |
| `restore({actor,id,operationId,temporary?,permanent?,adjudicated:true})` | Retire un nombre exact de niveaux d'une source. |
| `review({actor,decision,adjudicated:true})` | commit/abort selon le compteur natif constaté ; rebase pour reclasser la différence comme niveaux préexistants/non suivis. |

Modes : `permanent` (pas d'échéance), `expire` (durée explicite en secondes), `save-permanent` (échecs convertis en permanents), `save-repeat` (échecs restant temporaires, prochain jet 24 h après la résolution). Les deux modes de sauvegarde exigent un DD et ont une première échéance à 86400 s par défaut. Le MJ choisit le mode correct en fonction de la source. Une échéance est un temps du monde Foundry, pas le temps réel ; aucune avance d'horloge par PF1AE ; échéances automatisées seulement si le réglage opt-in est actif.

Exemple de macro MJ (un token sélectionné, une nouvelle occurrence) :

```js
const actor = canvas.tokens.controlled[0]?.actor;
if (!actor || canvas.tokens.controlled.length !== 1) {
  ui.notifications.warn("Sélectionnez un seul token.");
  return;
}
const api = game.modules.get("pf1-automation-engine").api.negativeLevels;
const result = await api.apply({
  actor,
  id: foundry.utils.randomID(),
  source: "Source arbitrée par le MJ",
  amount: 2,
  mode: "save-permanent",
  dc: 17,
  adjudicated: true
});
console.log(result);
```

Pour un Script Call rejouable, utiliser un identifiant déterministe de l'occurrence (carte/attaque/cible) au lieu d'un nouvel ID à chaque appel. `source` est une identité/description de provenance déclarée par le MJ, non une autorisation conférée à un objet joueur.

## Cohérence et limites

Le registre est un réglage de monde GM-writable, indexé par UUID Actor exact (tokens liés et synthétiques séparés). Les niveaux déjà présents restent non classés ; aucun choix implicite de restauration ni conversion en permanents. Les identifiants d'opération restent conservés même après récupération. Limites : 500 Actors, 128 sources et 512 reçus par Actor ; aucun effacement automatique des reçus. Une future migration/archivage explicite est nécessaire si ces limites sont atteintes.

Avant un changement numérique : persister un reçu d'écriture (ancien et nouveau total), relire l'Actor, écrire le compteur natif, vérifier le résultat puis valider le registre. En cas d'incertitude, aucun nouveau changement jusqu'à révision explicite. Pas d'atomicité distribuée ni compare-and-swap natif : ne pas éditer simultanément le compteur à la main. Si une édition extérieure change le compteur, les opérations sont bloquées ; `rebase` ne supprime jamais les niveaux suivis et refuse un compteur inférieur à ceux-ci. Si la modification extérieure a changé la provenance plutôt que le total, le MJ doit la détecter : le compteur seul ne peut pas révéler une répartition différente. Une interruption après écriture doit être revue, jamais rejouée automatiquement.

`deathReview` indique le seuil total >= DV si le statut Mort est absent. Sans opt-in, une notification rappelle la règle ; avec opt-in, PF1AE utilise `actor.setCondition("dead", {overlay:true})` et le service `deathDefeated`. Aucun retrait automatique de Mort ; la résurrection reste une décision distincte. Un échec de pose de Mort pour un même total/DV ne déclenche pas de tentative en boucle : vérifier `deathClaim` et arbitrer manuellement. Les seuils de dégâts/états du module ne sont pas remplacés.

## Automatisation opt-in (1.53.15)

Activer « Automatiser les niveaux négatifs suivis (expérimental) » en plus des défenses automatiques. Le service ne traite que les UUID présents dans le registre. Il observe `updateWorldTime`, le chargement, les changements de MJ, les compteurs/DV et les classes ; `await api.reconcile()` force une réconciliation sur le MJ élu. `api.automationEnabled()` donne l'état effectif. Aucun traitement automatique si désactivé.

- À échéance, expiration des sources à durée fixe en premier, puis sauvegardes par échéance et ID. Tous les jets d'une même source utilisent le même compteur natif ; l'agrégat change seulement à la fin de la série. Les autres sources bénéficient des modifications déjà traitées. C'est une convention de traitement explicite ; arbitrer manuellement si nécessaire.
- Source [ActorPF.rollSavingThrow](https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/raw/v11.11/module/documents/actor/actor-pf.mjs) l. 3011–3075 : `fort`, `skipDialog:true`, DD d'origine, `gmroll`. Le retour doit être une ChatMessage native avec sujet Vigueur, un jet évalué et un naturel vérifiable. 1 naturel = échec, 20 = réussite. Aucun nouveau calcul de bonus. Les modificateurs exigeant un dialogue/une décision du joueur restent à arbitrer en mode manuel.
- Le registre conserve `autoSave` avant le premier jet et après chaque résultat vérifié. Au rechargement, une tentative incomplète (ou même complète mais non appliquée) ne relance aucun dé. Examiner les cartes et `inspect(actor).autoSave`, puis appeler `resolveSave` avec un nouvel ID manuel et un résultat par niveau. Si un reçu d'écriture du compteur est présent, régler d'abord `review` commit/abort. Aucun autre changement de sources n'est autorisé tant que le lot est réclamé. Les IDs `auto:` sont réservés au moteur.
- Les sauvegardes ne sont pas lancées pour les créatures mortes ou au seuil létal. Les expirations fixes peuvent retirer leurs niveaux sans retirer Mort. Un saut de plusieurs jours ne crée qu'un lot de sauvegardes par source arrivée à échéance, puis, en mode répété, +24 h à partir du traitement (pas de jets rétroactifs sur des statistiques inconnues). Le compteur externe divergent est bloquant ; les protections suppressives et les durées en rounds sans avance du temps du monde ne sont pas couvertes.
- Limite : 20 sauvegardes automatiques par source ; au-delà, arbitrage manuel. Les jets sont envoyés en mode MJ, y compris pour les PJ, pour éviter de révéler des informations cachées. L'intégration en jeu reste à vérifier.

## Validation réelle requise

| ID | Configuration et résultat attendu |
|---|---|
| NV01 | Acteur 6 DV, compteur 0, PV actuels/max 30/40. Ajouter 1 niveau : compteur 1, PV 25/35, modificateurs natifs -1. |
| NV02 | Deuxième niveau distinct : 2 au total, pas de double application de PV. Vérifier attaques, BMO/DMD, sauvegardes, compétences, tests, niveau de lanceur, emplacements inchangés. |
| NV03 | Rejouer le même ID ; aucun changement. Rejouer avec autre montant : conflit. |
| NV04 | Immunité native `energyDrain`, mort-vivant, artificiel : aucun ajout sans arbitrage explicite. |
| NV05 | Source expire : refus avant échéance, retrait uniquement de sa part après échéance. |
| NV06 | Source 3 niveaux, mode save-permanent, 2 réussites et 1 échec au DD d'origine : 1 permanent restant ; aucun jet supplémentaire. |
| NV07 | Source save-repeat : échec restant temporaire et échéance suivante à +24 h ; sauvegarde prématurée refusée. |
| NV08 | Restauration explicite temporaire et permanente séparées ; aucun retrait implicite des niveaux préexistants. |
| NV09 | Changer le compteur manuellement ; refus des opérations jusqu'à révision. |
| NV10 | Token non lié : base Actor inchangé ; recharger Foundry et inspecter les mêmes sources. |
| NV11 | Compteur >= DV : deathReview et notification ; vérifier si PF1 natif marque Mort et si PF1AE existant le synchronise, sans présumer le résultat. |
| NV12 | Diminuer compteur après mort : aucun effacement automatique du statut Mort par cette API. |
| NV13 | Joueur/non-MJ élu ou Automate Damage actif : API de mutation refusée. |

Les tests automatisés couvrent le registre simulé, l'absence de double écriture, les reçus, la récupération et les gardes ; aucun résultat de ces essais Foundry n'est encore revendiqué.

### Validation automatique réelle complémentaire

| ID | Cas à vérifier sous Foundry 13 / PF1 11.11 |
|---|---|
| NA01 | Réglage désactivé : aucune expiration ou sauvegarde automatique. |
| NA02 | Réglage activé : expiration fixe au temps du monde, sans jet ni double retrait. |
| NA03 | Trois niveaux à échéance : trois jets natifs Vigueur au DD original, naturels 1 et 20 respectés. |
| NA04 | Échec save-permanent : niveau permanent sans écriture de PV ; save-repeat : nouvelle échéance. |
| NA05 | Rechargement ou interruption après un jet : inspection du reçu, aucun rejeu, arbitrage manuel. |
| NA06 | Seuil DV atteint : Mort natif et combattant vaincu ; restauration ne ressuscite pas. |
| NA07 | Token synthétique et deux MJ connectés : une seule autorité, Actor exact. |
| NA08 | Saut de plusieurs jours : un lot seulement, aucun rattrapage historique. |
