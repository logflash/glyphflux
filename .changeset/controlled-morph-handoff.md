---
"glyphflux": minor
---

Support handoffs between controlled and live morphs with `captureFrame()`, `setFrame()`, `interruptFontMorph()`, and an optional controller argument to `beginFontMorph()`. Pass viewport bounds to `setProgress()` to control position and size independently of glyph shape.

Redirect in-flight navigation toward the next matching endpoint with a damped spring. Preserve position and velocity across successive turns and record the timing and path for replay.

Use these controls in the demo to transition between Controlled and View modes, including mid-animation reversals. Stabilize text sizing across window sizes and prevent refresh snapshots from repainting the visible morph.
