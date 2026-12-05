# Dialogue natif de dégâts — PF1AE 1.53.22

## Activation et utilisation

Foundry VTT 13 / PF1 11.11. Activer les automatisations génériques, les défenses automatiques et le réglage « Aperçu PF1AE dans le dialogue natif de dégâts » (désactivé par défaut). Le MJ élu dispose d'un panneau compagnon dans la fenêtre ApplyDamage de PF1, normalement ouverte par Maj+clic sur un bouton d'application de dégâts. Automate Damage et Improved Conditions ne sont pas pris en charge simultanément.

Le panneau est indépendant des champs du formulaire natif :

- Aperçu par cible et groupe de types : brut, après ratio, adaptation d'objet, immunité, résistance, vulnérabilité, RD, solidité, total final et distinction létal/non-létal. Il s'agit du résultat avant absorption par PV temporaires, pas d'une prévision garantie de perte de PV réels.
- Le bouton « Exceptions de défense » modifie les exceptions existantes de PF1AE, authentifiées par carte/index/Actor et empreinte de la source. Les exceptions sont persistantes pour cette combinaison exacte, pas pour toutes les attaques du personnage. Désélectionner toutes les options pour les supprimer. Une exception ne modifie pas les champs du formulaire PF1.
- Avec une seule cible native et le même token sélectionné, choisir un équipement, puis « Cibler cet objet ». Le panneau affiche alors le calcul de solidité de cet objet. Le ciblage reste actif comme dans 1.53.18. « Annuler le ciblage d'équipement » le retire. Le chemin de confirmation et les exceptions de matériau d'EQUIPPED-OBJECTS restent disponibles.
- « Appliquer avec PF1AE » demande une confirmation distincte. Cette voie utilise les dégâts d'origine de la carte, les défenses actuelles et les exceptions PF1AE ; **elle n'utilise pas les ajustements saisis dans les champs du formulaire natif**. Le bouton natif de PF1 conserve ces ajustements et son fonctionnement manuel. Quand un objet est ciblé, le pont natif bloque l'application corporelle ; annuler le ciblage pour reprendre l'application native. Le soin reste natif.

Aperçu multi-cible en lecture seule. La voie PF1AE exige une seule cible. Une carte obsolète, une source absente, des traits non pris en charge ou la variante blessures/vigueur peuvent empêcher le calcul. Ne pas déduire une provenance à partir du total ou du dernier jet.

## Contrat et sécurité

La documentation publique [ApplyDamage](https://foundryvtt_pathfinder1e.gitlab.io/foundryvtt-pathfinder1/classes/pf1.applications.ApplyDamage) et [hooks PF1](https://foundryvtt-pathfinder1-contribution-mcgreger-67ba139796b1797a73.gitlab.io/interfaces/hookEvents._types_.StaticCallbacks.html) décrit le dialogue natif et la préparation des options par cible. Le fichier source exact module/applications/apply-damage.mjs au tag v11.11 n'a pas été accessible lors de cet audit. Le panneau repose sur un contrat strict, vérifié à l'exécution : instance ApplyDamage, extraOptions.message/attackIndex et bouton d'origine authentifié par damageResolution.cardButtonArgs. À défaut de bouton, seuls un ratio et un booléen isCritical explicitement présents dans les options structurées sont acceptés. Les cibles doivent être accessibles dans la collection native targets. Si ces éléments sont absents, aucune application PF1AE. Un aperçu affiché ne garantit pas la disponibilité de la voie d'application.

Le pont Attack Outcomes existant doit être installé ; aucune nouvelle surcharge de l'accesseur non configurable ActorPF.applyDamage. La voie PF1AE ne coexiste pas avec un submit natif en cours. Elle compare à nouveau la carte, les cibles, le plan et les ressources après confirmation. Le dialogue natif est fermé, et la fermeture est vérifiée avant tout dégât. Une instance ne peut effectuer cette remise qu'une fois. L'ordre et la sémantique de fermeture/annulation de PF1 11.11 doivent être validés en jeu.

Les profils typés de régénération et les équipements sont délégués aux services existants. Pour les autres créatures compatibles, une application native par canal (létal d'abord si mixte) est effectuée sans rattacher les options d'une deuxième carte et sans deuxième calcul de défenses. Avant mutation : reçu persistant pending, revalidation du plan et des ressources. Après mutation : confirmation des PV, PV temporaires, dégâts non létaux et max, reçu applied, puis pont Attack Outcomes pour les événements corporels et dégâts massifs si les autres conditions sont réunies. Aucun multiplicateur critique n'est inventé. Aucune atomicité distribuée entre plusieurs mises à jour de documents ; toute divergence interrompt la voie, sans rejeu automatique.

Reçu incertain : inspecter les ressources dans Foundry. Le reçu bloque une nouvelle application **par ce panneau** au même Actor, même après rechargement ; il ne bloque pas toutes les autres méthodes natives ou externes. Le MJ peut l'acquitter après inspection, sans rejouer les dégâts. Registre borné à 2000, seuls les reçus terminés peuvent être évincés.

## API MJ

`const service = game.modules.get("pf1-automation-engine").api.nativeDamageDialog;`

- `isEnabled()`, `preview(app)` : aperçu en lecture seule de l'instance native.
- `apply(app,{adjudicated:true})` : confirmation et remise au chemin PF1AE ; aucune application en arrière-plan.
- `receipts()` : registre du chemin ordinaire.
- `await service.reviewPending({id,actorUuid,adjudicated:true})` : acquittement MJ, sans mutation de PV ni rejeu.
- `guardNativeApply(app)` : garde interne du pont natif, pas un Script Call.

## Validation réelle

| ID | Cas à vérifier |
|---|---|
| ND01 | Réglage désactivé : fenêtre native inchangée ; réglage activé : panneau FR/EN sur Maj+clic. |
| ND02 | Carte normale et critique, ratio 1 / 0,5 ; exactitude de la provenance disponible. |
| ND03 | RD, immunités, résistance et vulnérabilité, lignes et total concordants. |
| ND04 | Exception pour un Actor seulement, suppression, rechargement, carte modifiée refusée. |
| ND05 | Modification des champs natifs : les deux chemins restent explicitement distincts. |
| ND06 | Annulation de la confirmation et fermeture de la fenêtre native : aucun dégât ; chemin confirmé : une seule application. |
| ND07 | Multi-cible, modification des PV pendant confirmation, fermeture échouée : refus. |
| ND08 | Équipement sélectionné depuis le panneau, solidité, confirmation native bloquée, soin natif inchangé. |
| ND09 | Régénération typée, létal/non-létal mixte, PV temporaires, événements corporels et dégâts massifs. |
| ND10 | Interruption/rechargement : reçu pending, acquittement sans rejeu. |
| ND11 | Autre module de dégâts actif ou pont non installé : aucune application PF1AE. |

Les tests Node simulent les hooks, les documents et la fermeture. Ils ne constituent pas une validation réelle du rendu, des propriétés de la fenêtre ou du comportement natif de PF1 11.11.
