# Exigences fonctionnelles et techniques

Référence au 6 décembre 2026, base v1.53.25. Les IDs sont nouveaux pour la traçabilité, pas d'anciens identifiants de tickets. **Exigence** = besoin utilisateur ou principe établi dans [roadmap historique](../roadmap.md) ; **proposition** = choix à valider. Les détails et preuves sont dans les guides, [TESTING](TESTING.md), [STATUS](STATUS.md).

| ID | Exigence / critère d'acceptation | Référence |
|---|---|---|
| R-001 | PF1e officiel, Foundry 13/PF1 11.11 ; tester dans l'installation exacte, ne pas déduire d'un autre système. | [manifest](../module.json) |
| R-002 | Moteur générique et neutre : mécanismes réutilisables, pas de traitement propre à une classe, don, poison ou sort ; recettes sur Item. | [AGENTS](../AGENTS.md), [scripts](../API-SCRIPTS-OBJET.md) |
| R-003 | Utiliser les trois Script Calls natifs et rendre le script intégral après modification. Aucun code arbitraire transporté par socket. | [approbations](SCRIPT-FALLBACK-APPROVALS.md) |
| R-004 | Présentation native FR/EN, préférer les champs/sections/boutons et libellés PF1, sans préfixe PF1AE visible inutile ; indications de source techniques conservées. | [conventions](CONVENTIONS.md) |
| R-005 | Autonomie sans Roll Bonuses, Automate Damage, Improved Conditions et, pour les usages retenus, Nevela’s Automation Suite (demande du 11/12/2026). Eviter double calcul. Remplacements complets restent des objectifs fonctionnels ; compatibilité avec modules spécialisés. | [ROADMAP](ROADMAP.md) |
| R-006 | Dégâts : préserver instances typées, provenance, RD, résistances, immunités, vulnérabilités, solidité, critiques/précision, ratios. Ne pas substituer un total non prouvé. | [DAMAGE-RESOLUTION](DAMAGE-RESOLUTION.md) |
| R-007 | Dégâts mixtes : séparer létal/NL, arrondir chaque instance, consommer les défenses communes d'abord sur le létal selon convention du moteur ; confirmer les cas ambigus. | [DECISIONS](DECISIONS.md) ADR-008 |
| R-008 | Clic droit/HUD token : « Cibler un objet équipé » ; prochain dégât de carte vers l'objet sélectionné, pas le porteur. PV et solidité natifs, pas de statistiques dupliquées. Garde identité et sélection, destruction sans suppression arbitraire. | [EQUIPPED-OBJECTS](EQUIPPED-OBJECTS.md) |
| R-009 | Deux sections **Effet** et **État préjudiciable** sous les instances de dégâts dans Résultats de l'action, par action, pas nouvel onglet global. Les boutons de chat doivent être similaires à l'application native. | demande utilisateur, [ACTION-RESULTS](ACTION-RESULTS.md) |
| R-010 | Rétablir les **six affaiblissements** dans le sélecteur d'instances natives. Leur montant ne doit jamais être appliqué aux PV ; boutons distincts, mêmes dés évalués, immunités respectées. | [ACTION-RESULTS](ACTION-RESULTS.md) |
| R-011 | Effets = modèle Buff/AE natif ; états = registre natif, durée et immunités. Réutiliser le service existant et gérer expiration/persistance. Les pistes natives et cas complexes nécessitent une politique explicite. | [CONDITIONS](CONDITIONS.md), [API-EFFETS-GROUPES](../API-EFFETS-GROUPES.md) |
| R-012 | Conséquence d'une touche ou sauvegarde ratée applicable par bouton à la cible ; pas d'auto-détection sur la seule présence d'une carte. La base manuelle est livrée, automatisation vérifiée et choix réussite/échec restent à compléter. | [ACTION-RESULTS](ACTION-RESULTS.md), [SAVE-OUTCOMES](SAVE-OUTCOMES.md) |
| R-013 | Niveaux négatifs : natif `energyDrain` scalaire ; suivi source/durée/permanence, récupération et Mort opt-in ; pas de seconde perte de PV. | [NEGATIVE-LEVELS](NEGATIVE-LEVELS.md) |
| R-014 | Guérison accélérée et régénération distinctes, soins au début du tour, exceptions et protections PF1 ; pas de conversion D&D 3.5 en NL, pas de résurrection automatique. | [PERIODIC-HEALING](PERIODIC-HEALING.md) |
| R-015 | Dégâts massifs optionnels désactivés ; seuil par défaut max(50, plafond(PV max/2)), Vigueur DD15, attaque unique, protections. Ne pas agréger plusieurs attaques. | [MASSIVE-DAMAGE](MASSIVE-DAMAGE.md) |
| R-016 | Santé : respecter l'automatisation native PF1. Compléter/remplacer seulement lorsque nécessaire et prouvé ; état Mort/Vaincu synchronisé, effets indépendants de leurs sources. | [HEALTH-CONDITIONS](HEALTH-CONDITIONS.md) |
| R-017 | Persistance après F5, reconnexion, changement de scène, MJ multiples, tokens liés/non liés. Éviter le doublon et l'exécution non autorisée ; fail closed. | [ARCHITECTURE](ARCHITECTURE.md), [REVIEW-CENTRE](REVIEW-CENTRE.md) |
| R-018 | Audit de provenance/permissions ; l'approbation est liée à l'identité et au contenu exact, sauf dérogation Trusted Table explicitement activée et liste autorisée. | [script-approvals.js](../scripts/script-approvals.js) |
| R-019 | Réutiliser la CA, JS, BMO/DMD et valeurs préparées natifs ; pas de nouveau dé pour corriger un jet. Unités natives PF1 (pieds pour landSpeed), conversion métrique à la frontière. | [ATTACK-RESOLUTION](../API-ATTACK-RESOLUTION.md), [TACTICAL-POSITIONING](TACTICAL-POSITIONING.md) |
| R-020 | Distinguer temps du monde et début/fin de tour ; 1 round = 6 s pour les durées écoulées ; nettoyage après arrêt/suppression de combat et retour du MJ. | [API-DUREES](../API-DUREES.md), [COMBAT-CLEANUP](COMBAT-CLEANUP.md) |
| R-021 | Munitions : bonus d'altération sans cumul projectile/lanceur, maître sans doublon, conserver le projectile effectivement utilisé, PF1FR indépendant. | [roadmap historique](../roadmap.md) |
| R-022 | Compatibilité, sécurité Git, release ZIP installable sur changement fonctionnel, nettoyage branches intégrées ; pas de suppression de données ou de migration PF1AE non demandée. | [AGENTS](../AGENTS.md), [DEVELOPMENT](DEVELOPMENT.md) |
| R-023 | Mémoire autonome versionnée, passation, décisions, anomalies, tests à chaque session. Aucune information personnelle ou authentification dans Git. | demande du 06/12/2026 |
| R-024 | Performances : ne pas bloquer le client, limiter les scans, files et registres, éviter re-rendus/récursions et appels simultanés non maîtrisés. Aucun budget de latence chiffré fixé ; mesurer avant de prétendre atteindre une cible. | [ROADMAP](ROADMAP.md) |

