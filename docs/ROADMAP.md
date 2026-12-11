# Roadmap canonique — convergence NAS / PF1AE au 11/12/2026

Le présent fichier fixe les priorités actuelles. [roadmap.md à la racine](../roadmap.md) conserve **sans perte** le plan détaillé historique, sous-jalons, tableaux de validation et contraintes ; certaines anciennes sections de prochaine action sont dépassées. Les numéros futurs sont prévisionnels. Code publié ≠ validation en jeu. Voir [STATUS](STATUS.md), [TESTING](TESTING.md), [REQUIREMENTS](REQUIREMENTS.md).

## Objectif élargi — autonomie fonctionnelle

Demande du 11/12/2026 : absorber les fonctionnalités pertinentes de Nevela’s Automation Suite (NAS) en plus des objectifs Automate Damage, Improved Conditions et Roll Bonuses. NAS regroupe désormais ses deux prédécesseurs et d'autres domaines. Référence fonctionnelle externe vérifiée : [release NAS 3.0.2 du 29/11/2026](https://github.com/Nevela-0/Nevelas-Automation-Suite/releases/tag/3.0.2), [README au tag 3.0.2](https://github.com/Nevela-0/Nevelas-Automation-Suite/blob/3.0.2/README.md), [manifest](https://github.com/Nevela-0/Nevelas-Automation-Suite/blob/3.0.2/module.json). Inventaire des fonctions annoncées, pas audit intégral de son code ni validation de ses règles. NAS ID `nevelas-automation-suite`, Foundry 12/13 vérifié 13.351, PF1 ≥11.9 ; PF1AE reste ciblé sur Foundry 13/PF1 11.11.

Absorber les usages, pas importer une suite entière : contrats PF1 natifs, un seul propriétaire par opération, opt-in, preuves de cible, MJ élu, FR/EN, tests et reçus. Aucun nouveau moteur parallèle, aucune dépendance NAS/SocketLib imposée, aucun don/sort/classe codé individuellement ; adaptations via règles génériques et configuration Item. Vérifier les règles publiques avant reproduction (les choix NAS et variantes maison ne deviennent pas les règles PF1). Pas de copie de code, d'icônes ni de compendiums dans cette tâche ; licence MIT pour les composants dégâts, contenu OGL signalé pour buffs/conditions, autres droits à vérifier fichier par fichier avant réutilisation.

### Matrice de convergence fonctionnelle (état PF1AE 1.53.26)

| Domaine NAS 3.0.2 | PF1AE aujourd'hui | Travail restant / priorité proposée |
|---|---|---|
| Buffs sur sorts, consommables, aptitudes ; modèles/variantes ; ciblage, sauvegardes, durée et renouvellement | effectGroups, durationManager, approbations, actionResults (manuel/opt-in) | P1 : liaison explicite Action→modèles multiples, choix de variante, prévisualisation des cibles, durée calculée/communale/non consécutive, règles de renouvellement, succès/échec vérifié. Nom seul jamais preuve d'identité ; suggestion seulement. |
| Dégâts et défenses, solidité, contournements, dégâts massifs | damageResolution, exceptions, negativeLevels, massiveDamage, equippedObjects, nativeDamageDialog | P1 : tests restants, comparaison des combinaisons et des contournements, registre typé, garde de conflits NAS. Respecter règles PF1 ; auditer seuil adamantium <20 et conventions de dégâts massifs, sans copier les seuils NAS. |
| Types et catégories personnalisés, affaiblissement/diminution/pénalité, immunités et macros de dégâts | API de caractéristiques, six types natifs, exceptions ; autres types retirés ; macro équivalente à vérifier | P1 : définir catégories/IDs stables, séparations PV/ressources, immunités structurées, création de carte typée avec API générique ; diminution/pénalité seulement après périmètre et tests, pas de réactivation générale des IDs historiques. |
| Attaques groupées (Clustered Shots), munitions, Wounds & Vigor | dégâts par attaque, profils munitions, chemin natif W&V/limites ; équivalent groupé non établi | P2 : sélection de coups exacts, RD commune seulement selon règle, aucune fusion des autres défenses par défaut ; variantes W&V à vérifier séparément, maison opt-in. |
| Effets réactifs à la touche/subis, absorption, pools, conversion, PV temporaires, renvoi/vol de vie, images illusoires | attack/damage events, Script Calls, groupes, défenses, auras, soins, receipts | P2 : pipeline déclaratif avant/après dégâts, pools persistants par source, prévention de récursion/renvoi, choix explicites de cumul/expiration ; recettes d'objets plutôt que sorts codés en dur. |
| États, restrictions, invisibilité/camouflage, mouvement aveugle, lutte, confusion, surprise, santé, passage étroit | conditions, healthConditions, death sync, movement-status-sync, tacticalPositioning, cover, bleed | P3 : comparer natif et pistes, registre et sources distinctes, restrictions/choix, concentration, camouflage distinct de couverture, lutte par BMO/DMD, surprise/prise au dépourvu, géométrie/Évasion. Pas de décès maison par défaut. |
| Métamagie (14 modes annoncés), dons/bâtons, coût et temps, cibles et sauvegardes | briques de jets, portée, multiplicateurs, sauvegardes et durées ; moteur de métamagie non livré | P4 : plan de lancement déclaratif, modificateurs par source, coût exact et consommation unique, validation de l'action avant jet, Annuler sans consommation ; pas de doublon avec Roll Bonuses. |
| Préparation de grimoire et variantes métamagiques, domaines/hybrides, repos | repos et événements natifs, préparation avancée non livrée | P5 : variantes à provenance stable, quotas et usages natifs, restauration/repos sans doublon ; UI complète seulement si besoin après noyau de variantes. |
| Compteur d'actions, économie classique/Unchained, déplacement et historique, coûts de terrain | phases, mouvement, restrictions partielles ; compteur complet non établi | P6 : journal d'actions opt-in, économie standard d'abord, distance/altitude/terrain, corrections comptables sans annuler effets réels ; Unchained en option séparée. |
| Ergonomie (identité du token au jet de sauvegarde, secret MJ, infobulles, texte flottant, minimum caractéristique de sort) | contexte natif et localisation partiels, parité UI non auditée | P7 : confidentialité avant cosmétique ; présentation et diagnostics, blocages de règles uniquement prouvés, exemptions explicites. |

