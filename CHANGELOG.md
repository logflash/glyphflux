# glyphflux

## 0.5.1

### Patch Changes

- 0f91797: Keep morphs aligned with the page while scrolling, including when a worker frame is delayed or a transition reverses.

## 0.5.0

### Minor Changes

- 291f4cc: Support decoding, calibrating, and painting live morphs in a worker. Add an optional compact canvas that follows the text through interrupted transitions.

## 0.4.0

### Minor Changes

- 23e5e01: Add `glyphflux cache diff` and `glyphflux cache sync` to manage losslessly compressed outlines by title. Reuse them with `--outline-cache`, compile manifests in memory with `compileGlyphflux()`, and cache glyph alignment results with the `cacheRegistration` hook.

## 0.3.2

### Patch Changes

- b91e45d: Speed up SDF glyph compilation by about 2× on the multilingual demo corpus while preserving byte-identical compiled output.

## 0.3.1

### Patch Changes

- 145d621: Respect browser text scaling and baseline placement when switching demo modes. Make the moving word selectable in Controlled mode and exclude the two reference words from selection.

## 0.3.0

### Minor Changes

- 5fd732f: Support handoffs between controlled and live morphs with `captureFrame()`, `setFrame()`, `interruptFontMorph()`, and an optional controller argument to `beginFontMorph()`. Pass viewport bounds to `setProgress()` to control position and size independently of glyph shape.

  Redirect in-flight navigation toward the next matching endpoint with a damped spring. Preserve position and velocity across successive turns and record the timing and path for replay.

  Use these controls in the demo to transition between Controlled and View modes, including mid-animation reversals. Stabilize text sizing across window sizes and prevent refresh snapshots from repainting the visible morph.

## 0.2.2

### Patch Changes

- 431b33e: Update the Glyphflux demo and README animation. Preserve slider progress and theme across reloads, replay view transitions on Back and Forward, and fix flicker when restoring a morph at either endpoint.

## 0.2.1

### Patch Changes

- 2287a2f: Match SDF endpoint coverage to browser-rendered text to reduce visible changes in weight when a morph starts or finishes.

## 0.2.0

### Minor Changes

- bc91326: Support reversing in-progress font morphs from the last rendered frame, preserving visual continuity across repeated interruptions. Record reversal progress for accurate replay and cancel active morphs when the document language changes.

## 0.1.8

### Patch Changes

- 3498799: Avoid decoding cached SDF glyph pairs again when multiple endpoints load a shared prepared manifest. Decode base64 pixel data with a direct byte loop instead of a per-byte iterator callback, reducing preparation time without changing the rendered glyphs.

## 0.1.7

### Patch Changes

- 07a9d21: Preserve glyph ink that extends beyond the text layout box during outline morphs. Size the SVG mask and fill to cover both endpoints, including negative letter spacing and overhanging glyphs, and refresh those bounds when controlled endpoints change. This fixes clipped stroke tips at the end of live and replay morphs.

  Ease timed outline progress to zero speed at both endpoints so live animations and replay settle smoothly into native text. Keep manually controlled progress direct and preserve the exact endpoint handoff without cross-fading intermediate glyphs.

## 0.1.6

### Patch Changes

- 587b23c: Preserve counters when outline morphs pair self-overlapping font contours with explicit holes, such as Source Serif 4 and IBM Plex Sans digits. Normalize affected glyph silhouettes using the nonzero fill rule before matching boundaries, while retaining original curves for unaffected glyphs. The same prepared outlines are used by live animations and replay.

## 0.1.5

### Patch Changes

- b387dbd: Update the demo's TanStack Start dependency and standalone lockfile to resolve CVE-2026-102989, including the patched server core. This fixes Vercel's security deployment block and ensures local and self-hosted demo builds use the patched dependencies.

## 0.1.4

### Patch Changes

- 43bffa6: Derive morph weights from endpoint font styles, preventing mismatches between generated glyphs and native text. Remove the extra transformed-text frame at completion to prevent a visible weight flash. Verify direct handoff to native text across desktop and mobile demo transitions.

## 0.1.3

### Patch Changes

- 78f8580: Group the Glyphflux logo, wordmark, and GitHub icon into one repository link with a shared hover state throughout the demo site.

## 0.1.2

### Patch Changes

- 877f32e: Add Glyphflux branding and polish the demo site with full-page view states, stable controls, an updated showcase animation, and deterministic GIF color encoding.

## 0.1.1

### Patch Changes

- 5cede7b: Calibrate SDF endpoint alignment against native browser font rasterization at the active device-pixel ratio, preventing visible vertical jumps when controlled morphs, view transitions, and replay hand off to settled text.
