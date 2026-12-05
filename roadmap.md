# Roadmap — PF1 Automation Engine (historique détaillé)

> Depuis le 06/12/2026, [docs/ROADMAP.md](docs/ROADMAP.md) est la feuille de route **canonique** pour les priorités actuelles. [docs/STATUS.md](docs/STATUS.md) et [docs/HANDOVER.md](docs/HANDOVER.md) font foi pour la reprise. Le détail historique ci-dessous est conservé sans suppression, notamment les validations A–K, les sous-jalons et principes. Certaines anciennes sections de référence/prochaine action sont datées ; ne pas les interpréter comme le prochain travail actuel.

**Révision : 2 décembre 2026 — référence v1.53.24 publiée ; v1.53.25 correctif de validation**

Ce document est la référence de planification du projet. Les numéros de versions à venir sont prévisionnels ; les correctifs peuvent les décaler. Le [CHANGELOG](CHANGELOG.md) décrit les changements effectivement livrés, le [README](README.md) l'utilisation du module.

## 1. Objectifs et périmètre

Créer un moteur d'automatisation générique et autonome pour **Pathfinder 1re édition, Foundry VTT 13 (13.351) et PF1 11.11**, en remplaçant progressivement :

- **Automate Damage** : résolution des dégâts et des défenses.
- **Roll Bonuses** : modificateurs de jets, bonus conditionnels et propriétés des attaques.
- **Improved Conditions** : états et conséquences mécaniques.

Roll Bonuses est déjà désactivé dans l'environnement de la campagne. PF1AE doit fonctionner sans lui ; la lecture de ses anciennes données doit rester possible sans activer son module. Automate Damage ne doit pas effectuer une seconde résolution lorsque le moteur PF1AE est actif.

Le cœur PF1AE fournit des mécanismes génériques, API et événements utilisables depuis les Script Calls. Il ne contient pas la logique particulière d'un sort, don, poison ou aptitude ; ces configurations sont laissées aux objets/scripts de la campagne et ne bloquent pas les jalons du moteur. Les validations des primitives restent nécessaires.

PF1 Firearms and Reload, PF1 Waters et PF1 Skull & Shackles restent des modules spécialisés indépendants. Koboldworks Resting est conservé tant que son remplacement n'est pas explicitement décidé.

## 2. Situation de référence

