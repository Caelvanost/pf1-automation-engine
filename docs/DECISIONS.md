# Registre des décisions (ADR)

Les identifiants ADR ci-dessous sont attribués lors de la consolidation du 06/12/2026, pas des tickets historiques. Les dates non retrouvées sont indiquées comme telles ; les versions/commits constituent des repères. Une décision acceptée n'est pas une preuve de validation en jeu. Les justifications historiques inconnues ne sont pas reconstruites comme des faits. Les choix remplacés restent ici.

| ID | Date ou repère | Statut | Décision |
|---|---|---|---|
| ADR-001 | v1.5.0, date exacte inconnue | Acceptée | Namespace générique et migration non destructive |
| ADR-002 | antérieure à v1.6, date inconnue | Acceptée | Moteur item-first et neutre |
| ADR-003 | v1.6–1.19 | Acceptée | Autorité, approbation et provenance |
| ADR-004 | v1.8–1.16.3 | Acceptée | Durées distinctes, nettoyage des effets |
| ADR-005 | v1.12–1.25 | Acceptée | Jets natifs et preuve des événements |
| ADR-006 | v1.41–1.52 | Acceptée | Modules spécialisés indépendants |
| ADR-007 | v1.45–1.49 | Acceptée | Santé native, probe opt-in |
| ADR-008 | v1.53.9–13, 02/12/2026 UTC | Acceptée | Dégâts typés, séparation et arrondis |
| ADR-009 | v1.52.9–1.53.4 | Remplacée | Ancienne interface de caractéristiques |
| ADR-010 | v1.53.14–15, 02/12/2026 | Acceptée | Niveaux négatifs natifs |
| ADR-011 | v1.53.16–19, 02–05/12/2026 | Acceptée | Régénération et reçu de tour |
| ADR-012 | v1.53.18–20, 03–05/12/2026 | Acceptée | Équipement et événements séparés |
| ADR-013 | v1.53.21–22, 05/12/2026 | Acceptée | Option dégâts massifs et dialogue compagnon |
| ADR-014 | v1.53.23, 05/12/2026 | Acceptée | Centre d'arbitrage non destructif |
| ADR-015 | v1.53.24, 05/12/2026 | Acceptée | Résultats natifs et six affaiblissements |
| ADR-016 | 05–06/12/2026 | Proposée | Ergonomie et suites de résultats |
| ADR-017 | roadmap historique | Acceptée | Compatibilité ciblée, pas de rétrocompatibilité automatique |
| ADR-018 | v1.53.25, 05/12/2026 UTC | Acceptée | Offset source par défaut absent |
| ADR-019 | 06/12/2026 | Acceptée | Mémoire documentaire et Git comme référence |
| ADR-020 | roadmap historique | Acceptée | Gate de publication et validation distincte |

## ADR-001 — Namespace générique

