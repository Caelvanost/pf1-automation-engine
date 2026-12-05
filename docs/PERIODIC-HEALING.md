# Soins périodiques — PF1AE 1.53.16–1.53.19

## Audit et périmètre

PF1 11.11, Foundry 13.351. Source exacte : [ActorPF du tag v11.11](https://gitlab.com/api/v4/projects/foundryvtt_pathfinder1e%2Ffoundryvtt-pathfinder1/repository/files/module%2Fdocuments%2Factor%2Factor-pf.mjs/raw?ref=v11.11), lignes 3263–3268 (traits textuels), 3621–3636 (options natives), 3707–3736 (PV normaux). Le module ne modifie pas les champs de traits. Il appelle `actor.applyDamage(-amount,{asNonlethal,dualHeal:false,asWounds:false,ratio:1,reduction:0})` pour séparer les deux canaux. Aucun appel de soin à zéro.

Règles : [Universal Monster Rules](https://legacy.aonprd.com/bestiary/universalMonsterRules.html), Fast Healing (Ex), Regeneration (Ex). La guérison accélérée cesse à la mort et ne guérit pas la faim, la soif, l'asphyxie. La régénération ne transforme pas les dégâts létaux en non-létaux en PF1 ; elle protège de la mort lorsqu'elle fonctionne, puis est interrompue au round suivant par les formes d'attaque spécifiées. Ce sous-jalon automatise les soins, pas l'intégralité de cette protection. Les champs natifs libres ne permettent pas de connaître avec certitude le taux, les exceptions ni l'état de suspension.

## Activation

Activer « Automatiser les soins périodiques configurés (expérimental) » (désactivé par défaut). Le MJ élu configure chaque Actor exact. Ne pas utiliser simultanément une autre automatisation de soins périodiques ; Automate Damage et Improved Conditions bloquent explicitement le service. Les blessures non récupérables exigent de laisser l'Actor en mode manuel ou de mettre son profil en pause. Le service ne connaît pas la provenance de tous les PV manquants.

```js
const actor = canvas.tokens.controlled.length === 1 ? canvas.tokens.controlled[0].actor : null;
if (!actor) { ui.notifications.warn("Sélectionnez un seul token."); return; }
const api = game.modules.get("pf1-automation-engine").api.periodicHealing;
console.log(await api.configure({
  actor,
  mode: "fastHealing",
  rate: 5,
  nonlethalPolicy: "review",
  adjudicated: true
}));
```

Utiliser `mode: "regeneration"` pour une créature dont le trait natif de régénération est renseigné. Le taux doit être confirmé par le MJ. Une modification ultérieure d'un des deux champs textuels impose une nouvelle configuration explicite. Une créature cumulant les deux propriétés nécessite un arbitrage ; le service ne cumule pas les taux. Le mode fastHealing est refusé si un trait de régénération est présent. La régénération nécessite une Constitution valide.

`nonlethalPolicy` : `review` (par défaut : pas de soins automatiques si non-létal présent), `nonlethal-first` ou `lethal-first` (ordre explicite choisi par le MJ, budget commun). Ne pas confondre avec les soins magiques simultanés. Il ne s'agit pas d'une règle de priorité PF1 imposée par le module. Deux applications natives peuvent être nécessaires ; elles ne sont pas atomiques.

## API MJ

- `isAvailable()`, `isEnabled()`, `inspect(actor)` : état et plan sans mutation.
- `configure({actor,mode,rate,nonlethalPolicy,adjudicated:true})`.
- `pause({actor,value,adjudicated:true})` : suspend tous les soins de ce profil.
- `suppress({actor,value,adjudicated:true})` : suspend/reprend la régénération ; le MJ décide du début et de la fin de la suspension. Aucun type de dégâts n'est déduit d'un texte ni d'un jet brut.
- `process(combat)` : traitement du tour en cours avec le même reçu que les hooks automatiques.
- `receipts()` : reçus persistants du monde.
- `review({actor,key,adjudicated:true})` : acquitte un reçu d'écriture incertaine après inspection du résultat réel ; ne rejoue jamais les soins et ne corrige jamais les PV. Les tours suivants sont bloqués tant qu'un reçu pending subsiste pour l'Actor.

Le service ne traite que les tours de combat observés et ne rattrape pas les tours manqués. Les tokens liés partageant un Actor ne déclenchent qu'un soin par round et combat (convention anti-doublon ; plusieurs tours intentionnels nécessitent arbitrage). Les tokens non liés sont distincts. Limites persistantes : 500 profils, 5000 reçus ; aucun effacement automatique. Les écritures de PV sont vérifiées avant/après, aucune garantie d'atomicité distribuée.

Le saignement existant est traité avant les soins. Le moteur d'agonie attend ensuite le résultat des soins avant de déclencher un test. Les événements peuvent être rejoués, mais pas les soins déjà reçus. Une créature explicitement morte ne reçoit aucun soin automatique. Une régénération active permet de soigner sous le seuil létal si Mort n'est pas appliqué ; aucun changement direct d'état, aucun retrait de Mort, aucune résurrection. Le moteur de santé préexistant conserve son exclusion prudente des régénérants. L'application automatique de la protection létale, la neutralisation typée après défenses et la reprise automatique sont hors de ce sous-jalon.

## Validation réelle à effectuer

| ID | Cas |
|---|---|
| PH01 | Trait guérison accélérée 5, profil confirmé, 10/20 PV : 15/20 au début du tour ; aucun second soin sur double hook. |
| PH02 | 18/20 PV, taux 5 : plafond 20, PV temporaires inchangés. |
| PH03 | 10/20, 3 non létaux, taux 5, politique nonlethal-first : 12/20, 0 non létal. |
| PH04 | Politique review avec non-létal : refus sans soin ; lethal-first : 15/20, 3 non létaux. |
| PH05 | Régénération 5 active : -15 PV avec Con 12 et sans Mort, devient -10 ; état Mort non retiré s'il existe. |
| PH06 | Régénération suspendue : pas de soin ; reprise explicite : soin au tour suivant. |
| PH07 | Saignement 2 et soin 5 : saignement avant soin ; vérifier test d'agonie après soin. |
| PH08 | Trait natif modifié après configuration : refus. Pause pour blessures non récupérables. |
| PH09 | Acteur synthétique : Actor de base inchangé ; tokens liés : un soin par round/combat. |
| PH10 | Rechargement, double MJ, interruption partielle : pas de rejeu, révision explicite. |
| PH11 | Mort, variantes de santé, autre moteur actif : aucun soin automatique. |

Tests simulés distincts ; aucune validation Foundry réelle revendiquée. Le prochain sous-jalon doit traiter la provenance des dégâts après défenses et l'intégration complète de la régénération aux états de santé.

## 1.53.17 — Régénération typée (opt-in)

Les profils de 1.53.16 restent inchangés. Pour activer la nouvelle voie, ajouter explicitement `suppressTypes: ['fire','acid']` (exemple, selon la créature) et, si souhaité, `integrateHealth: true` à `configure`. Un tableau vide signifie qu'aucun type ne neutralise via cette voie ; le texte du monstre n'est jamais interprété. Le réglage de soins périodiques et celui des défenses automatiques doivent être actifs pour appliquer une carte vérifiée. Le moteur de santé doit être activé et validé pour gérer automatiquement les états.

Le clic normal d'un MJ élu sur un bouton natif de dégâts, avec un unique acteur régénérant configuré sélectionné, utilise une confirmation PF1AE. Les clics modifiés (Maj, etc.), autres clients et cibles multiples ne sont pas interceptés pour les dégâts ordinaires. L'API `applyDamageCard({actor,message,index,critical,ratio,adjudicated:true})` utilise le même calcul, à partir de la carte authentifiée dans le monde et du snapshot de source. Les cartes anciennes sans snapshot vérifié sont refusées. Le plan est vérifié puis les canaux sont appliqués par la méthode native, sans reconstituer des événements d'attaque ou modifier les jets. Les Script Calls qui dépendent du pont des événements d'attaque ne sont pas déclenchés par ce chemin. Les dommages sont autorisés séparément à chaque confirmation ; pas de dédoublonnage par identifiant de carte car une même attaque peut être appliquée plusieurs fois intentionnellement.

La neutralisation exige une composante configurée positive après immunité et résistance et qui dépasse toute absorption possible par RD/solidité communes, PV temporaires et non-létal. Les allocations ambiguës bloquent l'automatisation, même si les dégâts ont été appliqués. La convention retenue est de ne pas assimiler les seuls PV temporaires/non-létaux à une preuve d'atteinte des PV réels. Avant tout dégât, `damageReview` est persisté ; échec/interruption ne provoque jamais un rejeu. Une mise à jour des ressources hors voie vérifiée (y compris les soins externes) passe en arbitrage ; `inspect` expose ce statut. Le MJ vérifie l'Actor et décide via `suppress({actor,value,adjudicated:true})` ; cela efface la fenêtre et l'état d'arbitrage, ne touche jamais les PV. Aucun type n'est inféré depuis une diminution de PV.

Convention de durée : suppression immédiate au coup, jusqu'à la fin du prochain tour de la cible (en fonction de l'ordre d'initiative au moment de l'attaque). Un nouveau coup confirmé prolonge la fenêtre. La reprise est traitée au changement de tour, sans recréer une fenêtre expirée. Un combat arrêté, une cible absente ou plusieurs représentations du même Actor, les changements d'initiative complexes ou un seuil létal non arbitré imposent une intervention MJ. Hors combat, une neutralisation certaine nécessite une adjudication manuelle, sans inventer de tour.

`regenerationState(actor)` donne `active`, `suppressed` ou `review` lorsque l'intégration de santé est explicitement autorisée. Le moteur de santé ignore uniquement le seuil de mort lié aux PV négatifs si active ; inconscience et autres règles natives conservées. Constitution nulle et autres causes de mort (notamment niveaux négatifs) ne sont pas remplacées. Aucun retrait de Mort, aucune résurrection. Sans intégration, la régénération demeure manuelle pour la santé. Une écriture externe dont le type n'est pas prouvé bloque l'intégration jusqu'à arbitrage. Une interruption brutale avant la persistance du signal d'écriture externe peut nécessiter un contrôle au rechargement.

Validation réelle complémentaire : RG01 immunité feu + dégâts physiques : pas de suppression ; RG02 résistance partielle puis feu réellement subi : suppression ; RG03 PV temporaires ou allocation commune ambiguë : revue ; RG04 prochain tour sans soin, reprise au tour suivant ; RG05 nouveau coup repousse la reprise ; RG06 régénération active sous seuil de PV : inconscient, pas Mort ; RG07 coup neutralisant sous seuil : Mort, jamais retiré ; RG08 écritures externes et interrompues : arbitrage ; RG09 tokens synthétiques et MJ élu ; RG10 carte mixte, autres Script Calls et absence de double application. Aucun résultat de validation en jeu n'est présumé.

## 1.53.19 — Intégrations et reprise prudente

Cette section actualise les limites de 1.53.17 ci-dessus. [Foundry v13, hooks Document](https://foundryvtt.com/api/v13/modules/hookEvents.html) : preUpdate ne fournit pas une preuve globale pour les écritures distantes. PF1AE ne considère comme soin sûr qu'un changement local effectué par le MJ élu dont les deux hooks sont corrélés par l'identité des options, l'Actor et une fenêtre de cinq secondes, avec augmentation des PV et/ou diminution du non-létal et aucun changement de max, PV temporaires, Constitution, type, traits ou état Mort. Une suspension existante reste inchangée ; une revue existante n'est jamais effacée par un soin. Si Foundry clone les options ou ne permet pas la corrélation, le traitement reste manuel. Aucun prétendu soin magique n'est déduit de ces seuls champs.

Saignement : le MJ peut ajouter `bleedDoesNotSuppress:true` au profil de régénération typée, après avoir vérifié que le saignement générique de cette créature ne neutralise pas sa régénération. Le reçu persistant `pending` de Bleed autorise l'application native et est conservé jusqu'à la confirmation existante. Pas de nouvelle file d'attente imbriquée (la guérison peut déjà attendre le saignement). La classification de santé et les soins sont bloqués si un reçu pending subsiste pour l'Actor typé. En cas d'incertitude, vérifier les ressources puis acquitter le reçu via `api.bleed.reviewPending({key,actorUuid,adjudicated:true})` et arbitrer le profil avec `periodicHealing.suppress`. Ne jamais rejouer le reçu. Les dégâts périodiques autres que ce saignement explicite restent manuels.

Le chemin contrôlé des cartes appelle le service Attack Outcomes après confirmation des ressources et sortie de sa file de travail. La carte et l'index sont revérifiés, les pertes réelles transmises au pont existant. Les Script Calls génériques de dégâts corporels et les actions de suivi déjà enregistrées peuvent donc fonctionner. Le multiplicateur critique n'est pas inventé : pas d'événement spécifique `damage:critical` à partir de cette seule preuve. Les dégâts absorbés uniquement par les PV temporaires ne déclenchent pas le pont. Échec ou disparition de la cible/carte entre application et notification : revue, jamais rejeu des dégâts ; aucun engagement de livraison exactement une fois après crash. Ce pont n'est pas utilisé pour les objets équipés.

En cas de fin, suppression, réorganisation ou recul du combat détecté, le moteur demande une revue des fenêtres concernées ; la prise d'autorité, le chargement et la réactivation ne déduisent pas rétroactivement les tours manqués. Le MJ décide de reprendre ou maintenir la suspension. Un changement de tour ordinaire permet toujours la reprise prévue en 1.53.17. Une interruption avant la persistance du signal externe reste possible : contrôler l'état réel au rechargement.

| ID | Validation réelle complémentaire |
|---|---|
| RI01 | Soin natif local : PV augmentés, régénération active ; vérifier identité des options pre/post. |
| RI02 | Soin pendant neutralisation : ne lève pas la suspension. Soin distant ou variation ambiguë : revue. |
| RI03 | Saignement explicitement non neutralisant : perte native, reçu appliqué, soins après saignement. |
| RI04 | Saignement interrompu : reçu pending, revue, acquittement MJ, aucun rejeu. |
| RI05 | Carte vérifiée : événement générique et action de suivi, une application native ; pas d'événement sur PV temporaires seuls. |
| RI06 | Combat supprimé/réorganisé/reculé ou reprise après rechargement : revue des fenêtres. |
