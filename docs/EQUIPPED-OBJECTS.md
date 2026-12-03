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