Ne pas confondre « annoncé dans NAS » et « absent de PF1AE » : la colonne PF1AE est une cartographie de services et des limites documentées, à compléter par audit code/fixtures avant chaque lot. Prioriser ce qui réduit les doubles automatismes dans la campagne.

## P0 — reprise et validation avant nouvelles fonctions

| Tâche | Origine / statut | Critère de sortie |
|---|---|---|
| Retest KI-024 / BUG-001 | Armure visible en 1.53.25 ; collision HUD confirmée, 1.53.26 publiée, CI verte ; retest réel requis | Sélection sans avertissement, fermeture/annulation ; armure 35/10, 15 tranchants → 30 PV, offset −5, porteur inchangé, F5. |
| Résultats d'action 1.53.24 | Demande explicite, code publié | AR01–10 : rendu réel sections Effet/État préjudiciable sous dégâts, six types, 8 PV+3 Force séparés, carte/sauvegarde, immunités et effets, double clic/reconnexion. |
| Validation des sous-jalons 1.53 | Code publié, preuves réelles partielles | NV/NA, PH/RI, EO/OM, MD, ND, RC, TP ; retests C/NL modifiés et schémas de santé/objet. Commencer par fonctions utilisées en campagne. |
| Cahier A–K restant | 44/106 non validés (voir TESTING) | Tests G/H, I/J/K, retest I02 ; ne pas exiger EX01–10 avant besoin réel (décision MJ). |
| Prévention des conflits et provenance | P0 avant coexistence NAS/PF1AE | Auditer manifeste, settings, hooks/wrappers et flags NAS au tag réel ; vérifier toutes voies héritées, conflits de registre et ordre d'initialisation. Refus explicite ou propriétaire unique par domaine ; NAS, Automate Damage, Improved Conditions, Roll Bonuses et tracker tiers testés par profils. Aucun second jet/application. |
| Durcissement packaging | Proposition issue audit KI-013 | Exclusions/allowlist testées, aucun secret empaqueté ; tâche dédiée avec autorisation. |

Les v1.53.25–26 sont des correctifs, pas les versions ergonomiques proposées auparavant. La PR #192 et la publication 1.53.26 ont réussi leurs gates ; les essais réels restent ouverts. Avant toute extension : gel pour la séance du 11/12, vérification de la version installée et des modules actifs, tests essentiels sur données neutres.

## P1 — résultats d'action, buffs et parité dégâts (1.53.x)

L'utilisateur a demandé la disposition native des deux sections et le retour des affaiblissements, avec boutons de carte. Socle déjà implémenté en 1.53.24 ; toutes les extensions suivantes ont été proposées dans la conversation, pas approuvées une par une.

