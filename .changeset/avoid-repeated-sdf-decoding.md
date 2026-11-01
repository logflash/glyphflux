---
'glyphflux': patch
---

Avoid decoding cached SDF glyph pairs again when multiple endpoints load a shared prepared manifest. Decode base64 pixel data with a direct byte loop instead of a per-byte iterator callback, reducing preparation time without changing the rendered glyphs.
