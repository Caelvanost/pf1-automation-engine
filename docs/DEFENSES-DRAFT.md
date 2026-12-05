# PF1AE — Conditional defenses & cover (development draft)

> **Document historique de conception.** Plusieurs briques décrites ci-dessous ont depuis été publiées. L'indication « not released / not production-ready » décrit la période du brouillon, pas le statut de tous les services actuels. Voir [ARCHITECTURE](ARCHITECTURE.md), [STATUS](STATUS.md) et le [CHANGELOG](../CHANGELOG.md) ; les validations réelles restent distinctes.

Foundry VTT **13.351** · PF1 **11.11** · **not released / not production-ready**

## Existing PF1 services reused

- `api.attackResolution.resolveAttack` reads native `system.attributes.ac.normal|touch|flatFooted.total` and compares to the **already rolled** PF1 d20. This module does **not** roll another d20 or mutate an Actor's native CA.
- `api.saveContext._fromNativeSaveOptions` validates native `rollOptions.reference` from a PF1 ChatMessage and the exact source of a Reflex save.
- The PF1 `pf1PreActorRollSave(actor,rollOptions,saveId)` hook is used to add explicit source-bound Reflex cover bonuses *before* the system performs the saving throw.
- No automatic damage mitigation, concealment handling, or permanent class features.

## `api.defenseModifiers`

This API is independent of feats and classes. Persistent declarative records are stored on the actual **Item** source as `flags["pf1-automation-engine"].defenseModifiers`. Foundry's native document ownership and update permissions authorize writes; no sockets transmit executable JavaScript.

```js
const api=game.modules.get('pf1-automation-engine').api.defenseModifiers;
await api.register({
  key:'source-specific-defense',
  sourceItemUuid:item.uuid,
  defenderUuid:item.actor.uuid,
  attackerUuid:'Actor.verified-attacker-uuid', // optional
  bonusType:'deflection',
  value:4,
  defenses:['normal','touch','flatFooted'],
  reason:'source item condition',
  expiresOnDeathOf:'Actor.verified-attacker-uuid' // optional; confirmed dead status only
});
await api.remove({
  key:'source-specific-defense',
  sourceItemUuid:item.uuid,
  defenderUuid:item.actor.uuid
});
```

Keys are stable and idempotent for a given source Item; an update with the same key replaces only that source's record. Modifiers survive F5, reconnection and scene changes as Item document flags.

```js
const outcome=api.evaluate({
  defenderActor:targetActor,defenderUuid:targetActor.uuid,
  attackerUuid:attackerActor.uuid,
  defense:'normal', // normal|touch|flatFooted|ref
  nativeTypes:{deflection:2}, // VERIFIED breakdown of native PF1 bonuses
  nativeTypesComplete:false
});
// {status:'resolved',total:2,...} means 2 ADDITIONAL points,
// because +2 deflection is ALREADY present in the native CA.
```

**Typed stacking:** most named types use their highest bonus; `dodge`, `circumstance` and `untyped` are handled as stackable categories for this first draft. A typed bonus with no trustworthy native breakdown returns `status:'uncertain'` and **no effective value**. This protects against double-counting but currently prevents automatic application in many normal PF1 actors. Exact special stacking exceptions remain for future generic API work.

**Source restrictions:** the Item must belong to the defender Actor. The caller must have native owner authorization. Tokens using synthetic Actors retain their exact `Scene.<id>.Token.<id>.Actor.<id>` UUID. There are no class- or feat-specific handlers.

## `api.coverDetection`

```js
const cover=game.modules.get('pf1-automation-engine').api.coverDetection;
const automatic=cover.inspect({
  attacker:attackerToken,target:defenderToken,attackType:'ranged'
});
const explicit=cover.manual({
  type:'normal',reflexProtected:true,spreadBypasses:false
});
```

Cover mapping (PF1e):

| Type | Native CA addition | Reflex addition |
| --- | ---: | ---: |
| none | 0 | 0 |
| partial | 2 | 1 |
| normal | 4 | 2 |
| soft | 4 | 0 |
| improved | 8 | 4 |
| total | not numeric | not numeric |