| Lot (numéros à réattribuer après retests) | Contenu envisagé | Dépendances et acceptation |
|---|---|---|
| Ergonomie | Glisser-déposer de Buffs compendium, icônes et styles natifs, durée formulée (1d4, @cl), permanente, multicible. | Contrat ItemAction exact, validation/approbation des modèles, évaluation de formule contrôlée une fois, durée et preuve par cible ; pas de modification native perdue. |
| États | Pistes natives peur/fatigue, cumul/aggravation, remplacer/prolonger, immunités, expiration au tour. | Auditer registry/tracks et coexistence de sources ; vérifier PF1 en jeu, pas de Buff doublon. |
| Sauvegardes | Résultats succès/échec, réduction/annulation, Esquive totale et supérieure, cible distincte, attaque réellement vérifiée. | Réutiliser saveContext/saveOverrides/saveOutcomes, pas de texte/dernière carte, pas de nouveau dé ; pas de double canal. |
| Autres conséquences | Diminution/restauration, pénalités temporaires, niveaux négatifs, saignement. | Réutiliser APIs existantes ; ne pas restaurer automatiquement tous IDs historiques ni convertir des libellés libres. Validation des règles sources. |
| Consolidation | Automatisation facultative par conséquence, events/Script Calls, tests cross-services et docs. | Opt-in, permissions, reçu idempotent et reprise, aucune exécution arbitraire, validation native. |

Clôture 1.53 : Automate Damage et le volet dégâts/buffs de NAS désactivables pour les usages retenus, résultats d'action utilisables, vrais retests prioritaires. Ajouter des cas de migration simulée (rapport read-only, mapping explicite des flags/IDs, aucune suppression), durées partagées et sauvegardes vérifiées. Les variantes et recettes spécifiques reportées ne doivent pas bloquer toute progression sans raison.

## P2 — moteur de bonus / Roll Bonuses et effets réactifs (jalons historiques conservés)

| Jalon | Périmètre | Critère |
|---|---|---|
| 1.54 | Moteur déclaratif : source/activation, filtres ET/OU, valeur/formule, type, cible/durée, provenance, API et UI native. | Inventaire Roll Bonuses d'abord, cumul PF1 par type, non-duplication natif, tests contextuels et règles inconnues en revue. |
| 1.55 | Attaques/dégâts avancés, munitions (bonus personnalisés, fléau, notes), plages/multiplicateurs critique, dés, taille, caractéristiques, fortune/infortune, prise en tenaille. | Appliquer une fois au jet natif, provenance par attaque/cible, tests PF1FR. |
| 1.56 | Compétences, tests de caractéristiques, JS, initiative, substitutions, sans formation, faire 10, dés supplémentaires/relances. | Pas de double jet, réutilisation saveOverrides/auras, contexte natif. |
| 1.57 | Sorts : DD, NLS, concentration, RM, écoles/registre, dés, portée/durée. | Filtres vérifiés, pas de réécriture inutile, intégration effets. |
| 1.58 | Finalisation remplacement Roll Bonuses, import de flags/formules avec rapport inconnu/conflit. | Roll Bonuses désinstallable pour usages de campagne ; lire flags de module inactif via données natives, ne pas getFlag scope inactif ; préserver originaux. |

### Extensions NAS intégrées au socle P2

- 1.55 : sélection des coups groupés, pools d'absorption, conversion, effets reçus/infligés et PV temporaires ; séparer pré-mutation et événements post-mutation. Les abonnements existants restent la voie des exceptions ; aucune boucle de renvoi.
- 1.57 : primitives de sorts nécessaires à la métamagie (portée, durée, niveau effectif, DD, composants, géométrie), sans encore créer un second lanceur de sorts.
- 1.58 : migration facultative des usages Roll Bonuses et NAS pertinents, inventaire de flags au tag exact et rapport non destructif avant tout import. Pas de remplacement annoncé avant scénarios réels.

## P3 — restrictions et états complexes (1.59–1.63, prévisionnel)

1.59 restrictions d'action/déplacement/AO et états dérivés ; distinguer prévention réelle, rappel et arbitrage MJ. Inclure déplacement aveugle/Acrobaties, passage étroit, terrain, lutte/concentration. 1.60 surprise et prise au dépourvu, exceptions déclaratives. 1.61 confusion, fascination, terreur, fuite, nausée/paralysie, camouflage et invisibilité. 1.62 clôture Improved Conditions et volet états NAS après audit natif. 1.63 tests réels multijoueur, performances, compatibilités et dette historique. Préserver les pistes natives, le statut de chaque source et les règles de santé ; ne pas imposer de variante maison NAS.

## P4 — métamagie (1.64–1.66, prévisionnel)

