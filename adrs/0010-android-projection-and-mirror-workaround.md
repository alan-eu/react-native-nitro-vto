# Android: derive the frustum from ARCore + mirror X per-entity to preserve refraction

> Revised 2026-12-30: this first took only the vertical FOV from ARCore and
> assumed a centered lens, which shifted the glasses by 4 mm on a Galaxy A54.

## Context and Problem Statement

ARCore's projection matrix for the front camera bakes the camera
mirror as `m[0] < 0`. On the Filament GL backend, calling
`setCustomProjection` with that matrix silently breaks the
screen-space refraction pass — lenses sample black instead of the
framebuffer. We need refraction to keep working (ADR 0009) without
flipping the camera or losing tracking accuracy.

## Considered Options

* Pass ARCore's projection directly via `setCustomProjection` —
  refraction breaks.
* Derive the vertical FOV from ARCore's matrix and use Filament's
  `setProjection(fov, aspect, near, far)`; mirror X on every
  ARCore-tracked transform (face mesh, glasses, debug overlay) at the
  *model-matrix* level.
* Same, but derive the whole frustum and use Filament's
  `setProjection(PERSPECTIVE, left, right, bottom, top, near, far)`.
* Drop refraction on Android.

## Decision Outcome

Chosen option: **derive the frustum + per-entity X mirror**. Concretely:
- `VTORenderer.kt` reads `frame.camera.getProjectionMatrix(...)`,
  takes the scale from `m[0]` / `m[5]` (without the mirror) and the
  position of the lens axis from `m[8]` / `m[9]`, and passes the
  matching frustum to `setProjection`.
- The lens axis doesn't land exactly in the middle of the image, and
  how far off it is depends on the phone: 15.7 px sideways on a Galaxy
  A54, 2.2 px on a Pixel 5. The FOV overload can't express it.
- Every ARCore-tracked transform negates row 0 of its 4×4 model
  matrix before binding (`m[0]/m[4]/m[8]/m[12] *= -1`). This keeps
  the *view* matrix determinant-positive — Filament's refraction
  pass relies on that invariant.

### Consequences

* Good: refraction works on the GL backend.
* Good: iOS Metal needs none of this; iOS uses
  `setCustomProjection` directly.
* Bad: every new ARCore-tracked entity has to remember the mirror —
  silent breakage if forgotten.
* Bad: the workaround is non-obvious; without ADR 0009 + this one
  the next contributor will "fix" it back to direct projection and
  re-break refraction.