A **confirmed** result is produced only for basic unobstructed same-elevation 1×1 square-grid circumstances with known, empty wall/region/tile collections and no creature in the possible intervening corridor. All walls, complex geometry, unknown obstacles, elevation differences, multi-square creatures and possible soft cover return **uncertain** or **impossible**. This is deliberately not a complete PF1 line-of-effect or corner-ray algorithm.

A manual result can be recorded by a GM only when the GM has verified the physical situation. Partial/improved cover and their visual conditions remain GM judgements. `improvedCoverEvasion` is a **diagnostic only**, never an automatic damage alteration. Total cover never becomes an arbitrary +AC.

### Attack resolution

The existing `attackResolution.resolveAttack` now accepts a verified `coverAssessment` and `nativeBonusTypes`. When a positive cover assessment is supplied, the native breakdown must explicitly establish the already-included `cover` bonus (e.g. `nativeBonusTypes:{cover:0}`) or establish that all native types have been verified; otherwise it fails closed. It never adds environmental cover to an existing native cover bonus a second time. Uncertain or total-cover assessments cause `resolution:'indeterminate'`. The legacy `coverBonus` option remains supported for existing consumers. This comparison takes place **after** PF1 has rolled the attack, without creating a new roll.

## Native Reflex-cover bridge — `api.coverSaves`

An authorised GM or defender owner may save a **manual cover choice** for an exact native attack/spell ChatMessage:

```js
await game.modules.get('pf1-automation-engine').api.coverSaves.setManual({
 message:sourceMessage,defenderActor:targetActor,
 selection:{type:'normal',reflexProtected:true,spreadBypasses:false}
});
```

The setting persists on the source ChatMessage. During a later **native Reflex save** with the **same** `rollOptions.reference`, the bridge validates its source using `saveContext` and includes `2[Cover]` / `2[Abri]` in native `rollOptions.bonus` **before** the d20. It leaves Fortitude, Will, unrelated sheet saves, and rolls without a verified source untouched. If native cover is already in the formula, no second bonus is added. It never performs a replacement save or edits damage.

**Important:** The API exists, but a usable native attack-dialog manual cover selector and verification of real PF1 11.11 interactions remain pending. Automatic geometry-to-Reflex integration is deliberately disabled until exact provenance and line of effect are established.

## Read-only three-dimensional cover trajectory diagnostics

The optional **`api.cover3D`** service checks the installed module versions (tested source trees: Wall Height **7.0.8**, Levels **6.1.0**, Better Roofs **3.0.0**) and returns sample three-dimensional collision observations. It does **not** change AC, Reflex bonuses, hit determination, damage, scene flags, token elevations, or documents. Its result is always **`authoritative:false`**, with no `coverType` or numerical bonus.

```js
const cover3D=game.modules.get("pf1-automation-engine")?.api?.cover3D;
const diagnostic=cover3D?.inspect({
  attacker: canvas.tokens.controlled[0],
  target: [...game.user.targets][0]
});
console.log(diagnostic);
// {
//   status: "collision-detected" | "sampled-clear" | "uncertain" | "impossible" | "unavailable",
//   authoritative: false, coverType: null, acBonus: null, reflexBonus: null,
//   modules: [{id:"wall-height", installedVersion:"7.0.8", ...}, ...],
//   rays: [{originCorner:0, targetCorner:0,
//           from:{x,y,z},to:{x,y,z},
//           state:"collision"|"clear"|"unknown"|"unavailable"|"error",
//           point:{x,y,z}?}],
//   walls: [{id,bounds:{bottom,top,known},door,doorState,moveRestriction}],
//   tiles: [{id,elevation,rangeTop,noCollision,blockingFlag,betterRoofsMode,overhead}],
//   warnings:[],counts:{clear,collision,unknown}
// }
```

The adapter checks 4 inset corners of the attacker's **occupied rectangle** against 4 inset corners of the defender's rectangle (16 diagnostics). Inset corners are merely safe test samples, not yet a full PF1 3D corner-ray decision. If both token placeables have a numeric `losHeight`, it uses that sight height as the provisional launch/target sampling height; otherwise it uses the token's elevation and adds an explicit `physical-token-height-unverified` warning. Token/scene/obstacle data are never written.

