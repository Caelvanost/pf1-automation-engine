# Soins périodiques — PF1AE 1.53.16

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
