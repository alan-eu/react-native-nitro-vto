# Blur what is behind translucent frames at skin distance

## Context and Problem Statement

A rough translucent part blurs what is behind it, more so when it is far
behind. Filament's screen-space refraction only looks at roughness, and blurs
as if everything were far away. A frame sits about 15 mm from the skin, so the
blur came out about 7 times too wide, and translucent rims looked like frosted
glass with no trace of the face behind them.

## Considered Options

* Lower the materials' index of refraction, and raise their specular color to
  keep the same reflections.
* Lower the materials' roughness.
* Give the parts a thickness.
* Use our own material for translucent parts.

## Decision Outcome

Chosen option: **lower the index of refraction**, from 1.5 to 1.15.

* Filament scales the blur down as the index nears 1, where a surface no longer
  bends light. At 1.15 the blur matches skin 15 mm behind the frame.
* The index also sets how much light is reflected. Multiplying the specular
  color by 8.2 gives the same reflections as before.
* gltfio's transmission material has no thickness, so nothing behind it moves.
* Lower roughness would also sharpen reflections. A thickness shifts what is
  behind but doesn't change the blur. Our own material would be one more to
  keep in step with gltfio's.

`GlbRefractionBlur` writes both values in the JSON of the glb in memory at
load. It leaves alone materials that author their own index.

The authoring tool flags 10 models as `diffuseTransmission`. This doesn't mean
milky: photos of one, 793026, show clear crystal, and two others have rims that
aren't see-through. They are treated like the rest.

### Consequences

Measured on desktop Metal renders of the 204 catalog glbs.

* Good: the blur on the skin goes from 5.2 mm to 0.8 mm on the roughest frame
  measured, where 0.8 mm is expected. It went from 2 mm to 0.1 mm on the
  smoothest one, where 0.3 mm is expected.
* Good: metal arms are no longer smeared over the nose pads in front of them.
* Good: reflections stay within 2 levels out of 255 on all models.
* Bad: the distance is the same for everything. The room seen through a rim is
  sharper than it should be, and the edge of the face shows as a line.
* Watch: this relies on how Filament derives the blur from the index. When
  upgrading, check that translucent rims still show soft skin.
