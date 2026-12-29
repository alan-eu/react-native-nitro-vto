# Bend the light that goes through translucent parts

## Context and Problem Statement

gltfio's transmission material shows what is straight behind each point, with
the tint of the part. A crystal rim is a thick, rounded bar: near its edges it
bends light by large angles, and shows the side of the face or the room instead
of what is right behind. Without that, crystal frames looked like flat tinted
film. Against dark hair they turned black, where photos show skin tones.

## Considered Options

* Keep gltfio's material.
* Give the parts a thickness, so that Filament moves what is behind.
* Bend light in our own material, with the functions Filament documents.
* Bend light in our own material, by reading the image Filament renders for its
  own refraction.

## Decision Outcome

Chosen option: **our own material, with documented functions only**.

* gltfio's materials can't be extended, and a thickness only shifts what is
  behind by a small amount.
* Reading Filament's image would also show the glasses in the bent light. But
  nothing about it is documented, so an upgrade could break it silently.

`TranslucentPartRenderer` puts the material on rims, temples and nose pads that
let light through. Lenses and parts that blend by alpha keep theirs.

* Each part is taken as a round bar that bends light once going in and once
  coming out. The normals say how it curves. Rims run around the lenses, temples
  front to back.
* The bent ray is aimed at two ellipsoids that stand in for the head and the
  nose. Where it meets them or passes behind the head, the material reads the
  camera feed at that point. Elsewhere it reads the environment map.
* Rays that barely bend stay with Filament's refraction, so solid parts still
  show behind translucent ones (ADR 0024) with the blur of ADR 0025.
* The index of refraction is 1.5 for bending only. The surface keeps the value
  of ADR 0025.
* In preview mode nothing bends, since the background is the same everywhere.

### Consequences

Measured on desktop Metal renders of 7 crystal frames, against path-traced ones,
and on a Galaxy A54.

* Good: rims in front of dark hair pick up skin tones, and their edges show.
* Good: on the A54, the 13 demo models stay at 60 frames per second.
* Good: preview mode looks the same as before.
* Neutral: translucent parts now always draw before clear lenses. The order used
  to change with the angle, and lens reflections over temples came and went.
* Bad: the textures of these parts are in GPU memory twice, since gltfio still
  loads its own. It adds 22 MB for the median model, and 90 MB for the largest.
* Bad: strongly bent light shows the camera feed, without the solid parts of the
  glasses that should be in it.
* Bad: light bent towards the front of the room comes from the environment map,
  which is white. The inner walls of rims look too bright in a dim or warm room.
* Bad: the material has to be kept in step with gltfio's.
