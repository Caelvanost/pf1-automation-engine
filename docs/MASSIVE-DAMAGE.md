# Dégâts massifs — PF1AE 1.53.21

## Règle et activation

[Manuel des joueurs PF1, combat, dégâts massifs](https://pathfinder.d20srd.org/coreRulebook/combat.html) ; [types de créatures](https://pathfinder.d20srd.org/bestiary/creatureTypes.html) ; [régénération](https://pathfinder.d20srd.org/bestiary/universalMonsterRules.html).

Règle optionnelle, désactivée par défaut. Activer « Automatiser les dégâts massifs (règle optionnelle) », les automatisations génériques et les défenses automatiques. Foundry 13/PF1 11.11 ; MJ élu ; modules Automate Damage et Improved Conditions incompatibles. Le seuil standard est max(50, plafond(PV maximum × 0,5)) et le DD de Vigueur est 15. Le minimum, le pourcentage et le DD sont réglables ; s'écarter de ces valeurs constitue une règle maison.

Une attaque unique, un jet au plus pour la même carte/index/cible. Pas d'addition de plusieurs attaques. Les PV maximum avant et après doivent être identiques. Le pont Attack Outcomes fournit les instantanés ; le service contrôle la carte exacte et la perte effective. Aucun jet pour des dégâts déjà mortels, pour un mort-vivant, une créature artificielle ou un Actor exempté. Régénération active confirmée : protection ; neutralisée : règle normale ; inconnue : revue. Les immunités personnalisées ou état de santé manuel sont soumis à arbitrage. L'immunité aux effets de mort seule n'est pas assimilée à une immunité aux dégâts massifs.

Le chemin automatique exige une attaque appliquée localement par le MJ élu, une baisse de PV réels au seuil, sans modification de PV temporaires ou de non-létal ; une combinaison atteignant potentiellement le seuil impose revue, sans décision automatique sur l'attribution des ressources. Les dégâts uniquement absorbés par les PV temporaires, les attaques sans carte vérifiée, les dégâts externes, les dégâts aux objets et le saignement ne sont pas automatiquement traités. Le MJ peut résoudre ces cas manuellement. Aucun cumul par round. Les variantes blessures/vigueur restent hors périmètre.

## Jet et décès

Utilise `actor.rollSavingThrow("fort", {skipDialog:true,dc,rollMode:"gmroll"})` (contrat v11.11 déjà utilisé par le service de niveaux négatifs). Seule une ChatMessage de Vigueur avec un unique jet natif, naturel 1–20 et total fini est acceptée. 1 naturel = échec, 20 naturel = réussite. En cas d'échec, l'état Mort est appliqué avec `actor.setCondition("dead",{overlay:true})` après revalidation de l'Actor et des réglages. Aucune écriture directe des PV ; appel du service deathDefeated. Pas de résurrection automatique. Les protections particulières et effets empêchant une mort doivent être arbitrés (exemption avant le coup si nécessaire).

Reçu de monde `rolling` avant jet, `death-pending` avant Mort ; `saved` ou `dead` après succès vérifié. État `review` si preuve ambiguë ; `protected` si protection identifiée. Aucun rejeu automatique après interruption. Même carte/index/cible déjà traités : pas de second jet, même avec un autre identifiant de réception. Une utilisation intentionnelle de la même carte pour une nouvelle attaque exige un arbitrage distinct. Aucun rattrapage rétroactif de cartes après rechargement. Registre borné à 5000 reçus sans purge automatique ; à saturation, arrêt prudent.

## API MJ

`const md=game.modules.get("pf1-automation-engine").api.massiveDamage;`

- `isAvailable()`, `isEnabled()`, `threshold(maxHp)`, `receipts()`, `exemptions()`.
- `await md.setExempt({actor,value:true,adjudicated:true})` : exemption persistante pour cet UUID exact (false pour retrait).
- `await md.check({actor,id:"attaque-unique-001",damage:65,adjudicated:true})` : arbitrage explicite d'une attaque unique déjà résolue, montant létal pertinent confirmé par le MJ, santé actuelle vérifiée. Le service ne vérifie pas l'historique de ce montant manuel. Ne pas utiliser pour doubler un jet automatique.
- `await md.reviewPending({id,actorUuid,adjudicated:true})` : acquitte un reçu review/rolling/death-pending après contrôle ; aucun jet, aucune application de Mort ni correction des PV. Si nécessaire, résoudre le cas à la main.

Hook générique `pf1aeMassiveDamage`, payload `type` parmi `massiveDamage:required`, `massiveDamage:saved`, `massiveDamage:death`, `massiveDamage:review`. Le payload comprend identifiant, Actor cible, source carte/index si disponible, dégâts, seuil, DD et résultat si disponible. Depuis 1.53.23, `PF1AE:massiveDamage:saved` et `PF1AE:massiveDamage:death` sont aussi des Script Calls natifs Après Utilisation sur l'Actor affecté. Exécution par le MJ élu après claim persistant du reçu, approbation de contenu requise pour un Actor/Item possédé par un joueur. Les notifications required/review restent exclusivement des hooks. Voir [REVIEW-CENTRE](REVIEW-CENTRE.md). Aucun effet de suivi ne doit rejouer le jet ou les dégâts.

## Scénarios de validation réelle

| ID | Cas |
|---|---|
| MD01 | Désactivé : aucun jet. Max 100, attaque 49 : aucun jet ; 50 : DD15. |
| MD02 | Max 101 : 50 insuffisant, 51 déclenche ; max 200 : seuil100. |
| MD03 | Deux attaques 30, aucune seule au seuil ; attaques séparées jamais cumulées. |
| MD04 | 1 naturel malgré total élevé : Mort ; 20 naturel malgré total faible : réussite. |
| MD05 | Mort-vivant, créature artificielle, exemption MJ : aucun jet. |
| MD06 | Régénération active, neutralisée, inconnue : protection, jet, revue respectivement. |
| MD07 | PV temporaires ou non-létal combinés, blessures/vigueur, immunité libre : revue. |
| MD08 | Échec avec PV positifs : Mort native et combatant défait ; aucun PV modifié par PF1AE. |
| MD09 | Double réception, F5 pendant jet ou Mort : pas de rejeu ; acquittement MJ. |
| MD10 | Acteur synthétique, changement de ressources pendant jet, deux MJ, preuve distante : contrôle exact. |
| MD11 | Dégâts aux objets, saignement, seuil déjà mortel, carte obsolète : pas de jet automatique. |
| MD12 | Règle maison minimum/pourcentage/DD ; vérifier le hook sur les états. |

Les tests Node simulent les hooks et le retour natif ; ils ne constituent pas une validation en jeu. Le comportement précis de Mort avec des PV positifs et les retours du jet natif doivent être vérifiés dans PF1 11.11. Aucun engagement de livraison exactement une fois des notifications après crash.
