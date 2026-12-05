# Index de la documentation PF1AE

Point d'entrée : [AGENTS.md](../AGENTS.md). Version courante et preuves : [STATUS](STATUS.md), puis [HANDOVER](HANDOVER.md). Ce système documentaire est indépendant de ChatGPT/Codex. La version installable dépend du [manifeste](../module.json) et des releases GitHub ; vérifier l'état de la branche réellement consultée.

## Documents transversaux (canoniques)

| Document | Rôle et moment de lecture |
|---|---|
| [AGENTS](../AGENTS.md) | Instructions permanentes, début/fin de session, Git et sécurité ; toujours en premier. |
| [README](../README.md) | Vue utilisateur/developer, installation, configuration, historique conservé. |
| [STATUS](STATUS.md) | État daté, version/commit, tests et travaux ouverts ; chaque session. |
| [HANDOVER](HANDOVER.md) | Reprise immédiate, priorités et procédures concrètes ; chaque session. |
| [MEMORY](MEMORY.md) | Connaissances accumulées, préférences et pièges non évidents. |
| [REQUIREMENTS](REQUIREMENTS.md) | Exigences R-* et critères attendus ; avant modification fonctionnelle. |
| [ARCHITECTURE](ARCHITECTURE.md) | Inventaire scripts/API, cycle de vie, données, permissions et flux. |
| [DECISIONS](DECISIONS.md) | ADR historiques et actuels ; avant de revenir sur un choix. |
| [ROADMAP](ROADMAP.md) | Priorités canoniques et propositions ; avant choix de version. |
| [KNOWN_ISSUES](KNOWN_ISSUES.md) | Défauts, retests, risques et solutions ; diagnostic et régression. |
| [CONVENTIONS](CONVENTIONS.md) | Style, UI, FR/EN, persistance, Git et maintenance. |
| [DEVELOPMENT](DEVELOPMENT.md) | Setup, installation, build, débogage, publication. |
| [TESTING](TESTING.md) | Gate, tests historiques, preuves de validation réelle et scénarios. |
| [CHANGELOG](../CHANGELOG.md) | Historique des versions, ne pas confondre avec roadmap. |
| [AUDIT-2026-12-06](AUDIT-2026-12-06.md) | Inventaire initial, sources, contradictions et lacunes. |
| [Roadmap historique](../roadmap.md) | Détail des jalons et cahier A–K, historique conservé ; lire avec ROADMAP canonique. |

## Guides spécialisés (conservés, à lire avec code et STATUS)

| Domaine | Guide | Rôle |
|---|---|---|
| Dégâts | [DAMAGE-RESOLUTION](DAMAGE-RESOLUTION.md) | RD, ER, immunités, matières, critiques, instances, exceptions et tests ; historique incrémental. |
| Résultats | [ACTION-RESULTS](ACTION-RESULTS.md) | Sections Effet/État, six affaiblissements, boutons et reçus (1.53.24). |
| Caractéristiques | [ABILITY-SCRIPT-RECIPES](ABILITY-SCRIPT-RECIPES.md) | API damage/drain/restore/pénalités/seuils ; ancien retrait des types partiellement remplacé en 1.53.24. |
| Objets | [EQUIPPED-OBJECTS](EQUIPPED-OBJECTS.md) | Ciblage, solidité, événements, BUG-001 v1.53.25. |
| Niveaux négatifs | [NEGATIVE-LEVELS](NEGATIVE-LEVELS.md) | Compteur natif, ledger, récupération, validations NV/NA. |
| Soins | [PERIODIC-HEALING](PERIODIC-HEALING.md) | Guérison accélérée/régénération, neutralisation, bleed, RI. |
| Massifs | [MASSIVE-DAMAGE](MASSIVE-DAMAGE.md) | Option, DD et seuil, jet/Mort, Script Calls. |
| Dialogue | [NATIVE-DAMAGE-DIALOG](NATIVE-DAMAGE-DIALOG.md) | Panneau indépendant, exceptions, fermeture native et ND. |
| Arbitrage | [REVIEW-CENTRE](REVIEW-CENTRE.md) | Reçus, méthodes propriétaires et catalogue d'événements. |
| Santé | [HEALTH-CONDITIONS](HEALTH-CONDITIONS.md) | Provider/probe natif, exceptions, agonies et coûts. |
| États | [CONDITIONS](CONDITIONS.md) | Registre natif, sources et immunités. |
| Saignement | [BLEED](BLEED.md) | Formules, plus fort, UI, reçus et scripts. |
| Attaque | [ATTACK-EVENTS](ATTACK-EVENTS.md), [ATTACK-OUTCOMES](ATTACK-OUTCOMES.md), [DAMAGE-EVENTS](DAMAGE-EVENTS.md) | Événements, attribution et preuve native. |
| JS | [NATIVE-SAVE-CONTEXT](NATIVE-SAVE-CONTEXT.md), [SAVE-OVERRIDES](SAVE-OVERRIDES.md), [SAVE-OUTCOMES](SAVE-OUTCOMES.md), [TEMPLATE-SAVE-OUTCOMES](TEMPLATE-SAVE-OUTCOMES.md) | Reference, total, effets liés et modèles, limites selon version. |
| Repos | [PF1-NATIVE-REST](PF1-NATIVE-REST.md) | Hooks natifs, repos quotidien et récupération. |
| Modèles | [COMPENDIUM-BUFF-TEMPLATES](COMPENDIUM-BUFF-TEMPLATES.md), [DYNAMIC-EFFECTS](DYNAMIC-EFFECTS.md), [SILENT-EFFECT-GROUPS](SILENT-EFFECT-GROUPS.md) | Approbations, Buffs natifs, changements et stacking. |
| Cycle de vie | [BOOTSTRAP](BOOTSTRAP.md), [COMBAT-CLEANUP](COMBAT-CLEANUP.md), [SCRIPT-FALLBACK-APPROVALS](SCRIPT-FALLBACK-APPROVALS.md) | Découverte, restauration, cleanup, permissions. |
| Déplacement et attaque | [RANGED-MELEE](RANGED-MELEE.md), [TACTICAL-POSITIONING](TACTICAL-POSITIONING.md), [action-options](action-options.md) | Tir mêlée, position, options d'action. |
| Couverture | [DEFENSES-DRAFT](DEFENSES-DRAFT.md), [DIRECTIONAL-COVER](../DIRECTIONAL-COVER.md) | Ancien brouillon et contrat abris ; plusieurs briques publiées ensuite, vérifier code/CHANGELOG. |
| Auras | [proximity-auras](proximity-auras.md), [passive-save-auras](passive-save-auras.md) | Défenses, voisinage, sauvegardes conditionnelles. |
| Recettes | [PF1-ITEM-SCRIPT-RECIPES](PF1-ITEM-SCRIPT-RECIPES.md), [DISTRACTION](DISTRACTION.md) | Exemples historiques et cas de sauvegarde ; adapter au contrat actuel. |
| Guide général historique | [TECHNICAL-GUIDE](TECHNICAL-GUIDE.md) | English, v1.12.0, bases item-first, API et sécurité ; non exhaustif aujourd'hui. |

