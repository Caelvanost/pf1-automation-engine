# Roadmap canonique — reprise au 06/12/2026

Le présent fichier fixe les priorités actuelles. [roadmap.md à la racine](../roadmap.md) conserve **sans perte** le plan détaillé historique, sous-jalons, tableaux de validation et contraintes ; certaines anciennes sections de prochaine action sont dépassées. Les numéros futurs sont prévisionnels. Code publié ≠ validation en jeu. Voir [STATUS](STATUS.md), [TESTING](TESTING.md), [REQUIREMENTS](REQUIREMENTS.md).

## P0 — reprise et validation avant nouvelles fonctions

| Tâche | Origine / statut | Critère de sortie |
|---|---|---|
| Retest KI-024 / BUG-001 | Armure visible en 1.53.25 ; collision HUD confirmée, candidat 1.53.26 non publié | Sélection sans avertissement, fermeture/annulation ; armure 35/10, 15 tranchants → 30 PV, offset −5, porteur inchangé, F5. |
| Résultats d'action 1.53.24 | Demande explicite, code publié | AR01–10 : rendu réel sections Effet/État préjudiciable sous dégâts, six types, 8 PV+3 Force séparés, carte/sauvegarde, immunités et effets, double clic/reconnexion. |
| Validation des sous-jalons 1.53 | Code publié, preuves réelles partielles | NV/NA, PH/RI, EO/OM, MD, ND, RC, TP ; retests C/NL modifiés et schémas de santé/objet. Commencer par fonctions utilisées en campagne. |
| Cahier A–K restant | 44/106 non validés (voir TESTING) | Tests G/H, I/J/K, retest I02 ; ne pas exiger EX01–10 avant besoin réel (décision MJ). |
| Prévention des conflits et provenance | Continu | Automate Damage/Improved Conditions actifs : garde sûre ; Roll Bonuses inactif ; pas de second jet/application. |
| Durcissement packaging | Proposition issue audit KI-013 | Exclusions/allowlist testées, aucun secret empaqueté ; tâche dédiée avec autorisation. |

La v1.53.25 est un **correctif**, pas la version ergonomique proposée précédemment. Aucun numéro de release nouveau attribué par la restructuration documentaire. Ne pas prendre 1.53.25 pour une implémentation de glisser-déposer.

## P1 — résultats d'action (demande et propositions à distinguer)

L'utilisateur a demandé la disposition native des deux sections et le retour des affaiblissements, avec boutons de carte. Socle déjà implémenté en 1.53.24 ; toutes les extensions suivantes ont été proposées dans la conversation, pas approuvées une par une.

| Lot (numéros à réattribuer après retests) | Contenu envisagé | Dépendances et acceptation |
|---|---|---|
| Ergonomie | Glisser-déposer de Buffs compendium, icônes et styles natifs, durée formulée (1d4, @cl), permanente, multicible. | Contrat ItemAction exact, validation/approbation des modèles, évaluation de formule contrôlée une fois, durée et preuve par cible ; pas de modification native perdue. |
| États | Pistes natives peur/fatigue, cumul/aggravation, remplacer/prolonger, immunités, expiration au tour. | Auditer registry/tracks et coexistence de sources ; vérifier PF1 en jeu, pas de Buff doublon. |
| Sauvegardes | Résultats succès/échec, réduction/annulation, Esquive totale et supérieure, cible distincte, attaque réellement vérifiée. | Réutiliser saveContext/saveOverrides/saveOutcomes, pas de texte/dernière carte, pas de nouveau dé ; pas de double canal. |
| Autres conséquences | Diminution/restauration, pénalités temporaires, niveaux négatifs, saignement. | Réutiliser APIs existantes ; ne pas restaurer automatiquement tous IDs historiques ni convertir des libellés libres. Validation des règles sources. |
| Consolidation | Automatisation facultative par conséquence, events/Script Calls, tests cross-services et docs. | Opt-in, permissions, reçu idempotent et reprise, aucune exécution arbitraire, validation native. |

Clôture 1.53 : Automate Damage désactivable sans perte des fonctions nécessaires à la campagne, résultats d'action utilisables et vrais retests prioritaires. La version 1.53.25 ne clôt pas ce jalon. Les variantes et recettes spécifiques reportées ne doivent pas bloquer toute progression sans raison.

## P2 — moteur de bonus / Roll Bonuses (jalons historiques)

| Jalon | Périmètre | Critère |
|---|---|---|
| 1.54 | Moteur déclaratif : source/activation, filtres ET/OU, valeur/formule, type, cible/durée, provenance, API et UI native. | Inventaire Roll Bonuses d'abord, cumul PF1 par type, non-duplication natif, tests contextuels et règles inconnues en revue. |
| 1.55 | Attaques/dégâts avancés, munitions (bonus personnalisés, fléau, notes), plages/multiplicateurs critique, dés, taille, caractéristiques, fortune/infortune, prise en tenaille. | Appliquer une fois au jet natif, provenance par attaque/cible, tests PF1FR. |
| 1.56 | Compétences, tests de caractéristiques, JS, initiative, substitutions, sans formation, faire 10, dés supplémentaires/relances. | Pas de double jet, réutilisation saveOverrides/auras, contexte natif. |
| 1.57 | Sorts : DD, NLS, concentration, RM, écoles/registre, dés, portée/durée. | Filtres vérifiés, pas de réécriture inutile, intégration effets. |
| 1.58 | Finalisation remplacement Roll Bonuses, import de flags/formules avec rapport inconnu/conflit. | Roll Bonuses désinstallable pour usages de campagne ; lire flags de module inactif via données natives, ne pas getFlag scope inactif ; préserver originaux. |

## P3 — restrictions, états complexes et stabilité

1.59 restrictions d'action/déplacement/AO ; 1.60 surprise et prise au dépourvu ; 1.61 confusion, fascination, terreur, fuite, nausée/paralysie ; 1.62 clôture Improved Conditions après audit des effets natifs, sans moteur concurrent. 1.63 tests réels multijoueur, performances, compatibilités et dette historique ; 2.0 objectif de stabilité après validation, pas échéance promise.

## Éléments reportés / abandonnés / non demandés

- EX01–EX10 reportés par décision du MJ. Recettes de dons/classes/poisons dans objets, pas dans moteur. Les tests différés ne sont pas validés.
- Ancien registre de 12+ types et routes de restauration retirés en 1.53.4, six affaiblissements réintroduits en 1.53.24 sur demande. Ne pas rouvrir le reste sans périmètre clair.
- Ciblage d'objet inanimé par fiche dédiée : proposition historique non implémentée. BMO automatique et Destruction supérieure automatique non livrés.
- Koboldworks Resting : remplacement non décidé. Ne pas modifier PF1FR, PF1 Waters, Skull & Shackles ou Settlements hors demande.
- Pas de rétrocompatibilité PF1AE automatique, pas de purge du monde ; dette docs/7 suites historiques à traiter après audit, pas de suppression arbitraire.