- **Wall Height:** read `WallDocument.flags["wall-height"].bottom|top`, corresponding to `getWallBounds` in the inspected Wall Height 7.0.8 source. Open/closed doors and restrictions are reported but not interpreted as projectile-blocking rules.
- **Levels:** call `CONFIG.Levels.API.testCollision(p0,p1,"collision")` with `{x,y,z}` points; classify a finite 3D point as `collision`, `false` or `null` as `clear`, and any other response/error as uncertain. These are **Levels collision observations**, not proof of ballistic obstruction or full PF1 cover.
- **Better Roofs:** read `flags.betterroofs.brMode` alongside tile elevation, `flags.levels.rangeTop`, `flags.levels.noCollision` and `overhead`. Roofing occlusion is **not** silently equated with physical protection.
- All three integrations are **optional**: missing modules, unsupported versions, unclassified regions, unknown physical heights, and tile exceptions produce explicit diagnostics without a guessed bonus.

**Testing limitations:** The upstream source tags include code identified by release names; their embedded manifests have sometimes differed from release numbers. The exact installed runtime versions and any differences in the packaged code must still be validated in a live Foundry 13.351 / PF1 11.11 world. No automatic bonus application or 3D overlay is enabled by this adapter.

## PF1e cover interpretation and attack-resolution bridge

The new **`api.coverPF1.inspect({attacker,target,attackType})`** service interprets rays from the four corners of the attacker's square to all four corners of the defender's square. In the ranged/reach case, it checks every attacker-origin choice and accepts a fully clear origin; for adjacent melee, it considers all attacker origins. It examines native wall segments, documented Wall Height vertical bounds and door states, and interposed square tokens as potential soft cover.

This is a **conservative first rules pass**, not full 3D line of effect: only same-elevation **1×1** token squares and known, uniform sampling heights can return `confirmed` classifications. Large/rectangular tokens, raised/lowered positions, roofs/physical tiles, ambiguous wall contacts, invalid/missing heights, wall restrictions and possible total cover remain `uncertain`. `coverPF1.inspect` can output `none` (+0), `normal` (+4 CA / +2 Ref in eligible circumstances), or `soft` (+4 CA / no Ref) if it can prove the relevant geometry. It does not automatically classify improved or partial cover.

```js
const api=game.modules.get('pf1-automation-engine').api.coverPF1;
const result=api.inspect({
 attacker:canvas.tokens.controlled[0],
 target:[...game.user.targets][0],
 attackType:'ranged' // ranged | melee | reach
});
// {status:'confirmed',type:'normal',acBonus:4,reflexBonus:2,origins:[...]}
// or {status:'uncertain',type:null,acBonus:null,reason:'...'}
```

**Native attack integration:** the existing `attack-events.js` now obtains the exact source and target token in a single-target attack. Where the rules service reports `confirmed`, it passes the assessment to `attackResolution.resolveAttack` and publishes its diagnosis in the existing `pf1aeAttackResolution` event as `targetResults[].coverDiagnosis`. No extra attack roll or chat card is created. This does not retroactively alter Foundry's native attack formula.

**Cover baseline is an absolute safety gate.** A confirmed +4 cannot automatically be applied to a native AC total without checking whether that total already includes a cover bonus. For callers with a **verified** `nativeBonusTypes:{cover:0}`, `resolveAttack` can calculate CA+4 immediately. If it receives `{cover:4}`, no bonus is duplicated. Without verified native breakdown, the outcome is `indeterminate` rather than claiming an incorrect hit or miss. Consequently, this branch **does not yet deliver universal automatic CA** on all native PF1 character sheets; reliable extraction of native cover provenance remains a publication blocker.

No active item feat or class rule is implemented in this new service.

## PF1 v11.11 native AC provenance and extended occupied spaces

