# Ciblage d'un objet équipé — PF1AE 1.53.18

## Utilisation

Foundry VTT 13 / PF1 11.11. Activer les automatisations génériques et les défenses automatiques de PF1AE ; Automate Damage doit être désactivé. Seul le MJ élu peut utiliser ce service. Aucun réglage supplémentaire de monde n'est nécessaire : choisir explicitement un objet active la redirection pour la session locale.

1. Sélectionner le token de la créature qui porte l'équipement.
2. Clic droit sur le token (HUD natif), bouton bouclier « Cibler un objet équipé ».
3. Choisir l'objet dans la liste ; PV actuels/max et solidité totale sont affichés.
4. Cliquer sur un bouton natif de dégâts d'une carte d'attaque (normaux, critiques, moitié si le bouton existe). Confirmer l'application à l'objet. Les PV de la créature ne sont pas modifiés.
5. Le ciblage demeure actif pour les applications suivantes au même token. Pour reprendre les dégâts normaux, rouvrir le bouton et sélectionner « Annuler le ciblage d'équipement ».

Si le token sélectionné change, si plusieurs tokens sont sélectionnés, si l'objet est déséquipé, détruit, déplacé ou modifié pendant le dialogue, aucune application automatique. Revenir au token original ou annuler explicitement le ciblage. Le changement de scène hors transaction et le rechargement effacent la sélection locale. Une écriture incertaine exige vérification de l'objet avant d'annuler puis de réarmer le ciblage. Aucun rejeu automatique.

Le bouton est ajouté via le hook `renderTokenHUD`, à la colonne droite ou gauche disponible, sans remplacer le HUD. Le clic est traité par le routeur de cartes déjà utilisé pour les dégâts mixtes/régénération ; la cible d'équipement est prioritaire. Les clics modifiés, cartes non vérifiables et boutons sans provenance reconnue sont bloqués tant que le mode est actif : annuler le mode avant toute utilisation du dialogue natif. L'interface contextuelle et le comportement de la propagation des clics doivent être vérifiés en jeu.

## Règles et contrat natif

