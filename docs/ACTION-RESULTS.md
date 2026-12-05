# Résultats d'action — PF1AE 1.53.24

## Activation

Foundry VTT 13 / PF1 11.11. Activer les automatisations génériques et « Résultats d'action : effets, états et affaiblissements », puis recharger Foundry. Le réglage est désactivé par défaut. Les défenses automatiques doivent être actives pour l'application séparée des PV et affaiblissements. Ne pas utiliser Automate Damage simultanément pour ces types. Le MJ élu configure les résultats et applique les conséquences ; aucune détection automatique de la réussite d'une attaque ou de l'échec d'une sauvegarde.

## Onglet natif Résultats

Dans l'action d'un objet embarqué sur un Actor, sous les instances de dégâts reconnues :

- **Effet** : modèle de Buff PF1 ou ActiveEffect de l'Actor source, ou Buff de compendium. Choix dans la liste des modèles source, ou UUID de compendium. Durée positive fixe (rounds, secondes, minutes, heures ou jours). Les modèles passifs sont soumis à la validation/approbation existante ; les modèles exécutables exigent une approbation explicite. L'édition d'un modèle déjà approuvé impose une nouvelle approbation.
- **État préjudiciable** : sélection d'une condition native ou PF1AE enregistrée, hors états appartenant aux pistes natives et Mort. Durée positive fixe ; immunités et sources distinctes gérées par `api.conditions`. Les pistes natives (dont la peur si PF1 la déclare comme piste) restent manuelles. Aucun état de santé n'est forcé.
- Chaque ligne porte un déclencheur indicatif : attaque qui touche, sauvegarde ratée ou application manuelle. Le MJ confirme le résultat ; il ne s'agit pas encore d'un déclencheur automatique.
- Ajout/modification/suppression par action. Les configurations sont stockées dans `flags.pf1-automation-engine.actionResults`, pas dans le schéma natif de l'Action. Enregistrer les modifications natives de l'action avant de modifier les résultats PF1AE. Les documents hors Actor et les anciennes cartes sans instantané ne sont pas pris en charge dans ce premier volet.

Le panneau est injecté uniquement dans un onglet Résultats identifié ; sous le dernier bloc contenant une formule de dégâts native, sinon à la fin de cet onglet. Le code exact du template v11.11 n'a pas été accessible lors de cette reprise ; le placement effectif doit être testé dans Foundry. `api.actionResults.diagnostic()` indique le statut du registre et du dernier rendu.

## Instances de dégâts d'affaiblissement

Rétablissement de six types dans le sélecteur natif, catégorie misc :

| Type | Identifiant brut historique |
|---|---|
| Affaiblissement de Force | pf1ae-ability-damage-str |
| Affaiblissement de Dextérité | pf1ae-ability-damage-dex |
| Affaiblissement de Constitution | pf1ae-ability-damage-con |
| Affaiblissement d'Intelligence | pf1ae-ability-damage-int |
| Affaiblissement de Sagesse | pf1ae-ability-damage-wis |
| Affaiblissement de Charisme | pf1ae-ability-damage-cha |

Le registre natif décide de la clé effective ; chaque enregistrement est vérifié. Aucun type de diminution, restauration ou pénalité temporaire rétabli. Un libellé libre n'est pas assimilé à un affaiblissement. Les anciens IDs réservés, y compris les diminutions/restaurations retirées, sont protégés contre l'application aux PV, même si les défenses automatiques sont désactivées. Les anciennes cartes nécessitent un nouveau jet/action avec instantané ; aucune migration automatique des objets.

Pour chaque bouton natif de dégâts reconnu sur une carte mixte, le total combiné est désactivé et des boutons indépendants sont ajoutés : PV, affaiblissement (et variantes demi-dégâts/critique si présentes). Les valeurs proviennent des instances natives déjà évaluées ; aucun nouveau jet. Les ratios sont arrondis par instance conformément à la politique existante du moteur. Un affaiblissement doit être seul dans son instance : aucun mélange avec feu, précision, etc. Les dégâts critiques utilisent les jets effectivement évalués par PF1, pas un multiplicateur inventé ; l'immunité aux critiques ou une conséquence spécifique de critique nécessitent un arbitrage. Les règles de poison, de sauvegarde et de multiplication ne sont pas déduites du nom de l'action.