## API historiques de la racine et recettes

| Document | Usage |
|---|---|
| [API-GENERIQUE](../API-GENERIQUE.md) | Abonnements et minuteries ; vérifier generic. |
| [API-DECOUVERTE](../API-DECOUVERTE.md) | Déclarations automatiques sur Item. |
| [API-DUREES](../API-DUREES.md) | Temps du monde et combat. |
| [API-EXPIRATIONS](../API-EXPIRATIONS.md) | Début/fin de tour, expiration script. |
| [API-EFFETS-GROUPES](../API-EFFETS-GROUPES.md) | Copies multi-bénéficiaires, permissions et cycle. |
| [API-SCRIPTS-OBJET](../API-SCRIPTS-OBJET.md) | Contrat script natif et abonnements. |
| [API-ATTACK-RESOLUTION](../API-ATTACK-RESOLUTION.md) | Résolution d'attaque et défense extensible. |
| [API-CHAT-ACTIONS](../API-CHAT-ACTIONS.md), [API-CHAT-ACTION-BOOTSTRAP](../API-CHAT-ACTION-BOOTSTRAP.md) | Boutons et auto-restauration sécurisée. |
| [MIGRATION-V1.5](../MIGRATION-V1.5.md) | Migration namespace historique, backup. |
| [EXAMPLES-BASTION-DU-BIEN](../EXAMPLES-BASTION-DU-BIEN.md) | Recettes PF1 spécifiques, jamais intégrer au cœur. |
| [LISEZ-MOI](../LISEZ-MOI.txt) | Notice historique v1.7.1, ne pas prendre comme version courante. |
| [examples/](../examples) | Scripts d'exemple (aura, bouclier, utility-shot), non chargés par manifeste. |
| [macro déclaration](../macros/declaration-automatique-generique.js) | Exemple de déclaration. |

Les guides anciens ne sont ni supprimés ni présentés comme tous actuels. Utiliser leurs sections de version et la documentation de remplacement, vérifier les signatures et champs dans scripts/. Une divergence est à consigner dans KNOWN_ISSUES/DECISIONS, pas corriger le code uniquement pour rejoindre un guide ancien. Les liens de navigation ci-dessus utilisent chemins relatifs exacts.

## Où écrire une information nouvelle ?

Fait durable et contexte → MEMORY. Choix/alternative → DECISIONS. Besoin attendu → REQUIREMENTS. Contrat source → ARCHITECTURE/guide spécialisé. Défaut → KNOWN_ISSUES. Priorité → ROADMAP. Preuve d'essai → TESTING. État et prochaine tâche → STATUS/HANDOVER. Modification livrée → CHANGELOG. Instructions permanentes → AGENTS/CONVENTIONS. Ne pas dupliquer toute l'information dans chaque document.

