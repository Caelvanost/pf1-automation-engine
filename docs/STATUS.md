# État actuel — 11/12/2026

- Dernière préversion publiée : **1.53.26**, le 07/12/2026 à 11:31:11 UTC, [release et ZIP](https://github.com/Caelvanost/pf1-automation-engine/releases/tag/v1.53.26). Base fonctionnelle main `5ebcb60e1b091b19e65712b124e235a2384de039` ; manifeste cohérent, [PR #192](https://github.com/Caelvanost/pf1-automation-engine/pull/192) fusionnée, [CI PR](https://github.com/Caelvanost/pf1-automation-engine/actions/runs/47798367553) et [publication](https://github.com/Caelvanost/pf1-automation-engine/actions/runs/47810685507) réussies (66 suites maintenues, ZIP). Asset vérifié via métadonnées GitHub, non téléchargé ici.
- Dernière installation attestée : 1.53.25 / Foundry 13.351 / PF1 11.11 le 07/12 ; installation actuelle et worktree local inconnus. Éligibilité de l'armure confirmée ; KI-024 corrigé et testé en CI, mutation 35→30, porteur intact et F5 encore à valider en jeu.
- Demande du 11/12 : intégrer la convergence fonctionnelle avec NAS 3.0.2 dans [ROADMAP](ROADMAP.md). Inventaire sur README/tag et manifeste publics, pas audit exhaustif du code ni implémentation. Branche documentaire `docs/nas-convergence-roadmap` depuis la base fonctionnelle ci-dessus ; aucun bump ni nouvelle release nécessaire. CI de cette PR à vérifier séparément.
- P0 : geler les fonctionnalités pour la séance, vérifier les modules réellement actifs et effectuer les retests essentiels sur données neutres. Après séance : retest KI-024/BUG-001, AR01–10 puis audit de conflits NAS (ID distinct des anciens modules). Ne pas présumer la coexistence sûre ni activer deux moteurs.

## État de référence historique au 06/12/2026

## Référence vérifiée

- Dépôt : Caelvanost/pf1-automation-engine. Version fonctionnelle **1.53.25**, Foundry 13 (13.351), PF1 11.11. Commit source de référence **b06f58b1fb3c53df292cb6d94a50afb021df207e** sur main, avant restructuration documentaire. [Release v1.53.25](https://github.com/Caelvanost/pf1-automation-engine/releases/tag/v1.53.25) publiée le 05/12/2026 22:47:33 UTC, ZIP présent.
- Audit initial GitHub : seule branche distante main, aucune PR ouverte ; aucune visibilité sur worktree de l'utilisateur, modifications locales ou Codex. Branche documentaire dédiée à cette opération : `docs/persistent-project-memory` ; vérifier le head, la PR et son état en direct à chaque reprise, plutôt que supposer la fusion de cette documentation. Le SHA du commit documentaire ne peut pas être inscrit dans son propre contenu.
- Dernier workflow de publication du code : [47578757367](https://github.com/Caelvanost/pf1-automation-engine/actions/runs/47578757367), succès (66 suites maintenues, build, vérification paquet, upload). Sept historiques hors gate. Aucun test Foundry exécuté par cette session documentaire.
- Changement du 06/12 : documentation autonome, index, ADR, mémoire, état/passation, revue des exclusions Git ; aucun changement d'API/manifest/script/test. Version et release fonctionnelles restent identiques. Contrôles pré-publication : 14 ajouts, 6 modifications, aucune suppression, identité de tous les fichiers techniques, 512 liens relatifs et 16 ancres résolus. L'état de la CI de la PR documentaire doit être vérifié après publication de la branche (voir audit).

## Périmètre implémenté (ne pas confondre avec validation)

| Domaine | État du code | Preuve / limites |
|---|---|---|
| Événements, bootstrap, approbations, durées, groupes, chat actions, repos | Implémenté | Guides versionnés, tests Node ; cas réels partiels. |
| Attaques, JS, portée, couverture, eau, position, mouvement, auras | Implémenté | Certains scénarios confirmés ; compatibilité multi-client et intégrations à compléter. |
| Dégâts de base, RD/ER/critique, types personnalisés, NL | Implémenté | Validations réelles documentées sur périmètre de base et A–F/NL ; changements récents et catégories ambiguës non validés. |
| Munitions | Implémenté | 9/9 base confirmée avec Roll Bonuses désactivé ; ne vaut pas tous L. |
| Caractéristiques | API et six types restaurés | I/J/K et cas d'affaiblissements en jeu à retester ; autres opérations restent API. |
| Santé, conditions, Mort/Vaincu, saignement | Implémenté, partiel/opt-in selon service | Probe et natif, états complexes/restrictions non exhaustifs. |
| Niveaux négatifs, soins, régénération, massifs | Implémenté opt-in avec arbitrages | NV/NA, PH/RI, MD en jeu requis. |
| Objets équipés | v1.53.18–20 et correctif 1.53.25 | Diagnostic réel source HP, mutation 35→30 et persistance à retester. |
| Dialogue natif compagnon | Implémenté opt-in | ND réel à vérifier, une cible pour application. |
| Centre MJ | Implémenté (8 registres) | RC réel à vérifier ; pas de verrou commun. |
| Résultats d'action | v1.53.24 publiée | Deux sections, six types, boutons manuels, durées fixes ; AR en jeu requis. |
| Remplacement Roll Bonuses, états complexes | Planifié | Pas de moteur générique complet de bonus ; pas de remplacement exhaustif. |

## Dernière modification fonctionnelle

BUG-001 : item intact dont offset source est omis exclu du HUD. Correction dans `eoSnapshot`, diagnostic `eoInspect`, API `equippedObjects.inspect`, scénario de non-régression. [CHANGELOG](../CHANGELOG.md), [EQUIPPED-OBJECTS](EQUIPPED-OBJECTS.md), [KNOWN_ISSUES](KNOWN_ISSUES.md).

## Travaux ouverts / blocages

Contrats exacts ItemAction/ApplyDamage, modèles PF1 natifs et environnement local non accessibles ; aucun retest réel récent confirmé au-delà du diagnostic BUG-001. Les 44 cas A–K non validés restent ouverts, EX reportés explicitement. Les propositions d'ergonomie 1.53.25–29 d'une conversation antérieure doivent être renumérotées car 1.53.25 est déjà publiée. Voir [ROADMAP](ROADMAP.md).

Prochaine action recommandée : retester BUG-001 et AR01–10 dans Foundry 13/PF1 11.11 ; recueillir les diagnostics exacts et corriger uniquement les anomalies, puis ergonomie des résultats avant 1.54. Ne pas déclarer un jalon clôturé simplement parce qu'une release existe.

## À actualiser à chaque session

Date, version et commit réellement inspectés, branche et état du worktree (ou indisponible), PR/CI/release/asset effectivement vérifiés, changements significatifs, scénarios réellement exécutés, erreurs et limites, travaux ouverts et ordre exact de reprise. Mettre à jour [HANDOVER](HANDOVER.md) avec ce document.