Contexte : migration depuis pf1-combat-automation, besoin de rendre le moteur autonome. Décision : namespace pf1-automation-engine, copie des settings/flags et références littérales de macros, sauvegarde des originaux, priorité aux valeurs modernes, ancien module désactivé. Alternative : coexistence des moteurs ou effacement des originaux ; non retenue (risque d'interférence/perte). Conséquence : migration historique unique, pas de nettoyage automatique. En 1.53.23 ajout d'un refus si world.getItem manque ; pas de marqueur de succès sur échec. Références [MIGRATION-V1.5](../MIGRATION-V1.5.md), [module-migration.js](../scripts/module-migration.js). Date exacte du renommage à rechercher.

## ADR-002 — Moteur générique item-first

Contexte : automatisations de campagne, scripts et règles de capacité spécifiques. Décision : exposer des primitives et événements, placer la règle propre au don/sort/classe sur l'Item et non dans PF1AE. Préserver les catégories natives use/postUse/toggle ; fournir le script entier demandé. Alternative rejetée par le contrat de projet : catalogue de logique métier spécifique dans le cœur. Justification : réutilisabilité et autonomie. Conséquence : recettes (Bastion, Fascination, etc.) non bloquantes pour les jalons. [TECHNICAL-GUIDE](TECHNICAL-GUIDE.md), [API-SCRIPTS-OBJET](../API-SCRIPTS-OBJET.md), R-002.

## ADR-003 — Autorité, scripts et identité

Contexte : joueur propriétaire/offline, plusieurs MJ, rechargement. Décision : MJ actif déterministe par ID pour opérations de monde ; validation des UUID et permissions, empreinte du Script Call sérialisé ; pas d'exécution de code reçu par socket. Trusted Table Mode explicitement choisi et limité par SA_AUTO_NAMES. Alternatives : exécuter tout script sur GM ou faire confiance au dernier client, non retenues. Conséquences : une modification de contenu exige réapprobation, sauf dérogation exacte ; pas d'ajout implicite des nouveaux noms à la liste. [SCRIPT-FALLBACK-APPROVALS](SCRIPT-FALLBACK-APPROVALS.md), [script-approvals.js](../scripts/script-approvals.js), [BOOTSTRAP](BOOTSTRAP.md).

## ADR-004 — Durées et nettoyage

Contexte : effets sur plusieurs bénéficiaires, F5, fin de combat ; v1.16.3 orphelins. Décision : time du monde distinct des échéances absolues de tour ; 1 round=6 s pour écoulé ; supprimer les effets associés avant les timers de combat. Alternative rejetée : décrément de round volatile, ou supprimer les minuteurs sans leurs effets. Conséquence : reprise et nettoyage explicites, éviter d'effacer une autre source du même état. Correction en jeu confirmée par le MJ le 09/11/2026 pour Étourdi. [API-DUREES](../API-DUREES.md), [API-EXPIRATIONS](../API-EXPIRATIONS.md), [COMBAT-CLEANUP](COMBAT-CLEANUP.md).

## ADR-005 — Jet natif et preuve

Contexte : correction de JS et résolution d'attaques, provenance incertaine d'une variation PV. Décision : utiliser le jet déjà effectué, contexte structuré exact et reference de carte, preuve avant/après ; hooks PF1 au bon moment ; ne pas surcharger l'accesseur non configurable ActorPF.applyDamage. Alternatives refusées : relancer un d20, lire un texte, utiliser la dernière carte, fabriquer un multiplicateur critique. Conséquence : cas sans preuve restent manuels ; ponts contrôlés alimentent les événements uniquement après preuve. [NATIVE-SAVE-CONTEXT](NATIVE-SAVE-CONTEXT.md), [ATTACK-OUTCOMES](ATTACK-OUTCOMES.md), [DAMAGE-EVENTS](DAMAGE-EVENTS.md).

## ADR-006 — Séparation des modules

Contexte : spécialisation armes à feu, eau et campagne. Décision : PF1FR possède le reload ; PF1 Waters immersion ; PF1 Skull & Shackles et Settlements indépendants. Roll Bonuses, Automate Damage et Improved Conditions sont des remplacements visés, pas dépendances requises. Koboldworks Resting conservé en attendant décision. Alternative : monolithe campagne/armes à feu, incompatible avec neutralité. Conséquence : reload-adapter délègue ; reload-core conservé comme fixture non chargée/non emballée ; autres repos non modifiés sans demande. [reload-adapter.js](../scripts/reload-adapter.js), [manifest](../module.json), [roadmap historique](../roadmap.md).

## ADR-007 — Santé native

Contexte : PF1 gère déjà les états selon les PV (demande MJ 26/11/2026). Décision : sources d'états natives, pas de Buff technique en doublon, protection/probe opt-in et synchronisation Mort/Vaincu ; exceptions génériques par scripts. Alternatives : buffs parallèles ou automatisation concurrente Improved Conditions ; non retenues. Conséquence : santé manuelle, variantes, protections et preuves non disponibles nécessitent contrôle. [HEALTH-CONDITIONS](HEALTH-CONDITIONS.md), [CONDITIONS](CONDITIONS.md), [death-defeated-sync.js](../scripts/death-defeated-sync.js).

## ADR-008 — Dégâts typés et arrondi

Contexte : types simultanés, RD/ER communes, létal/non-létal mixte. Décision : valeur unique pour groupe simultané, deux canaux natifs si mixte, arrondi inférieur par instance avant regroupement ; priorité létale dans les défenses partagées (convention moteur, non présentée comme obligation RAW) ; exceptions carte/index/Actor ; registre natif et libellés libres exacts. Alternative : appliquer un total mixte en PV ou consommer deux fois les défenses ; rejetée. Conséquence : ambiguïté ou source invalide refuse la voie automatique ; label libre abilityDamage reste un label HP ordinaire. Commits 8776f79 (mixte), bbace8e (priorité), 8cb5c22 (arrondi), f2ffb3b (exceptions), 1482acb/89a8576 (types). [DAMAGE-RESOLUTION](DAMAGE-RESOLUTION.md).

## ADR-009 — Retrait historique de l'interface caractéristiques (remplacée en partie)

Contexte : v1.52.9–20 douze types de dégâts/diminution puis restauration, sélecteur compact et card routes itérés. Décision v1.52.21 : nouvelles configurations par API/scripts ; compatibilité transitoire retirée 1.53.4 (963bb40). Problématique : mélange possible avec HP, fiabilité des sélecteurs et schémas natifs. La raison historique précise de chaque itération n'a pas été retrouvée. Alternative initiale écartée : conserver des couches de registre/compatibilité permanentes. Conséquence : les API de caractéristiques restent ; décision partiellement remplacée par ADR-015 sur demande explicite (six affaiblissements seulement). [ABILITY-SCRIPT-RECIPES](ABILITY-SCRIPT-RECIPES.md), [CHANGELOG](../CHANGELOG.md).

## ADR-010 — Niveaux négatifs natifs

Contexte : PF1 11.11 utilise energyDrain scalaire. Décision : écrire seulement le compteur natif ; registre par Actor baseline+entries, permanent/expire/save-permanent/save-repeat, suivi écritures et rolls. Option auto désactivée, Fortitude natif 1/20, état Mort au seuil après vérification, pas de résurrection. Alternative : buffs ou −5 PV supplémentaires par niveau ; non retenue car PF1 prépare déjà les ressources et modificateurs. Conséquences : niveaux historiques non classés, review explicite des divergences ; variantes et vrai jet à valider. Commits 8f65f4c, 1776309. [NEGATIVE-LEVELS](NEGATIVE-LEVELS.md).

## ADR-011 — Régénération et soins périodiques

Contexte : distinguer guérison accélérée/régénération, neutralisation et ordre de tour. Décision : profils explicites/taux, pas de parsing automatique des textes natifs ; une enveloppe de soin, politiques NL explicites ; types neutralisants exacts, fenêtre jusqu'à fin du prochain tour cible (convention documentée), protection HP optionnelle, interruption en review. Saignement non neutralisant seulement sur option explicite, réutilise son reçu ; soins locaux corrélés acceptés. Alternatives : convertir tout dégât en NL, déduire type d'un changement PV, rejouer échéances après interruption ; rejetées. Conséquence : absorption temporaire, perte externe ou cause inconnue peuvent bloquer ; aucune réactivation/mort inventée. Commits 680ec4c, 02a97c7, ec65afc. [PERIODIC-HEALING](PERIODIC-HEALING.md).

## ADR-012 — Objet équipé

Contexte : demande du MJ de cibler un équipement depuis clic droit/HUD, PV et solidité déjà natifs. Décision : token/Actor/Item exact, un objet physique équipé de quantité 1, sélection session, calcul des dégâts selon la carte, écriture de hp.offset, pas de PV du porteur. Événements dédiés, état Brisé natif, conservation de l'objet détruit et excédent explicite ; exceptions de matériau par coup. Alternative : statistiques ou Buffs d'objet dupliqués ; rejetée. Conséquence : BMO/DMD et Destruction supérieure restent arbitrés, artefacts/piles exclus selon garde ; pas de transfert automatique du surplus. Commits 1d19a34, 4aa872e. [EQUIPPED-OBJECTS](EQUIPPED-OBJECTS.md).

## ADR-013 — Dégâts massifs et fenêtre native

Contexte : règle optionnelle et application manuelle PF1. Décision : dégâts massifs opt-in, seuil standard et DD configurables, preuve attaque unique, claim avant jet et Mort ; temporaires/NL et protections ambiguës en revue. Panneau compagnon opt-in : calcul indépendant, fermeture native vérifiée, une cible pour application, aperçu multicible ; ne reprend pas les champs natifs manuellement saisis. Alternative : modifier le formulaire natif et cumuler sa mutation avec PF1AE ; rejetée. Conséquence : source exacte ApplyDamage et rendu réel à vérifier. Commits 8c9c6da, c579199. [MASSIVE-DAMAGE](MASSIVE-DAMAGE.md), [NATIVE-DAMAGE-DIALOG](NATIVE-DAMAGE-DIALOG.md).

## ADR-014 — Registres conservés et centre MJ

Contexte : plusieurs services et interruptions, risque d'éviction pending bleed. Décision : centre en lecture, vérifie état et reçu puis délègue à API propriétaire avec expectedRecord ; ne pas convertir tous registres. Pending bleed conservés et bloquent Actor. Notifications saved/death de dégâts massifs après claim durable. Alternative : registre global migré/effacé ; écartée pour éviter perte de données et refactorisation. Conséquences : pas de verrou global, certains arbitrages restent manuels, pas de garantie exactement une fois. Commit 7aa53d9. [REVIEW-CENTRE](REVIEW-CENTRE.md).

## ADR-015 — Résultats natifs (remplace partiellement ADR-009)

Contexte : demande de conséquences des touches/JS ratés, affinée par le MJ : sections Effet/État préjudiciable sous dégâts et boutons comme natifs, restaurer affaiblissements. Décision : v1.53.24, configuration par Action ID dans flags Item, snapshot de carte, application manuelle MJ avec cible exacte, six types réservés, canaux HP/ability séparés. Réutilise abilityDamage, damageResolution, conditions et effectGroups. Alternative initialement proposée : éditeur générique de conséquences distinct et auto par défaut ; recentrée à la demande du MJ. Conséquences : pas de diminution/restauration dans le sélecteur, pas de succès/échec inféré, durées fixes, piste native exclue, opt-in. Commit 50540ba, PR 189. [ACTION-RESULTS](ACTION-RESULTS.md).

## ADR-016 — Suite ergonomique (proposition)

Contexte : discussion de roadmap après 1.53.24. Options envisagées : glisser-déposer, durée formulée/permanente, icônes/boutons natifs, multicible, pistes peur/fatigue, save context, autres opérations et automation facultative. Pas encore d'implémentation ni de validation du périmètre complet. Le numéro 1.53.25 proposé alors a été utilisé par BUG-001 ; ne pas réutiliser ce numéro. Dépendances : retests réels, contrats natifs, sécurité et idempotence. [ROADMAP](ROADMAP.md).

## ADR-017 — Politique de rétrocompatibilité

Contexte : dette des anciennes variantes PF1AE. Décision explicite dans roadmap §13 : pas de rétrocompatibilité anciennes versions par défaut, pas de migration PF1AE supplémentaire sans demande ; MJ adapte anciens objets/scripts. Alternative : conserver toutes les APIs/types retirés ; refusée par politique. Conséquence : ne jamais effacer les données du monde ; intégrations et migrations tierces explicitement prévues demeurent. La présente restructuration préserve les fichiers historiques ; elle n'annule pas cette politique pour les futurs développements fonctionnels.

## ADR-018 — Durabilité native, défaut absent

Contexte : diagnostic réel d'armure 35 PV/solidité 10 non proposée. Décision : admettre offset source absent uniquement si base source=base préparée, offset préparé=0 et HP max ; refuser null et absence d'offset non nul. Écriture et vérification hp.offset conservées. Ajouter eoInspect et motifs d'exclusion. Alternative : défaut zéro universel ; rejetée car peut masquer divergence. Conséquence : correctif publié, mutation réelle et F5 à retester. Commit b06f58b ; BUG-001.

## ADR-019 — Mémoire documentaire autonome

Contexte : demande du 06/12/2026 de reprise depuis tout agent/compte/machine. Décision : AGENTS à la racine, 12 documents transversaux et audit daté ; anciens guides, roadmap et README historique conservés, nouvelles pages de synthèse canoniques. Aucun fichier source déplacé/renommé, version fonctionnelle inchangée. Alternative : importer .codex ou déplacer tous les guides ; refusée (secrets, liens et perte de contexte). Conséquences : maintenir STATUS/HANDOVER à chaque session et autres documents selon évolution ; pas de dépendance à la mémoire d'un assistant. Historique non disponible marqué. [AGENTS](../AGENTS.md), [INDEX](INDEX.md).

## ADR-020 — Publication et validation

Contexte : mises à jour régulières du module installé par manifeste. Décision : tests maintenus, build PowerShell, manifeste stable et ZIP versionné, release GitHub, nettoyage des branches fusionnées sûres. Les sept tests historiques ne sont pas supprimés, mais hors gate et audit diagnostic séparé. Alternative : publier malgré un test maintenu en échec, assimiler CI à validation réelle, forcer le push ; refusées. Conséquences : vérifier assets et résultat exact du workflow ; tests différés restent non validés. Une tâche uniquement documentaire n'exige pas de nouvelle release fonctionnelle. [TESTING](TESTING.md), [DEVELOPMENT](DEVELOPMENT.md).

## ADR-021 — Convergence Nevela’s Automation Suite (11/12/2026)

Acceptée : objectif d'absorber les usages pertinents de NAS, demandé par l'utilisateur, en plus de Roll Bonuses/Automate Damage/Improved Conditions. Référence NAS 3.0.2. Maintenir ADR-002, ADR-003, ADR-006 et ADR-017 : moteur item-first, natif, autorité, modules spécialisés indépendants et aucune migration destructive. Proposition : matrice et jalons de [ROADMAP](ROADMAP.md), audit de conflit en P0, puis convergence par domaine ; ne pas reproduire automatiquement les choix maison ni copier le contenu sous licence. Aucun code livré.

## ADR-022 — Autorisation permanente de publication PF1AE (07/12/2026)

Acceptée : l'utilisateur demande de fusionner dans main et de publier les releases lorsque l'on travaille sur PF1AE. Branche, PR, gate réussi, version/ZIP vérifiés, pas de force-push ; une consigne contraire explicite prime. Une modification exclusivement documentaire ne crée ni tag ni release artificielle. Les validations de jeu restent distinctes.