La [v1.53.1](https://github.com/Caelvanost/pf1-automation-engine/releases/tag/v1.53.1) est publiée ; le workflow de publication a réussi. Le développement poursuit le jalon 1.53. Les validations manuelles A–K restent inchangées. Les tests simulés ne constituent pas une validation dans Foundry.

| Fonctionnalité | Statut |
|---|---|
| Résolution des attaques et sauvegardes | Implémentée |
| Événements et appels de scripts génériques | Implémentés |
| Portée et incréments, tir en mêlée, position surélevée | Implémentés |
| Couverture, couverture directionnelle, combat sous-marin | Implémentés |
| Multiplicateur de dégâts | Validé en jeu (1.50.5) |
| Dégâts et défenses élémentaires de base, RD simple, dialogue manuel | Validés en jeu (11 tests, 1.50.5) |
| RD/argent | Validée en jeu (1.51.1) |
| Autres RD, alignements et combinaisons ET/OU | Validés en jeu : A01–A11, B01–B09, C01–C10 ; exceptions hors cahier à traiter |
| Capture persistante des attaques | Validée en jeu : D01–D07 |
| Armes naturelles et projectiles | Validés en jeu : E01–E10 et F01–F14 |
| Solidité | À valider |
| Caractéristiques | API pertes, soins, pénalités et seuils ; validation réelle reportée |
| Propriétés et altération des munitions | Validées en jeu : 9/9 scénarios de base |
| États de santé et conditions génériques | Partiel |
| Gestion générique des bonus conditionnels | À développer |

Le cahier de tests A à K (106 scénarios) couvre les versions 1.51.x et 1.52.0. Le groupe L (14 scénarios) couvre les propriétés et bonus de munitions. Conserver les résultats détaillés ; ne pas assimiler un test non réalisé à un succès. Les tests exploratoires de seuils critiques et de repos servent à identifier ce que PF1AE doit compléter.

## 3. Vue d'ensemble des jalons

| Version | Jalon | Statut |
|---|---|---|
| 1.52 | Moteurs de caractéristiques et munitions | Développement prioritaire clos — validations reportées |
| 1.53 | Remplacement d'Automate Damage | En cours |
| 1.54 | Moteur générique de bonus et de conditions | Planifié |
| 1.55 | Automatisation avancée des attaques et des dégâts | Planifié |
| 1.56 | Compétences, caractéristiques et sauvegardes | Planifié |
| 1.57 | Magie et lancement de sorts | Planifié |
| 1.58 | Finalisation du remplacement de Roll Bonuses | Planifié |
| 1.59 | Restrictions d'action et de déplacement | Planifié |
| 1.60 | Surprise et conditions de combat | Planifié |
| 1.61 | Confusion et autres états complexes | Planifié |
| 1.62 | Finalisation du remplacement d'Improved Conditions | Planifié |
| 1.63 | Validation globale et multijoueur | Planifié |
| 2.0 | Première version stable complète | Objectif |

## 4. Jalon 1.52 — Affaiblissements et munitions

| Version | Fonctionnalité | Statut |
|---|---|---|
| 1.52.0 | API native des affaiblissements | Implémentée |
| 1.52.1 | Propriétés et bonus des munitions | Implémentés |
| 1.52.2 | Correction des fiches de munitions | Implémentée |
| 1.52.3 | Compatibilité sans Roll Bonuses | Publiée |
| 1.52.4 | Présentation native des munitions et suppression du doublon de maître | Validée en jeu |
| 1.52.5 | Libellé natif des bonus de munition | Publiée |
| 1.52.6 | Catalogues natifs distincts des matériaux de munition | Implémentée — validation du rendu requise |
| 1.52.7 | Conservation des identifiants Argent / Argent alchimique | Implémentée — validation du rendu requise |
| 1.52.8 | Détection native des types de créatures (correctif I02) | Publiée — retest différé |
| 1.52.9 | Registre natif expérimental des dégâts de caractéristiques (12 types) | Publiée — rendu natif à valider |
| 1.52.10 | Affaiblissements depuis les cartes de chat (PV séparés, adjudication explicite des sauvegardes, immunités et permissions) | Publiée — validation en jeu requise |
| 1.52.11 | Pénalités par source et durée (API, cumul explicite, gestionnaire de durée natif du module) | Publiée — intégration aux actions et validation requises |
| 1.52.12 | Seuils critiques de caractéristiques (API, états natifs opt-in, distinction affaiblissement/diminution) | Publiée — validation du schéma préparé et restrictions d’immobilité à compléter |
| 1.52.13 | Restauration depuis les cartes et audit du repos natif (sans double soin) | Publiée — types visibles après activation, calculs à valider |
| 1.52.14 | Présentation du sélecteur de caractéristiques, icônes locales et défilement | Implémentée — rendu natif à vérifier |

- [ ] Confirmer l'affichage du panneau Butin/Munitions, la sauvegarde et la persistance après F5 avec Roll Bonuses désactivé.
- [ ] Valider le non-cumul lanceur/projectile, la qualité de maître, les critiques, les multiplicateurs, les RD et l'interaction PF1FR.
- [ ] Vérifier les schémas natifs PF1 11.11 et les identifiants de traits, ainsi que l'application de damage, drain et userPenalty.
- [ ] Séparer les pertes de caractéristiques des pertes de PV ; assurer l'application asynchrone fiable, les permissions et la prévention des doublons.
- [ ] Développer les durées, sources, immunités et récupérations sans dupliquer les calculs natifs.

Versions 1.52.15 à 1.52.20 : itérations expérimentales du sélecteur et de l'application native des types historiques. En 1.52.21, retrait de cette interface pour les nouvelles configurations ; compatibilité historique maintenue jusqu'à 1.53.3, puis supprimée en 1.53.4. Les mécanismes de caractéristiques sont exposés par API et scripts. Les recettes spécifiques (poisons, sorts, capacités) sont reportées et ne conditionnent pas le passage en 1.53. Les validations I/J/K, les seuils et le repos restent à vérifier ; aucune validation supplémentaire n'est revendiquée. Voir [DAMAGE-RESOLUTION](docs/DAMAGE-RESOLUTION.md).

### Validation réelle des munitions — 9/9

Résultats communiqués par l'utilisateur dans son environnement Foundry VTT 13 / PF1 11.11, Roll Bonuses désactivé :

- [x] Affichage des nouveaux champs dans Butin/Munitions.
- [x] Enregistrement et persistance après F5.
- [x] Application du bonus d'altération à l'attaque.
- [x] Application du bonus d'altération aux dégâts.
- [x] Non-cumul des altérations du lanceur et du projectile.
- [x] Non-cumul de la qualité de maître et de l'altération.
- [x] Multiplication correcte sur les critiques.
- [x] Contournement des RD par les munitions.
- [x] Compatibilité avec PF1 Firearms and Reload.

Validation du périmètre de base seulement : ne vaut pas validation exhaustive des 14 cas L, des matériaux personnalisés, de toutes les RD et combinaisons de munitions, de la migration historique ou du multijoueur. Les bonus avancés des munitions restent planifiés en 1.55.3.

### Campagne de validation A–K — état au 29 novembre 2026

Source : cahier PDF de validation v1.52.0 complété et transmis par l'utilisateur. La version installée exacte au moment de chaque essai n'est pas renseignée. Les champs « OK » seuls font foi ; aucun échec ni résultat obtenu ou observation renseignés. Les quatre cases de préparation sont cochées. Ne pas additionner les neuf validations de munitions précédemment communiquées au nombre de scénarios de ce cahier.

| Groupe | Validés | Échecs | Non testés | IDs validés |
|---|---:|---:|---:|---|
| A — RD de matériaux | 11 | 0 | 0 | A01–A11 |
| B — Alignements | 9 | 0 | 0 | B01–B09 |
| C — RD combinées | 10 | 0 | 0 | C01–C10 |
| D — Capture persistante | 7 | 0 | 0 | D01–D07 |
| E — Armes naturelles | 10 | 0 | 0 | E01–E10 |
| F — Projectiles, armes de jet, PF1FR | 14 | 0 | 0 | F01–F14 |
| G — Solidité des créatures | 0 | 0 | 10 | — |
| H — Objets inanimés | 1 | 0 | 6 | H04 |
| I — Affaiblissements | 0 | 0 | 15 | — |
| J — Immunités | 0 | 0 | 7 | — |
| K — Seuils critiques et repos | 0 | 0 | 6 | — |
| **Total** | **62** | **0** | **44** | **62/106 (58,5 %)** |

Le deuxième cahier transmis valide F08–F14 (armes à feu, arme de jet, consommation, persistance du projectile et long feu). H04 confirmé en jeu après configuration native du type et du coût en munitions dans l'action de tir ; aucun changement mécanique. I02 bloqué par `unverified-ability-immunity` en 1.52.7, correctif 1.52.8 publié. Retest I02 et essais manuels I/J/K reportés après intégration chat 1.52.10, sans marquer les cas non réalisés comme validés. Les 44 cas non validés incluent ce cas bloqué ; aucun autre résultat n'est présumé. Le cahier prioritaire de 21 cas (19 du cahier A–K + 2 matériaux) sert à alléger les essais ; 26 cas secondaires sont reportés, non validés. La validation des cas listés ne couvre pas toutes les exceptions ni toutes les combinaisons possibles. La v1.52.6 est publiée ; la concordance des deux catalogues natifs de matériaux et leurs migrations restent à vérifier séparément.

## 5. Jalon 1.53 — Remplacement d'Automate Damage

### Sous-jalon 1.53.0 — Types physiques simultanés

Implémenté : une composante contondante/perforante/tranchante simultanée conserve son montant unique, ses types complets et les RD ET/OU. Immunité uniquement si tous les types sont couverts. RD une seule fois pour des composantes distinctes à RD effective identique. Les cas différents, les mélanges physique/énergie dans un seul jet et les types alternatifs non résolus restent à arbitrer. Tests simulés ajoutés ; validation native en jeu requise. Prochains sous-jalons : précision et immunités aux critiques, létal/non létal, exceptions génériques, types personnalisés, niveaux négatifs, régénération et solidité selon les données natives disponibles.

### Sous-jalon 1.53.1 — Immunité à la précision

Le test utilisateur confirme que PF1 ne traite pas nativement cette immunité. Implémentation de l'exclusion des composantes `precision` pour l'immunité standard explicite `di`, avant regroupement/demi-dégâts/défenses, sans dupliquer les jets natifs. Validation utilisateur le 1 décembre 2026 sous Foundry 13.351 / PF1 11.11 / PF1AE 1.53.1, défenses automatiques activées et Automate Damage désactivé : 10 perforants → 10, 10 perforants/précision → 0, 8 perforants + 12 perforants/précision → 8. Trait natif `di.standard` et modificateur `precision` confirmés. Dialogue manuel, exceptions conditionnelles et autres modificateurs restent distincts. Aucune logique de sort ou capacité spécifique.

### Sous-jalon 1.53.2 — Immunité aux dégâts supplémentaires de critique

Défense explicite sur Actor `criticalDamageImmunity` et API MJ. Le moteur conserve les jets normaux et applique ensuite les autres défenses. Les suppléments exclusivement critiques, les conditionnels et l'absence de provenance nécessitent un arbitrage ; la confirmation native et les effets spécifiques restent indépendants. Tests simulés ajoutés. Validation utilisateur C01–C07 confirmée le 2 décembre 2026 : attaque normale 10, critique sans immunité 20, critique ×2/×3 immunisé 10, critique + précision 15, double immunité 10, RD 5 5. Les suppléments critiques indépendants restent à arbitrer. Le jalon n'invente pas de type de dégâts ni de logique par aptitude.

### Sous-jalon 1.53.3 — Configuration de l'immunité aux critiques

Case indépendante du formulaire natif, dans le menu des immunités aux dégâts d'un Actor ; réutilisation du flag historique et de l'API MJ, enregistrement immédiat. Rendu simulé, vérification en jeu requise. Létal/non létal décalé à 1.53.9.

### Sous-jalon 1.53.4 — Retrait du registre historique

Les types de caractéristiques ne sont plus enregistrés, même avec une ancienne préférence de monde. Suppression du réglage, des icônes et des chemins de traitement des anciennes cartes. Les API génériques de caractéristiques et les défenses actuelles sont conservées. Aucun objet ancien à maintenir selon le MJ ; aucune migration PF1AE prévue. Validation de l'absence des entrées en jeu à effectuer.

### Sous-jalon 1.53.5 — Affichage de l'immunité aux critiques sur la fiche

Libellé « Coups critiques » dans la section d'immunités aux dégâts ancrée par `@traits.di.total`. Affichage uniquement, sans mutation du trait natif ni registre. Flag et case existants conservés, tests DOM simulés ; rendu réel à vérifier. Létal/non létal décalé à 1.53.9.

### Sous-jalon 1.53.6 — Case d'immunité aux critiques directement sur la fiche

Contrôle unique sous la section des immunités de dégâts, visible même décoché, enregistrement immédiat par le MJ. Retrait de l'ancien contrôle du menu et du libellé redondant ; aucun changement mécanique. Tests DOM simulés, validation en jeu requise. Létal/non létal décalé à 1.53.9.

### Sous-jalon 1.53.7 — Correctif d'affichage des critiques

Repères exacts observés dans AltNPCSheetPF : lien `data-for="system.traits.di"` et conteneur `data-tooltip-extended="damageImmunity"`. Insertion après le trait, y compris si Solidité sépare immunités et vulnérabilités. Tests DOM issus du diagnostic, validation réelle Alt et native requise.

### Sous-jalon 1.53.8 — Présentation de la case critique

Affichage de la case confirmé par le MJ sous Alt Character Sheet en 1.53.7. Correction CSS : le libellé couvre les trois colonnes internes du trait, texte sans retour à la ligne et case à droite. La grille extérieure et le moteur sont inchangés. Validation visuelle requise. Létal/non létal décalé à 1.53.9.

### Sous-jalon 1.53.9 — Létal/non létal mixte

Plan de calcul des deux canaux sur les jets évalués, application native séparée après confirmation MJ pour un token contrôlé. Les défenses partagées et arrondis dont l'allocation est ambiguë restent à arbitrer ; pas de double RD ou résistance. Aucun remplacement du mécanisme natif de santé, ni double événement d'attaque confirmé. Tests simulés ajoutés ; validation native requise.

### Sous-jalon 1.53.10 — Priorité de réduction létale

Décision MJ : pour toute défense commune, absorber d'abord les dégâts létaux admissibles, puis les non létaux. Demi-dégâts : arrondir la part létale vers le bas et affecter le reste à la part non létale. NL11 et NL12 ne nécessitent plus d'arbitrage dans ces conditions. NL01–NL12 de la 1.53.9 validés par le MJ le 2 décembre 2026 ; nouvelles répartitions et cas de débordement à vérifier. Les exceptions génériques passent à 1.53.11.

### Sous-jalon 1.53.11 — Arrondi indépendant

Convention MJ : chaque instance est arrondie vers le bas avant regroupement. Demi-dégâts, réduction de moitié aux objets et vulnérabilité fractionnaire sans report entre instances. NL12 devient 2 létaux + 1 non létal ; priorité létale des défenses communes conservée. Le bouton natif peut afficher un total différent. Validation réelle requise ; exceptions génériques en 1.53.12.

### Sous-jalon 1.53.12 — Exceptions génériques

API MJ élu, registre de monde limité et explicite, identité de carte/attaque/cible/source et jets vérifiés. Exceptions par ID de type pour immunités, vulnérabilités, résistances ; RD et solidité globales ou typées, immunité critique des créatures. Pas de mutation Actor, pas de logique d'aptitude. Validation réelle requise. Prochain chantier : types personnalisés.

### Sous-jalon 1.53.13 — Types de dégâts personnalisés natifs

Audit du ZIP PF1 11.11 fourni (sources de pf1.js.map). Utilisation exclusive du registre natif et des catégories déclarées ; types libres sans catégorie reconnus par chaîne exacte, immunité libre explicite, pas de déduction de catégorie ou de parsing des défenses textuelles. Les résistances nécessitent une catégorie énergie enregistrée ; polarité positive/négative et vulnérabilités non énergétiques à arbitrer. Les exceptions de la 1.53.12 utilisent les mêmes identifiants. Tests simulés ajoutés ; validation native requise. Prochain chantier : niveaux négatifs (audit natif préalable).

### Sous-jalon 1.53.14 — Niveaux négatifs : socle générique

Audit du tag PF1 11.11 : conservation exclusive de `system.attributes.energyDrain` pour les malus et la santé. API MJ élu, registre de monde par Actor exact, sources temporaires et permanentes, échéances et résultats de sauvegarde individuels explicitement arbitrés, rapprochement des écritures incertaines. Aucun nouveau type de dégâts, aucune application directe de PV, aucun jet autonome. Tests simulés ; la validation en jeu doit confirmer le compteur natif, les immunités, les permissions et le seuil des DV. Automatisation des échéances/sauvegardes et synchronisation de la mort à traiter ensuite ; ne pas passer à la régénération avant cet audit. Voir [NEGATIVE-LEVELS](docs/NEGATIVE-LEVELS.md).

### Sous-jalon 1.53.15 — Récupération et seuil létal natifs

Automatisation opt-in des échéances du registre, jets de Vigueur natifs séparés par niveau (reçu avant premier jet et résultats persistants), modes de récupération existants, état Mort au seuil des DV et synchronisation combat via le service existant. Aucun rejeu automatique après interruption, ni suppression de Mort. Validation réelle de l'API native et des conventions de traitement requise ; pas de validation revendiquée. Le prochain chantier sera la régénération et la guérison accélérée après revue.

### Sous-jalon 1.53.16 — Soins périodiques natifs

Audit PF1 11.11 : propriétés textuelles et API native de soins. Guérison accélérée et régénération configurées explicitement par le MJ, soins au début du tour, budget commun létal/non létal, suspension manuelle, reçus persistants et coordination saignement/agonie. Aucun parsing de texte ni automatisation de la mort des régénérants. Validation réelle requise. Prochain sous-jalon : preuve de dégâts typés après défenses, suppression de la régénération sur le round suivant et intégration des états de santé. Voir [PERIODIC-HEALING](docs/PERIODIC-HEALING.md).

### Sous-jalon 1.53.17 — Régénération et dégâts neutralisants

Profil opt-in avec types exacts, application contrôlée de cartes vérifiées après défenses, fenêtre de suspension persistante et protection contre la mort par seuil de PV dans le moteur de santé. Les cas non vérifiables restent manuels, sans résurrection. Les événements d'attaque associés au chemin de carte contrôlé, les autres causes de mort et la validation réelle demeurent à examiner. Voir [PERIODIC-HEALING](docs/PERIODIC-HEALING.md).

### Sous-jalon 1.53.18 — Ciblage d'équipements depuis le token

Priorité demandée par le MJ : HUD contextuel, cible exacte token/Actor/Item et application des dégâts de carte aux PV natifs de l'objet, aperçu de solidité et choix de destruction. Les piles, artefacts, cas ambigus et cartes non vérifiées restent manuels. Les interactions de régénération restantes (événements, soins externes, dégâts périodiques et interruptions) sont maintenues dans la roadmap ; validation réelle du ciblage requise. Voir [EQUIPPED-OBJECTS](docs/EQUIPPED-OBJECTS.md).

### Sous-jalon 1.53.19 — Intégrations restantes de la régénération

Corrélation des soins locaux du MJ sans baisse de ressources, chemin contrôlé du saignement avec politique explicite, acquittement des reçus incertains, pont d'événements d'attaque après dégâts contrôlés, revue des fenêtres interrompues. Les autres dégâts périodiques, écritures distantes/ambiguës et critiques sans multiplicateur vérifié restent manuels. Validation réelle requise. Prochain chantier : règles d'objets particulières, événements spécifiques aux objets, puis dégâts massifs et dialogue natif.

### Sous-jalon 1.53.20 — Matériaux et événements des objets

Durabilité préparée native, vérification adamantium/altération, exceptions de matériau par application, reçus persistants et événements de dégâts à l'objet distincts des dégâts corporels. État Brisé natif et choix de destruction selon le seuil de manœuvre ; excédent exposé, pas de transfert automatique ni de BMO. Validation en jeu et cas particuliers encore ouverts. Prochain chantier : dégâts massifs et règles optionnelles, puis dialogue natif.

### Sous-jalon 1.53.21 — Dégâts massifs

Règle PF1 optionnelle, réglage désactivé par défaut, seuil et DD configurables, preuve d'une attaque unique, Vigueur natif, immunités et régénération, reçus avant jet/Mort, hook générique. Les sources sans preuve suffisante et variantes de santé restent manuelles ; validation réelle requise. Prochain chantier : dialogue natif d'application des dégâts et validation/migration avant jalon 1.54. Voir [MASSIVE-DAMAGE](docs/MASSIVE-DAMAGE.md).

### Sous-jalon 1.53.22 — Dialogue natif compagnon

Aperçu opt-in par type/cible, exceptions persistantes de carte, ciblage d'équipement, application exclusive après fermeture du formulaire natif, délégation aux services de régénération/objets, reçus de dégâts ordinaires et notifications existantes. Pas de reprise des ajustements manuels natifs ; preuve exacte obligatoire. Validation réelle du dialogue, autres variantes et migration restent ouvertes avant clôture 1.53. Voir [NATIVE-DAMAGE-DIALOG](docs/NATIVE-DAMAGE-DIALOG.md).

### Sous-jalon 1.53.23 — Consolidation et centre MJ

Vue commune de sept registres, acquittements délégués et protection des reçus anciens, contrôle des états et de la migration, notifications massiveDamage:saved/death et catalogue des abonnements. Les schémas et historiques sont conservés. Index des API et scénarios de validation dans [REVIEW-CENTRE](docs/REVIEW-CENTRE.md). La consolidation ne vaut pas validation réelle exhaustive. Le passage au jalon 1.54 est préparé ; restent à tester les parcours natifs et les interactions manuelles reportées.

### Sous-jalon 1.53.24 — Résultats natifs : Effet, État préjudiciable, affaiblissement

Priorité demandée par le MJ avant 1.54 : deux sections sous les dégâts dans l'onglet Résultats, configuration par action, boutons manuels par cible dans la carte, six types d'affaiblissement restaurés dans les instances natives, applications PV/caractéristiques distinctes. Réutilisation des API de dégâts, conditions et modèles d'effets, reçus dans le centre MJ. Validation native requise ; pistes de conditions, sélection compendium plus ergonomique, durées formulées, résultats de sauvegarde vérifiés, multi-cibles et autres opérations restent à examiner. Voir [ACTION-RESULTS](docs/ACTION-RESULTS.md).

### Sous-jalon 1.53.25 — Validation réelle : BUG-001

Le filtre de durabilité excluait les équipements intacts dont PF1 11.11 omet l'offset source par défaut. Correction ciblée, diagnostics des exclusions et test de première application. Retester sélection, application et persistance après F5 ; les autres évolutions sont reportées jusqu'aux retours de validation.

### Périmètre

- [x] Dégâts physiques et énergétiques de base.
- [x] RD simples.
- [x] Résistances et immunités énergétiques.
- [x] Vulnérabilités simples.
- [x] RD combinées, matériaux et alignements pour les scénarios A à C (30/30) ; cas supplémentaires hors périmètre à traiter séparément.
- [x] Armes naturelles et munitions pour les scénarios E01–E10 et F01–F14 ; exceptions hors cahier non couvertes.
- [ ] Solidité des objets et créatures (tests requis).
- [ ] Dégâts mixtes et types multiples — physiques simultanés implémentés en 1.53.0, validation réelle et cas ambigus restants.
- [x] Dégâts de précision — immunité explicite validée sur les trois cas directs ; exceptions conditionnelles et dialogue manuel hors validation.
- [x] Immunités aux coups critiques — défense explicite et supplément standard validés C01–C07 (7/7) ; suppléments indépendants hors validation.
- [x] Dégâts létaux et non létaux mixtes — NL01–NL12 validés en 1.53.9 (NL11–12 : blocages attendus). Convention de priorité létale implémentée en 1.53.10 ; nouveau résultat des deux cas à valider. Dialogue manuel et variantes hors périmètre.
- [ ] Types de dégâts personnalisés natifs — registre et immunité libre exacte pris en charge en 1.53.13 ; validation réelle et catégories non déterminées à arbitrer.
- [ ] Dégâts et diminutions de caractéristiques — API génériques implémentées en 1.52, validation reportée ; scripts de capacités hors périmètre du cœur.
- [ ] Niveaux négatifs temporaires et permanents — API et suivi explicite en 1.53.14, récupération/seuil létal opt-in en 1.53.15 ; validation réelle et protections conditionnelles restantes.
- [ ] Régénération et guérison accélérée — socle de soins en 1.53.16, neutralisation vérifiée et protection HP opt-in en 1.53.17, interactions locales/saignement/événements en 1.53.19 ; validation réelle et autres chemins externes à examiner.
- [ ] Exceptions configurables aux défenses — API générique et liaison carte/attaque/cible implémentées en 1.53.12 ; EX01–EX10 reportés à un besoin réel par décision du MJ, non validés.
- [ ] Dégâts aux objets d'inventaire — ciblage HUD en 1.53.18, exceptions de matériau et événements/reçus en 1.53.20 ; validation réelle, cas particuliers et dialogue manuel restants.
- [ ] Dégâts massifs et règles optionnelles — socle opt-in en 1.53.21, Script Calls saved/death en 1.53.23 ; validation réelle et autres variantes à examiner.
- [ ] Compatibilité complète avec le dialogue natif (fonctionnement de base déjà validé).
- [ ] Migration des anciennes configurations.
- [ ] Validation multijoueur.

**Clôture :** Automate Damage peut être désactivé sans perte des fonctionnalités nécessaires à la campagne. Les coches indiquent une validation du périmètre de base et non de toutes les combinaisons possibles.

## 6. Jalon 1.54 — Moteur générique de bonus

Socle du remplacement de Roll Bonuses : règles déclaratives configurées directement depuis les objets, sans code spécifique par don, sort ou aptitude.

### Sources

| Source | Activation prévue |
|---|---|
| Don | Permanente ou conditionnelle |
| Aptitude de classe | Permanente, active ou consommable |
| Buff | Activation et durée |
| Équipement | Port ou utilisation |
| Arme | Propriétés permanentes ou temporaires |
| Munition | Projectile effectivement utilisé |
| Sort | Effets et durée |
| Trait racial | Selon ses conditions |

### Filtres

Actions, objets, groupes et types d'armes, armes spécifiques, types de dégâts, écoles et registres de magie, types/sous-types de créatures, alignements, tokens, distances, états et autres contextes. Conditions combinables par ET/OU. Cibles persistantes identifiées sans ambiguïté ; ne pas présumer que toutes les cibles d'une attaque multiple partagent les mêmes conditions.

### Cumul

| Catégorie | Règle générale |
|---|---|
| Altération, moral, compétence, intuition, chance | Non cumulables au sein de chaque type |
| Sacré / malfaisant | Non cumulables au sein du même type |
| Circonstance | Cumulable si circonstances distinctes |
| Esquive | Cumulable |
| Sans type | Généralement cumulable, sauf même source |

Respecter les exceptions PF1, les bonus déjà pris en charge par le système et la distinction entre bonus et pénalités.

### Livrables

- [ ] Modèle versionné de règles déclaratives : source, activation, filtres, conditions, valeur/formule, type de bonus, cible et durée.
- [ ] Évaluation des conditions et résolution du cumul avec provenance de chaque modificateur.
- [ ] Interface de configuration dans les objets et actions, compatible avec les changements natifs.
- [ ] API d'évaluation et d'explication des bonus, diagnostics et permissions.
- [ ] Injection dans les jets natifs au bon moment ; pas de double calcul ni de nouveau jet inutile.

Exemple de configuration : entraînement martial permanent, conditions « attaque d'arme ET groupe haches », bonus sans type +1 à l'attaque et +1 aux dégâts. Valeurs fixes ou formules issues des données de l'acteur.

## 7. Jalon 1.55 — Attaques et dégâts avancés

| Sous-jalon | Fonctionnalité |
|---|---|
| 1.55.0 | Bonus conditionnels d'attaque |
| 1.55.1 | Bonus de dégâts typés et formules |
| 1.55.2 | Altérations dynamiques et temporaires |
| 1.55.3 | Propriétés supplémentaires des munitions (bonus personnalisés, fléau, notes) |
| 1.55.4 | Plages et multiplicateurs de critique |
| 1.55.5 | Modification des dés de dégâts |
| 1.55.6 | Taille effective des armes |
| 1.55.7 | Substitution de caractéristique |
| 1.55.8 | Fortune, infortune et relances |
| 1.55.9 | Prise en tenaille et exceptions |

Cas de validation du moteur, et non fonctionnalités codées individuellement :

| Capacité | Mécanisme générique |
|---|---|
| Arme de prédilection | Bonus d'attaque filtré par arme |
| Spécialisation martiale | Bonus de dégâts filtré par arme |
| Attaque en finesse | Substitution Force/Dextérité |
| Arme agile | Dextérité aux dégâts |
| Science du critique | Modification de la plage de critique |
| Frappe décisive | Multiplication des dés de base |
| Fléau | Bonus conditionnel selon la créature |
| Châtiment du Mal | Bonus conditionnels contre une cible persistante |
| Entraînement aux armes | Bonus par groupe d'armes |
| Lames de plomb | Augmentation de taille effective |

## 8. Jalon 1.56 — Compétences, caractéristiques et sauvegardes

| Sous-jalon | Fonctionnalité |
|---|---|
| 1.56.0 | Bonus conditionnels aux compétences |
| 1.56.1 | Bonus aux tests de caractéristiques |
| 1.56.2 | Bonus aux sauvegardes |
| 1.56.3 | Bonus à l'initiative |
| 1.56.4 | Substitution de compétences |
| 1.56.5 | Utilisation sans formation et rangs effectifs |
| 1.56.6 | Faire 10 et exceptions |
| 1.56.7 | Dés supplémentaires et inspiration |
| 1.56.8 | Fortune et infortune sur les autres jets |

Gérer les équivalences de compétences, la substitution de caractéristique, les bonus circonstanciels. Réutiliser les sauvegardes conditionnelles et auras passives existantes.

## 9. Jalon 1.57 — Magie et lancement de sorts

| Sous-jalon | Fonctionnalité |
|---|---|
| 1.57.0 | Bonus conditionnels au DD |
| 1.57.1 | Modification du niveau de lanceur de sorts |
| 1.57.2 | Bonus aux tests de concentration |
| 1.57.3 | Bonus aux tests de pénétration de résistance à la magie |
| 1.57.4 | Filtres par école et sous-école |
| 1.57.5 | Filtres par registre de sort |
| 1.57.6 | Maximisation et transformation des dés |
| 1.57.7 | Modificateurs conditionnels de portée et de durée |
| 1.57.8 | Interactions avec les effets et sauvegardes existants |

Cas de validation : École renforcée, École supérieure, Spécialisation de sort, Affinité élémentaire et autres aptitudes modifiant les paramètres d'un sort.

## 10. Jalon 1.58 — Finalisation du remplacement de Roll Bonuses

Comparer systématiquement le périmètre de PF1AE au [dépôt Roll Bonuses](https://github.com/dmrickey/fvtt-ckl-roll-bonuses), notamment ses sources et la documentation de son compendium (le README historique est incomplet).

- [ ] Bonus d'attaque, dégâts et propriétés des munitions.
- [ ] Bonus ciblés, conditions, filtres et exceptions.
- [ ] Critiques, modification des dés, taille effective.
- [ ] Finesse, maniement, substitutions et caractéristiques.
- [ ] Fortune, infortune et relances.
- [ ] Compétences, initiative et sauvegardes.
- [ ] Paramètres des sorts.
- [ ] Notes d'effets intégrées aux cartes natives.
- [ ] Migration des flags, formules, sources et cibles ; rapport des éléments convertis, inconnus et en conflit.
- [ ] Audit des fonctions déjà natives PF1 : ne pas les dupliquer.
- [ ] Validation des configurations utilisées dans la campagne, avec Roll Bonuses désactivé.

Les données historiques ne seront pas supprimées automatiquement. Les flags d'un module inactif doivent être lus directement dans les données du document, sans appeler getFlag sur un scope inactif. Les migrations complexes ne doivent pas silencieusement modifier le sens d'une formule.

**Clôture :** Roll Bonuses peut être définitivement désinstallé sans perte des mécanismes de jeu utilisés par les personnages.

## 11. Jalons 1.59 à 1.62 — Conditions et restrictions

### 1.59 — Restrictions d'action et de déplacement

- [ ] Actions autorisées/interdites par état.
- [ ] Déplacement maximal et modes de déplacement.
- [ ] Attaques d'opportunité et exceptions temporaires.

### 1.60 — Surprise et combat

- [ ] Round de surprise et personnages surpris.
- [ ] Prise au dépourvu et perte du bonus de Dextérité à la CA.
- [ ] Exceptions aux règles et synchronisation avec les états natifs.

### 1.61 — États complexes

- [ ] Confusion.
- [ ] Fascination, terreur, fuite.
- [ ] Nausée, paralysie.
- [ ] Autres conséquences mécaniques dépassant les simples modificateurs numériques.

### 1.62 — Remplacement d'Improved Conditions

- [ ] Audit des conditions natives, de leurs effets, interactions, durées et suppressions.
- [ ] Réutilisation du registre générique existant ; pas de deuxième système concurrent.
- [ ] Validation et migration des configurations historiques.

## 12. Jalon 1.63 et version 2.0 — Stabilisation

- [ ] Multijoueur, plusieurs joueurs et MJ.
- [ ] Permissions et exécution des scripts.
- [ ] Persistance après F5, reconnexion et changement de scène.
- [ ] Acteurs liés et non liés.
- [ ] Effets concurrents et sources multiples.
- [ ] Prévention des doubles applications.
- [ ] Compatibilité PF1FR, PF1 Waters et PF1 Skull & Shackles.
- [ ] Performances avec de nombreux acteurs et effets actifs.
- [ ] Documentation des API et exemples de Script Calls — index du périmètre santé/dégâts et catalogue en 1.53.23 ; validation et recettes restantes.
- [ ] Nettoyage du code historique et des tests obsolètes après audit (sept suites historiques actuellement hors gate de publication).

Architecture cible : PF1AE rassemble dégâts, bonus, conditions, événements, effets et API/scripts ; les modules spécialisés demeurent indépendants. La version 2.0 est un objectif de stabilité après validation réelle, pas une échéance annoncée.

## 13. Principes permanents

- **Pas de rétrocompatibilité avec les anciennes versions de PF1AE par défaut.** Privilégier une architecture propre ; retirer les réglages, API, types et chemins devenus obsolètes, sans conserver de couches de compatibilité ni écrire de migration PF1AE sauf demande explicite. Le MJ adaptera manuellement les anciens objets/scripts. Ne pas effacer de données de monde automatiquement. Cette règle ne supprime pas les exigences de compatibilité avec Foundry/PF1 ou les intégrations/imports de modules tiers prévues dans cette roadmap.

- Pathfinder 1re édition : s'appuyer sur les règles officielles et la documentation française ; distinguer règles, conventions techniques et exceptions.
- Foundry VTT 13 / PF1 11.11 : vérifier les API, hooks et modèles natifs avant d'ajouter un adaptateur. Si les données sont insuffisantes, signaler la limite et demander un arbitrage plutôt que deviner.
- Priorité au natif : pas de recalcul redondant des statistiques, pas de relance de dés pour corriger un bonus.
- Neutralité : aucun don, sort ou aptitude de classe codé individuellement dans le moteur ; utiliser des mécanismes génériques configurables depuis les objets et actions.
- Exploiter les Script Calls natifs : Utilisation (avec attacks), Après utilisation, Basculer (avec state). Fournir le script complet prêt à copier-coller lorsque sa modification est demandée.
- Extensibilité : API et événements génériques, interfaces françaises et anglaises.
- Discrétion de l'interface : privilégier les libellés, sections, styles et comportements natifs de PF1. Ne pas préfixer les champs, bonus de jets, infobulles ou boutons usuels par « PF1AE ». Réserver le nom du module aux paramètres de configuration, informations de compatibilité, diagnostics et erreurs lorsque l'identification de la source est utile. Conserver la provenance technique dans les données et logs sans l'imposer aux joueurs.
- Persistance, provenance et permissions ; traiter explicitement les risques de concurrence entre clients.
- Autonomie : aucune dépendance obligatoire à Roll Bonuses, Automate Damage ou Improved Conditions.
- À chaque mise à jour fonctionnelle : tests de régression, changelog, manifeste versionné, release GitHub avec ZIP installable référencé dans module.json, suppression des branches de développement inutilisées.
- Ne pas déclarer une fonctionnalité validée en jeu sur la seule base de tests simulés. Documenter les limites et les cas reportés.

## 14. Prochaine action

Campagne A–K : 62/106 validés, groupes A à F et H04 confirmés. La 1.52.10 implémente l’application séparée depuis les cartes, avec adjudication explicite des sauvegardes et critiques par le MJ, sans déduire automatiquement le résultat. Valider d’abord le registre dans le sélecteur, une action mixte PV/caractéristiques, une immunité et la répétition d’un clic ; reprendre ensuite I/J/K selon les fonctionnalités disponibles. Pénalités, seuils et repos restent planifiés. Les cas G/H et Argent / Argent alchimique restent indépendants. Une fiche dédiée aux objets inanimés reste proposée, à étudier avant de choisir entre modèle personnalisé et fiche de PNJ (pas encore implémentée). La 1.52.11 ajoute le service de pénalités temporaires ; intégration aux actions/cartes encore à réaliser. La 1.52.12 ajoute le moteur de seuils et une option expérimentale pour les états natifs. L’immobilité est un indicateur, les restrictions de déplacement/action et le plafond complet des pénalités restent à finaliser. La 1.52.13 ajoute le canal de restauration et l’audit de récupération native sans modifier le repos. Le jalon 1.52 reste à valider : registre natif et cartes, états, repos, intégration des pénalités aux actions, propriétés des munitions et solidité. Prochaine étape recommandée : validation regroupée et corrections ciblées, puis 1.53 (remplacement d’Automate Damage). Ne pas considérer les tests différés comme réussis.

Mettre à jour cette roadmap à chaque évolution de périmètre ou clôture de jalon.
