# Render lenses double-sided and drop the clip-on material

## Context and Problem Statement

[ADR 0017](./0017-engine-owned-material-for-clip-on-lenses.md) swapped
clip-on / solar lenses to an engine-owned material, gated on the
`isClipOn` prop, because the glb lenses reflected the environment like
chrome. It blamed the environment light and inconsistent authoring.

The cause was in the engine. The lenses are thin single-sided shells, so
the camera often sees their back face. Backface culling had been turned
off to keep them visible, but the material was not marked double-sided.
Filament then shades a back face with its front-facing normal, as if seen
edge-on, where glass reflects almost everything.

## Considered Options

* Call `setDoubleSided(true)` on the glb lens materials and remove
  `isClipOn`.
* Call `setDoubleSided(true)` but keep `isClipOn` as an override.
* Keep the engine-owned material.

## Decision Outcome

Chosen option: **double-sided glb lenses, no `isClipOn`**. The call also
disables culling, so lenses still show from every angle, and it exists in
both the C++ API and the Android binding.

Desktop Metal renders of the 31 tinted-lens glbs in the catalog showed
the chrome gone on the 25 models that had it. The other six author their
lenses as opaque and never had it.

`isClipOn` could also tint a clear lens, but it was never used that way:
clip-on glbs carry their own tinted lens. Keeping it would leave a
required prop that only makes lenses look worse.

### Consequences

* Good: each lens keeps its authored color, texture and gradient. The
  swapped material flattened them to one capped tint.
* Good: consumers no longer have to flag clip-ons per SKU, and Android no
  longer parses the glb to recover the tint.
* Good: clear lenses lose a faint haze and some glare.
* Bad: removing `isClipOn` is a breaking API change.
* Bad: a lens authored with a light tint now renders light, because the
  brightness cap is gone.