Les PV sont calculés par `damageResolution.previewCard({...,abilityHpOnly:true})`, puis appliqués via le chemin natif de dégâts séparés après confirmation ; le total de caractéristiques ne passe jamais dans le calcul des PV. Les affaiblissements utilisent `abilityDamage.preview/apply` (champs natifs et immunités), sans modification supplémentaire de PV ni restauration. Le cas mixte PV/régénération, objet ciblé et blessures/vigueur est refusé pour revue. Les effets et états ne s'appliquent pas lorsque le ciblage d'équipement est armé.

## Cartes et application

L'instantané de l'action est capturé à `pf1PreDisplayActionUse` dans les données de la vraie carte, avec source exacte, Action ID, nombre d'attaques et lignes. Les boutons d'effet/état sont ajoutés à la carte, séparés pour chaque attaque lorsqu'il y en a plusieurs. Une carte sans attaque peut présenter ses conséquences au niveau de l'action, si la provenance structurée est disponible. Les changements de configuration ultérieurs rendent la ligne modifiée obsolète sur une ancienne carte.

Sélectionner un seul token, cliquer sur le bouton applicable, confirmer la touche ou la sauvegarde et la cible. Aucun jet de sauvegarde supplémentaire ni changement de résultat. L'Actor exact (y compris synthétique), le token, la carte, le plan et l'autorité sont contrôlés de nouveau avant application. Les Buffs/AE utilisent `effectGroups._createTemplateOutcome` et les conditions `conditions.apply` ; aucune nouvelle logique de durée ou d'immunité. Les durées sont exprimées en temps de jeu, pas en temps réel ; un round vaut six secondes pour cette version. Les effets de modèles sont indépendants par application (stack). Les conditions gardent une source indépendante. Les cas de non-cumul spécifiques, durées formulées ou expiration à un tour précis restent à développer.

Le registre persistant `actionResultReceipts` déduplique la combinaison carte/attaque/cible/canal ou ligne. Une même attaque ne peut pas appliquer deux fois son canal PV ou affaiblissement en cliquant normal puis critique ou entier puis moitié. Les autres conséquences peuvent être appliquées indépendamment. Avant chaque opération : reçu pending ; après retour vérifié : applied. Les écritures incertaines bloquent les autres résultats PF1AE du même Actor jusqu'à acquittement MJ, sans rejeu. Centre d'arbitrage : inspecter, résoudre à la main si nécessaire, acquitter. Registre borné à 5000 sans éviction automatique. Les écritures externes et les autres services ne sont pas globalement verrouillés.

## API MJ

`const service = game.modules.get("pf1-automation-engine").api.actionResults;`

- `isAvailable()`, `diagnostic()`, `inspect(item,action)` : configuration normalisée.
- `configure({item,action,rows,expectedRows,adjudicated:true})` : compare les lignes précédemment inspectées et persiste les nouvelles. Effet : {id,kind:"effect",name,templateUuid,when,duration:{value,unit}} ; état : {id,kind:"condition",name,conditionId,when,duration:{value,unit}}. when vaut hit, failedSave ou manual.
- `plan({message,index,channel,resultId?,critical?,ratio?},actor)` : aperçu. index null seulement si la carte n'a aucune attaque ; channel hp, ability, effect ou condition.
- `apply({...args,actorUuid,tokenUuid,expectedPlan,adjudicated:true})` : cible actuellement contrôlée, plan inspecté, confirmation explicite, réservé au MJ élu. Les boutons réalisent cette procédure.
- `receipts()`, `reviewPending({id,actorUuid,expectedRecord?,adjudicated:true})` : inspection et acquittement sans rejeu.

## Validation réelle

| ID | Essai |
|---|---|
| AR01 | Activer, recharger, trouver les six types dans le sélecteur natif. |
| AR02 | Action avec et sans dégâts : sections sous les instances, ajout/modification/suppression. |
| AR03 | Carte mixte : 8 PV + 3 Force, boutons séparés, jamais 11 PV. |
| AR04 | Demi-dégâts et critique ; vérifier les jets natifs, pas de cumul du bouton entier/demi. |
| AR05 | Immunités aux affaiblissements, états immunisés et états sur piste refusés. |
| AR06 | Modèle approuvé et effet mécanique natif, expiration, révision du modèle refusée. |
| AR07 | Carte de sauvegarde sans dégâts, cible synthétique et plusieurs attaques, état après échec confirmé. |
| AR08 | Double clic, F5, écriture interrompue, acquittement centre MJ. |
| AR09 | Désactivation, conflit Automate Damage, ancienne carte réservée : aucun total de caractéristiques aux PV. |
| AR10 | Deux MJ et un joueur ; seul le MJ élu applique, aucun code socket. |

Les tests Node simulent le DOM et les APIs natives. Aucun test réel dans Foundry n'est revendiqué.