| Lot | Périmètre | Acceptation |
|---|---|---|
| 1.64 | Sélecteur de règles, dons/bâtons et modificateurs déclaratifs ; Silent, Still, Extend, Enlarge, Reach, Quicken | Validité par action, composants, portée/durée, type d'attaque et temps ; niveau de slot distinct du DD ; Annuler ne consomme rien. |
| 1.65 | Empower, Maximize, Intensified, Heighten, Widen, Selective | Formules/dés évalués nativement avec provenance, combinaison Empower/Maximize selon règle, limites NLS et géométrie, cibles exclues vérifiables ; aucun jet supplémentaire hors règle. |
| 1.66 | Persistent, Dazing ; consommation spontanée/préparée et bâtons, réductions/coûts/temps via données de l'Item | Réutiliser saveContext/saveOutcomes, second jet seulement si la règle l'exige, conséquence unique par cible ; échec/annulation/reconnexion/multi-MJ et ressources exactes. |

Les capacités spécifiques listées par NAS deviennent des exemples de règles déclaratives/Script Calls, pas une liste de noms codés en dur. Vérifier la règle PF1 de chaque métamagie et ses interactions (niveau de sort original, modifié et effectif ; coût d'emplacement ; temps ; DD). Préparation avancée après preuve de consommation native.

## P5 — grimoires et préparation (1.67–1.68, prévisionnel)

1.67 variantes préparées liées aux sorts sources par UUID/ID, gestion préparée/hybride, emplacements ordinaires/domaines, édition et annulation non destructives. 1.68 intégration aux repos, quotas, restauration, préparation guidée et ergonomie facultative ; aucune copie source perdue, aucun slot consommé/rétabli deux fois. Pas de remplacement de Koboldworks Resting sans décision distincte.

## P6 — suivi des actions et mouvement (1.69–1.71, prévisionnel)

1.69 compteurs par combattant et tour, action manuelle puis observation des usages natifs terminés ; historique et correction autorisée. 1.70 mouvement, distance/altitude, pas de placement, course/charge/retrait et terrain natif (régions Foundry 13, modes marche/nage/vol), attaques d'opportunité d'abord arbitrées. 1.71 économie Unchained facultative, visibilité et tests de reconnexion/multi-MJ ; pas de verrou global du mouvement ni de double tracker. PF1 Waters et combat naval restent indépendants.

## P7 — ergonomie, migration et stabilité (1.72+, puis 2.0)

Identité du token sur les sauvegardes, confidentialité des résultats privés, infobulles de jets, minimum de caractéristique magique (avec exemptions natives), texte de combat facultatif. Audit de couverture NAS/Roll Bonuses par usage et migration en copie de monde (lecture, aperçu, validation, import explicite, rapport des inconnus, retour arrière). 2.0 est un objectif de stabilité et non une date ni un engagement à cloner chaque écran.

### Gate de remplacement d'un module

1. Relever versions réellement installées, fonctionnalités activées et usages de table sans données secrètes.
2. Matrice propriétaire par opération et cas de tests positifs/négatifs : PF1AE seul, concurrent seul, coexistence explicitement autorisée ou refus sûr. Ne pas supposer que la garde de `pf1-automate-damage` couvre NAS.
3. Vérifier règle PF1, contrat natif 11.11, autorité, provenance, double clic, F5, acteur lié/synthétique, multi-MJ, annulation et performances.
4. Gate Node/CI, puis recette réelle et migration réversible. Désactiver le module remplacé seulement après validation du périmètre utile ; maintenir les usages non couverts si besoin, sans doubles calculs.

Tous les numéros 1.54+ restent prévisionnels, à ajuster aux releases réellement libres. Aucun nouveau code n'est livré par cette révision documentaire.

## Éléments reportés / abandonnés / non demandés

- EX01–EX10 reportés par décision du MJ. Recettes de dons/classes/poisons dans objets, pas dans moteur. Les tests différés ne sont pas validés.
- Ancien registre de 12+ types et routes de restauration retirés en 1.53.4, six affaiblissements réintroduits en 1.53.24 sur demande. Le besoin NAS justifie un audit ciblé des diminutions/pénalités, pas le rétablissement automatique de tous les anciens IDs.
- Ciblage d'objet inanimé par fiche dédiée : proposition historique non implémentée. BMO automatique et Destruction supérieure automatique non livrés.
- Koboldworks Resting : remplacement non décidé. Ne pas modifier PF1FR, PF1 Waters, Skull & Shackles ou Settlements hors demande.
- Pas de rétrocompatibilité PF1AE automatique, pas de purge du monde ; dette docs/7 suites historiques à traiter après audit, pas de suppression arbitraire.