- [Manœuvre de destruction](https://legacy.aonprd.com/coreRulebook/combat.html#sunder), [objets et solidité](https://legacy.aonprd.com/coreRulebook/additionalRules.html#smashing-an-object), [état brisé](https://legacy.aonprd.com/coreRulebook/glossary.html#broken). Le module n'effectue ni BMO/DMD, ni jet d'attaque, ni validation du succès de la manœuvre : le MJ autorise les dégâts une fois celle-ci résolue.
- Les objets ordinaires ne reçoivent pas les dégâts non létaux, de précision ni le multiplicateur critique. Les dégâts d'énergie et les armes à distance suivent les réductions standard du moteur d'objets existant, avant la solidité (appliquée une fois par application). La présence d'un supplément critique indépendant ou d'un matériau non vérifiable peut nécessiter un arbitrage. Aucune RD, résistance énergétique ou exception liée au porteur n'est copiée. Les propriétés particulières de l'objet, protections magiques, attaques spécialement adaptées au matériau et artefacts exigent arbitrage ; pas de déduction des descriptions.
- Les documentations publiques de [WeaponModel](https://foundryvtt-pathfinder1-contribution-mcgreger-67ba139796b1797a73.gitlab.io/classes/pf1.models.item.WeaponModel.html) et [EquipmentModel](https://foundryvtt-pathfinder1-contribution-mcgreger-67ba139796b1797a73.gitlab.io/classes/pf1.models.item.EquipmentModel.html) indiquent les structures de PV (base, max, offset, value) et solidité (base, total). L'accès au fichier exact du tag v11.11 n'a pas abouti lors de cet audit ; les modèles publiés ne sont pas une preuve de compatibilité exacte avec le tag. Vérifications d'exécution obligatoires : objet Item physique équipé à l'unité, appartenance exacte à Actor, relation `hp.value === hp.max + hp.offset`, offset entier identique dans la source persistée, solidité totale entière, état natif `isBroken` booléen. Si un contrat diverge, aucune mutation. Les piles ne sont pas séparées automatiquement.
- Le seul champ modifié est `system.hp.offset`, en soustrayant la perte effective. Aucun changement de base/max/solidité, aucune modification directe de l'indicateur Brisé. PF1 reste responsable des effets de l'état brisé et de l'équipement. Le choix Laisser à 1 PV / Détruire à 0 PV est proposé si le résultat serait destructeur. L'objet reste dans l'inventaire ; aucun effacement automatique.
- Confirmation et nouveau calcul après le dialogue ; si l'item, la cible, la carte ou le plan ne sont plus identiques, refus. Vérification du retour Item et des valeurs préparées/persistées. Le résultat incertain bloque le mode local sans tenter de réparation. Pas de transaction atomique distribuée ; ne pas modifier simultanément le même objet depuis une autre session.
- Aucun déclenchement d'événement de dégâts à l'Actor porteur. Les Script Calls qui réagissent aux dégâts corporels ne sont pas sollicités. Les effets des dégâts aux objets nécessiteront éventuellement un événement spécifique.

## API MJ

`game.modules.get("pf1-automation-engine").api.equippedObjects`

`list(actor)` renvoie les objets équipés pris en charge ; `select({token,itemId,adjudicated:true})` arme un ciblage exact ; `target()` le décrit ; `clear()` l'annule. `damageResolution.previewObjectCard({message,index,critical,ratio,hardness,hp,maxHp})` ne modifie rien.

## Validation réelle

| ID | Cas à tester |
|---|---|
| EO01 | HUD droit, bouton FR/EN, choix arme/armure/bouclier ; exclusion objet non équipé/pile. |
| EO02 | Objet 20 PV, solidité 5, attaque de mêlée 12 : 13 PV, puis 6 PV à la seconde application ; porteur inchangé. |
| EO03 | 10 feu, solidité 5 : demi-dégâts puis solidité, perte 0 ; vérifier énergie et exceptions spécifiques manuelles. |
| EO04 | Critique standard et précision/non-létal : pas de multiplicateur ni précision/non-létal appliqués ; cas indépendant refusé. |
| EO05 | Objet à 6 PV, dégâts résiduels 7 : choix 1 ou 0 PV ; vérifier Brisé/Détruit natifs, objet non supprimé. |
| EO06 | Cible supprimée/déséquipée, token différent, sélection multiple, annulation du dialogue : aucun dégât au porteur. |
| EO07 | Token non lié, acteur de base inchangé ; tokens liés distincts respectent la cible de token. |
| EO08 | Clic modifié, carte obsolète, changement pendant confirmation, erreur d'écriture : refus et pas de fallback. |
| EO09 | Annulation du mode, rechargement, changement de scène : les cartes retrouvent leur comportement normal. |
| EO10 | Deux MJ et un joueur : seule l'autorité élue dispose du ciblage ; aucune redirection de leurs clics à leur insu. |

Tests simulés : calcul de carte/solidité, écritures natives simulées, blocages, priorité du routeur. Aucun test Foundry réel n'a encore été exécuté. Les interactions de régénération restant ouvertes sont conservées dans la roadmap.

## 1.53.20 — Exceptions de matériau, état Brisé et événements

Références : [règles de solidité](https://pathfinder.d20srd.org/coreRulebook/additionalRules.html), [matériaux spéciaux](https://pathfinder.d20srd.org/ultimateEquipment/armsAndArmor/materials.html), [manœuvre de destruction](https://pathfinder.d20srd.org/coreRulebook/combat.html). Chaque +1 d'altération d'une arme/armure/bouclier augmente sa solidité de 2 et ses PV de 10. PF1AE utilise les valeurs préparées `system.hp.max` et `system.hardness.total` et ne les augmente pas lui-même. Une arme réellement en adamantium ignore la solidité inférieure à 20, pas 20 ou plus ; le bonus +4 qui contourne certaines RD ne suffit pas pour la solidité. L'application aux parties physiques seulement reste la convention prudente existante ; les exceptions spécifiques sont arbitrées. Le code exact des modèles du tag PF1 11.11 reste inaccessible lors de l'audit : vérification réelle obligatoire des champs et effets natifs.

Dans la confirmation des dégâts, le bouton « Adapter au matériau » permet au MJ de choisir le multiplicateur de chaque groupe de types exact : standard, 0, 0,5, 1 ou 2. Le multiplicateur remplace la réduction standard pour ce groupe (après le ratio de la carte, avant solidité), il n'est pas mémorisé et une nouvelle confirmation est demandée. Ne pas répéter une réduction déjà intégrée au jet. Cas non pris en charge par le calcul standard restent manuels. API : `previewObjectCard({...args,objectMultipliers:[{types:['fire'],multiplier:1}]})` ; `equippedObjects.routeCard({args,objectMultipliers:[{types:['fire'],multiplier:1}],adjudicated:true})` conserve les confirmations et la sélection exacte. Les effets magiques spéciaux, immunités et protections non décrites nativement ne sont pas déduits des textes.

La manœuvre de destruction (BMO contre DMD) doit être résolue par le MJ avant la carte : aucune relance automatique. Correction du choix de destruction : si le résultat est exactement 0 PV, destruction ; si le résultat est inférieur à 0, possibilité de laisser 1 PV. Aucun effacement de l'objet. Le seuil de bris de la manœuvre est la moitié des PV max ou moins ; l'état natif `isBroken` est la seule source pour les conséquences mécaniques et pour l'événement de transition. Un désaccord au seuil génère un avertissement, sans modifier l'état ou ajouter un malus. Les pénalités d'armes/armures brisées restent à valider dans PF1 11.11. Le champ `excessDamage` est positif uniquement si destruction effective et dégâts résiduels supérieurs aux PV ; il n'est pas transféré automatiquement, même en présence du don Destruction supérieure. Le MJ peut exploiter cet événement pour son propre Script Call.

### Abonnements aux événements

Ajouter un Script Call natif dans **Après Utilisation** sur un objet de l'Actor attaquant, nommé exactement `PF1AE:objectDamage:applied`, `PF1AE:objectDamage:broken` ou `PF1AE:objectDamage:destroyed`. Les abonnements sont exécutés uniquement par le MJ élu ; sur un objet ou un attaquant possédé par un joueur, l'approbation du contenu exact par le service `scriptApprovals` est obligatoire, même si le joueur est connecté. Pas d'exécution de code reçu par socket. Les doublons de noms sur un même objet sont ignorés. Le même événement est disponible via `Hooks.on('pf1aeObjectDamage', event=>...)`. Un objet déjà brisé ne déclenche pas de nouveau `broken` ; destruction directe ne déclenche pas `broken`, mais `applied` puis `destroyed`. Si aucun PV n'est perdu, aucun événement. Aucun événement de dégâts corporels ou déclenchement de don implicite.

Exemple de Script Call Après Utilisation, nom `PF1AE:objectDamage:destroyed` :

```js
if (event.type !== 'objectDamage:destroyed') return;
console.log('Objet détruit', event.targetItemUuid, event.damageApplied,
  'Excédent à arbitrer :', event.excessDamage);
```

Payload en lecture seule : `eventId`, `type`, `actorUuid`, `itemUuid` et `actionId` de la source, `sourceMessageId`, `attackIndex`, `targetActorUuid`, `targetItemUuid`, `targetTokenUuid`, `hpBefore`, `hpAfter`, `maxHp`, `hardness`, `hardnessReduction`, `damageApplied` (perte réelle), `resolvedDamage` (après défenses, avant limite de PV), `excessDamage`, `spared`, `brokenBefore`, `brokenAfter`, `thresholdBroken`, `newlyBroken`, `destroyed`, `brokenMismatch`. Les effets de suivi ne doivent pas réappliquer les dégâts à l'objet. Le reçu est enregistré `pending` avant écriture native, `applied` avant notification. Un échec de notification ne rejoue jamais les dégâts ; la livraison des scripts n'est pas garantie exactement une fois après crash. Une écriture incertaine bloque l'Item même après rechargement : vérifier la fiche, consulter `equippedObjects.receipts()`, puis `await equippedObjects.reviewPending({id,itemUuid,adjudicated:true})` et annuler/réarmer le ciblage. Aucun rejeu ni réparation. Registre borné à 2000, seuls les reçus non pending les plus anciens peuvent être évincés.

| ID | Validation réelle complémentaire |
|---|---|
| OM01 | Arme +2 : vérifier les totaux natifs (+4 solidité, +20 PV), aucun double bonus. |
| OM02 | Adamantium contre solidité 19/20 ; arme +4 non adamantium. |
| OM03 | Feu plein/double ou attaque inefficace contre matériau, nouvelle confirmation, retour à standard au prochain coup. |
| OM04 | Seuil de moitié, effets natifs sur attaque/dégâts et CA, objet déjà brisé. |
| OM05 | Exactement 0 PV, excédent, choix 1 PV, destruction directe. |
| OM06 | Script Calls approuvés/non approuvés, événements séparés des dégâts corporels, aucun événement si 0 dégât. |
| OM07 | Reçu pending après interruption et acquittement MJ après rechargement ; aucune réapplication. |

Ces modifications ne constituent pas une validation réelle de Foundry 13/PF1 11.11.

## Correctif 1.53.25 — BUG-001 (équipement intact non proposé)

Le diagnostic en jeu PF1 11.11 a montré `item.toObject().system.hp = {base:35}` et `item.system.hp = {base:35,offset:0,max:35,value:35}`. Le champ source offset absent est désormais admis uniquement si la base source entière non négative correspond à la base préparée, offset préparé = 0 et PV au maximum. Un offset explicite reste vérifié strictement ; null, offset non nul absent, source manquante ou base discordante sont refusés. L'écriture continue de viser `system.hp.offset`, et un offset non nul doit être confirmé dans les données sources après mutation. Aucun changement de PV du porteur.

Le menu HUD affiche les motifs d'exclusion des objets équipés et un message lorsque la liste est vide. API en lecture seule pour le MJ élu : `game.modules.get('pf1-automation-engine').api.equippedObjects.inspect(canvas.tokens.controlled[0]?.actor)` ; retourne identité, eligibility (`eligible`), `reason` et instantané si vérifié. Les reçus pending excluent l'objet de la liste jusqu'à arbitrage. Retest réel : armure intacte de 35 PV/solidité 10 visible ; 15 dégâts tranchants non adamantium → 30 PV, offset source -5 ; porteur inchangé ; recharger et vérifier persistance. Le test Node simule ce schéma ; la mutation réelle reste à vérifier.

## Candidat 1.53.26 — Sélection HUD (KI-024)

Le 07/12/2026, sur Foundry 13.351 / PF1 11.11 / PF1AE 1.53.25, le MJ confirme qu'une armure intacte figure dans le menu et dans inspect/list (eligible=true), mais Valider produit `object-not-single-equipped-item`, cible null. Le diagnostic DOM confirme la collision entre la méthode `HTMLFormControlsCollection.item()` et le select nommé item. `namedItem("item").value` restitue l'identifiant correct. Le callback utilise désormais namedItem, refuse les valeurs non textuelles et conserve le chemin de validation eoSelect/eoSnapshot. Aucun changement de règles, de mutation ni de calcul.

Sur copie de monde et après installation autorisée du candidat, retester EO01/EO06/EO09 et BUG-001 : armure 35 PV/solidité 10 sélectionnée sans avertissement ; target() désigne exactement son Item et token ; fermeture conserve la cible, annulation explicite la retire. Réarmer, appliquer 15 tranchants non adamantium → 30 PV, offset source -5, porteur inchangé, F5 puis vérifier persistance. Ne pas rejouer en cas d'écriture incertaine. Simulation isolée réussie ; suite Node modifiée non exécutée, validation réelle du candidat et publication non réalisées.