**Exact upstream PF1 v11.11 source:** `ActorPF.getSourceDetails(path)` is defined in `module/documents/actor/actor-pf.mjs` and exposes entries with `modifier`, `value` and (for competing types) `disabled`. The native adapter `api.nativeCover.inspect({actor,defense})` reads `system.attributes.ac.normal|touch|flatFooted.total` through the corresponding `getSourceDetails("system.attributes.ac.TYPE.total")` path. It only recognizes reliably typed `cover` entries and refuses to derive a numeric baseline from untyped/misc/non-numeric sources, conflicting active cover sources or unknown types.

```js
const api=game.modules.get("pf1-automation-engine").api;
console.log(api.nativeCover.inspect({actor:targetActor,defense:"normal"}));
// {status:"resolved",nativeCover:0|4,...} OR
// {status:"uncertain",nativeCover:null,reason:"..."}
```

**Automated attack integration:** for a confirmed cover assessment, `attackResolution.resolveAttack` first uses any explicitly verified `nativeBonusTypes.cover` supplied by its caller; otherwise it calls `nativeCover.inspect`. It adds only `Math.max(0, environmentalCover - alreadyIncludedNativeCover)` to the native AC and returns a source diagnostic. This is a per-attack effective-defense comparison, not an Actor sheet change. An unreliable breakdown leaves the outcome `indeterminate` rather than double-charging a potential +4.

**Scope/limits:** native AC source entries identify declared modifier *types*, not an item's semantic intent. If an item author encoded cover under the wrong type, no rules engine can reliably identify it without explicit metadata. PF1AE therefore returns `uncertain` for any non-zero untyped/misc AC source. The adapter also requires in-world validation against real prepared PF1 11.11 Actors before release; an empty native breakdown is trusted only as having **no declared typed cover bonus**, never as proof that all arbitrary homebrew effects have been accounted for.

**Large tokens:** `coverPF1.inspect` now accepts grid-aligned rectangle spaces of integer width/height **1–8 squares**. It considers all unique corners of the attacker's occupied grid squares and the four outer corners of the target space. The attacker has `(width+1)×(height+1)` possible ray origins; target corners remain four. This extends the ranged and non-adjacent reach rules without treating a large token as a point. Adjacent melee involving large tokens and any walls remains conservative/uncertain pending verified PF1 selection of individual occupied squares.

**Multi-elevation:** where attacker and defender have different elevations, all corner-ray samples are checked with the installed Levels 3D `CONFIG.Levels.API.testCollision(...,"collision")` adapter. A **fully empty, physically classified scene** with no collisions can return no cover; a Levels collision, wall crossing, rooftop, uncertain ray height, or region obstacle triggers `uncertain`. Wall crossings on a *sloping* shot are not yet awarded normal cover merely from an endpoint height: the adapter avoids a false +4/+0 until exact 3D intersection testing is complete. These are optional integrations and never change a native Levels document.

## Remaining required work before publication

1. Verify and integrate the native PF1 11.11 attack dialogue's actual lifecycle for automatic/manual cover selection without race conditions.
2. Expand the new conservative PF1 corner-ray engine to full PF1 wall/line-of-effect algorithms for ranged, adjacent melee, reach attacks, large/rectangular tokens, and soft cover, with verified 3D collision semantics.
3. Validate the newly implemented `ActorPF.getSourceDetails()` native cover breakdown against actual PF1 11.11 Actors, including untyped/custom and third-party AC effects; extend typed conditional modifier validation where needed.
4. Add source-specific results and reproducible provenance to native attack and saving throw chat cards, without spawning extra rolls or chat messages.
5. Develop and test source-dependent improved-cover evasion messaging, full expiry on verified resource-restoring rests, multisession and multiclient ownership; enforce all remaining permission cases.
6. Deliver and validate the full **Bastion du Bien** `postUse` Script Call with the precise native ability context and proper expiry. No paladin rule will be hardcoded in the engine.
7. Complete the requested rule regression matrix and real-world Foundry multiplayer manual acceptance testing.

**Release policy:** The working branch/PR remains a draft. Do not merge into `main` or publish a v1.35.0 ZIP until these integration gaps are addressed and the CI gate passes.
