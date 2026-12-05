# Conventions

## Code et organisation

- JavaScript moderne, modules ES chargés par [module.json](../module.json), globals Foundry/PF1 ; tests CommonJS Node avec VM et fixtures. Pas de framework de build JS ni de package manager requis par le dépôt actuel.
- Un service par responsabilité dans scripts/, nom de fichier kebab-case. Conserver les préfixes locaux existants (`dr`, `ao`, `ph`, `eo`, `ar`, `hc`, etc.) et constantes de namespace/setting en majuscules. APIs `camelCase` dans `game.modules.get("pf1-automation-engine").api`, généralement `Object.freeze`. Les noms commençant par `_` sont des ponts internes, non une promesse d'API publique.
- Les fichiers ont des styles historiques hétérogènes (quotes/indentation). Suivre le voisinage ; ne pas reformater un fichier entier pour un correctif. Commenter le *pourquoi*, les conditions de preuve et les contrats natifs/versionnés. Pas de code de capacité propre à un personnage dans le moteur.
- Enregistrer settings/hooks au bon cycle `init`/hook PF1 de registre ; publier l'API au `ready`. Attendre les dépendances/migration lorsque requis. Vérifier l'ordre effectif du manifeste. Éviter un deuxième wrapper sur le même point natif ; adapter le wrapper existant.
- Séparer calcul pur/aperçu, confirmation, écriture, preuve, notification. Réévaluer plan et identité après chaque dialogue/asynchronisme significatif. Retours `{supported:false,reason:"..."}` ou exceptions conformément à l'API existante, pas de normalisation forcée des anciens contrats.
- Distinguer source sérialisée `toObject()` et valeurs préparées `system`. Une valeur par défaut peut être absente du source ; ne pas remplacer aveuglément absence, null ou valeur inconnue par zéro. Voir BUG-001 dans [KNOWN_ISSUES](KNOWN_ISSUES.md).
- Conserver preuves d'origine, UUID exacts, indices et identifiants ; comparer avant/après, enregistrer pending avant écriture non idempotente et finaliser après preuve. Pas de reprise automatique d'un pending. Éviter une file qui attend une autre file attendant la première. Notifications de suivi hors verrou lorsque possible.
- Logs préfixés `[PF1AE][Service]`, messages utiles et raisons stables ; détails techniques en console/diagnostic, ne pas afficher de code ou données privées. Les états d'échec ne doivent pas disparaître silencieusement.

## Interfaces et internationalisation

FR et EN dans [lang/fr.json](../lang/fr.json), [lang/en.json](../lang/en.json), ou mécanisme bilingue déjà employé dans le service. Conserver les identifiants de registre. UI discrète, même styles/sections natifs et vocabulaire PF1 français ; noms techniques PF1AE réservés aux paramètres, diagnostics, provenance et abonnements. Vérifier le DOM exact de la version cible avant de modifier un sélecteur. Gérer les deux hooks de rendu sans dupliquer les éléments ; ne pas inventer un emplacement si l'onglet n'est pas identifiable. Préférer `textContent`, échapper toutes les interpolations HTML et séparer code de données. Annuler sans mutation. Maquette ≠ capture de Foundry.

## Git et versionnement

- Branche `dev/vX.Y.Z-objet`, `fix/...` ou `docs/...` selon la tâche. Commits ciblés descriptifs (exemples historiques : « PF1AE v1.53.25 — fix omitted default equipment HP offset »). Squash merge utilisé historiquement ; ne pas réécrire les commits déjà publics. Vérifier l'autorisation dans [AGENTS](../AGENTS.md).
- Versions du manifeste X.Y.Z ; numéros prévisionnels dans roadmap, correctifs peuvent décaler. Préfixe de tag v. Release expérimentale créée par CI ; ne pas appeler « stable » avant critères. Docs seules : note Unreleased/documentation dans changelog, sans changer module.json ni forcer une republication.
- Toute API nouvelle : guide spécialisé, exemple minimal complet si utile, tests de cas négatifs et vrais contrats. Toute nouvelle suite doit être classée explicitement dans les deux workflows maintenus ; éviter de déplacer/supprimer les historiques sans audit.

## Mémoire documentaire

[INDEX](INDEX.md) oriente ; [STATUS](STATUS.md) et [HANDOVER](HANDOVER.md) sont courts et actualisés à chaque session ; [MEMORY](MEMORY.md) contient les enseignements non évidents, [DECISIONS](DECISIONS.md) les choix et leur justification, [REQUIREMENTS](REQUIREMENTS.md) les contrats attendus, [ARCHITECTURE](ARCHITECTURE.md) les implémentations, [KNOWN_ISSUES](KNOWN_ISSUES.md) les problèmes et [TESTING](TESTING.md) les preuves. Les nouveaux documents sont en français ; guides anglais historiques conservés. Références relatives respectant la casse. Dater une observation, identifier son SHA/version et distinguer source (code, CI, observation MJ, conversation, hypothèse). Ne pas mettre les conversations brutes, chemins privés ou données sensibles dans les documents. Préserver les fichiers/sections historiques et signaler une obsolescence au lieu de réécrire le passé.