## Acceptation des prochaines évolutions (propositions, pas livrées)

Ergonomie des résultats : glisser-déposer, durée calculée/éventuellement permanente, icônes et application multicible individualisée. Pistes peur/fatigue, cumul et aggravation, durée par tour. Sauvegardes natives avec provenance exacte, choix de résultat, dégâts réduits et Esquive totale/Esquive totale supérieure. Diminution, restauration, pénalités, niveaux négatifs et saignement dans les résultats restent à discuter/implémenter ; ne pas assimiler cette proposition à une demande de rétablir les douze anciens types. Voir [ROADMAP](ROADMAP.md).

## Comportements refusés et limites

Pas de deuxième système concurrent, pas de déduction d'une réussite de sauvegarde d'un texte de carte ni d'une simple variation de PV ; pas de relance invisible ; pas d'application au porteur quand objet armé ; pas d'exécution de code fourni par un joueur distant ; pas de synchronisation rétroactive qui rejoue une mutation inconnue. Les changements manuels de campagne et variantes non supportées sont à arbitrer. Les critères de clôture des jalons ne sont pas atteints par la simple réussite des tests Node. Voir [KNOWN_ISSUES](KNOWN_ISSUES.md).

## Extension de périmètre du 11/12/2026

| ID | Exigence / critère d'acceptation | Référence |
|---|---|---|
| R-025 | Convergence fonctionnelle NAS : intégrer les usages pertinents via les services PF1AE et PF1 natifs. Pas de clonage intégral, pas de nouvelle dépendance obligatoire NAS. Parité par scénario et propriétaire exclusif de chaque mutation. | [ROADMAP](ROADMAP.md), ADR-021 |
| R-026 | Migration tierce facultative et réversible : inventaire des flags/IDs exacts, aperçu sans écriture, mapping vérifié, rapport des conflits et inconnus, conservation des originaux ; règles de licence/attribution avant réutilisation. | ADR-021 |

Le découpage des jalons, la parité UI et les détails de métamagie/grimoire/compteur sont des propositions techniques, pas des fonctionnalités livrées.
