# Show parts behind tinted lenses and translucent frames

## Context and Problem Statement

Filament draws every refractive material in one pass. Each one shows what is
behind it by sampling a copy of the screen taken before that pass, so
refractive parts never see each other
([ADR 0009](./0009-use-transmission-for-realistic-lenses.md),
[ADR 0019](./0019-spec-parity-for-transmission-rendering.md)). This shows in
two places:

* **Tinted lenses** (31 of the 204 catalog glbs). A temple behind the lens
  isn't in the copy. Drawn before the lens, it is hidden. Drawn after, it
  covers the lens and has no tint.
* **Solid parts** (34 glbs), such as nose-pad arms, that use
  `KHR_materials_specular`. gltfio picks the first of its shaders that
  supports a material, and for these it is the transmission one. They become
  refractive with nothing to transmit, and vanish behind translucent rims and
  nose pads.

## Considered Options

For the lenses:

* Draw each lens after everything else, in two blended draws: one multiplies
  the screen by the tint, the other adds the reflections.
* Make the temples opaque.
* Draw lenses in a later refraction pass, with render channels.

For the solid parts:

* Add an empty `KHR_materials_clearcoat` to their materials in memory.
* Remove `KHR_materials_specular` from their materials in memory.
* Provide our own material selection to gltfio.

## Decision Outcome

Chosen options: **two blended draws for tinted lenses**, and **an empty
clearcoat for solid parts**. Both edit the JSON of the glb in memory at load;
the files are untouched.

Tinted lenses:

* `GlbTintedLenses` finds them, reads how their material is authored, and
  duplicates their geometry entry. `TintedLensRenderer` puts one of our two
  materials on each copy.
* A lens tints what is really on screen, so it works for see-through temples
  too. 12 of the 21 sun models have them, which rules out opaque temples.
* Filament doesn't support refraction in more than one render channel.
* Lenses are closed shells, so the tint culls back faces to apply once, and
  the reflection only keeps the nearest surface. The tint must not write
  depth: the two materials compute slightly different depths, and highlights
  lost triangles at some angles.
* Clear lenses keep gltfio's material.

Solid parts:

* A clearcoat of zero doesn't change the look, but the only gltfio shader that
  supports both extensions is the one made for specular, which draws in the
  opaque pass.
* gltfio ignores the specular textures and the index of refraction of
  materials with a clearcoat, so `GlbSolidParts` sets them back after load.
* Without specular, black frames would reflect 4% of the light instead of the
  0.3% they are authored with, and look glossy.
* The Android binding hides the specular fields a custom selection needs.

### Consequences

Measured on desktop Metal renders of the catalog.

* Good: temples show through tinted lenses with the tint on all 31 models. The
  lens color itself stays within 2 levels out of 255 on 28 of them. One gets 4
  levels lighter. Two get up to 9 levels darker, because their tint texture is
  slightly transparent and that is ignored.
* Good: solid parts show through translucent ones, and solid temples no longer
  fade behind clear lenses.
* Neutral: tinted lenses no longer bend what is behind them.
* Neutral: near profile, a curved lens is crossed twice and gets darker there.
* Bad: the textures of a tinted lens are in GPU memory twice, since gltfio
  still loads its own.
* Bad: parts that are only solid in their texture still draw as refractive.
  Temples stay hidden behind the translucent rims of 4 models, and rims behind
  the nose pads of 30.
* Bad: clear lenses still fade see-through temples, by about 16%.
* Watch: the clearcoat relies on how gltfio picks shaders. When upgrading
  Filament, check that solid parts still get `specular_ubershader`.
