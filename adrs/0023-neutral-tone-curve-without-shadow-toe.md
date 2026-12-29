# Remove the shadow toe from the neutral tone curve

## Context and Problem Statement

[ADR 0019](./0019-spec-parity-for-transmission-rendering.md) switched the
view to Khronos PBR Neutral on the basis that it leaves colors unchanged
below its ~0.76 knee, so the camera feed would round-trip. It doesn't. The
curve first subtracts up to 0.04 (linear) from every channel, to cancel the
4% of light a glossy surface reflects in a product viewer.

The camera feed has no such reflection to cancel, so it lost its shadows:
grey 47 displayed as 18, and dark skin (90, 58, 44) as (80, 38, 8). Dark
frames were crushed the same way, with their reflections and patterns
fading to black.

## Considered Options

* Keep PBR Neutral's highlight rolloff and drop the toe.
* Keep PBR Neutral and lift the background materials by the amount the toe
  removes.
* `LinearToneMapper`.

## Decision Outcome

Chosen option: **PBR Neutral without the toe**, in `NeutralColorGrading` on
both platforms. Colors are unchanged while their brightest channel is below
0.8 linear. Above that, the rolloff is PBR Neutral's.

* Lifting the backgrounds would fix the feed but not dark frames, and
  refraction would sample the lifted feed, the distortion ADR 0019 removed.
* `LinearToneMapper` clips highlights harshly (ADR 0019).

Filament's Android API can't take a custom tone mapper. On iOS, subclassing
`ToneMapper` doesn't link, because the prebuilt library has no RTTI. So the
curve is a `customLut`, computed at startup. The table only accepts values
in [0, 1]. Clipping HDR values to fit would shift the hue of bright metal
reflections, so `GenericToneMapper` compresses the range smoothly first and
each table entry undoes it.

Everything else in ADR 0019 stands.

### Consequences

* Good: the camera feed and preview background display as given, within one
  level out of 255 up to about 225. Both platforms use the same curve.
* Good: on desktop renders of all 204 catalog glbs over a face, the share of
  glasses pixels crushed to black went from 11% to 2%, with no added glare.
* Neutral: near-white still rolls off. White displays as 236, up from 234.
* Watch: the 0.90 brightness factor in `camera_background.android.mat` was
  tuned against the old curve and needs another look on a device.
