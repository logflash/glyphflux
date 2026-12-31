import type { FontMorphSdfGlyphPair } from '../contracts/sdf'
import { alphaFromDistance, interpolate, shapeProgress, TEMPORAL_PROGRESS_STEPS } from './math'

// A flat interpolation depends only on two bytes. Many thousands of texels
// share the same pair. Cache the distinct inputs, never the rendered output.
const flatCodes = new WeakMap<FontMorphSdfGlyphPair, Uint16Array>()
let scratch: Uint32Array | undefined

export function flatInputs(pair: FontMorphSdfGlyphPair) {
  const cached = flatCodes.get(pair)
  if (cached) return cached
  const colors = scratch ??= new Uint32Array(65536)
  colors.fill(0)
  const { source, target } = pair
  if (source.distance.length !== pair.size ** 2 || target.distance.length !== pair.size ** 2) {
    throw new RangeError('Glyphflux distance-field buffers do not match the declared square size')
  }
  const seen = []
  for (let i = 0; i < source.distance.length; ++i) {
    const code = (source.distance[i] << 8) | target.distance[i]
    if (colors[code]) continue
    colors[code] = 1
    seen.push(code)
  }
  const codes = Uint16Array.from(seen)
  flatCodes.set(pair, codes)
  return codes
}

export function paintFlatGlyph(
  pair: FontMorphSdfGlyphPair,
  progress: number,
  ramp: number,
  palette: Uint32Array,
  pixels: Uint32Array,
) {
  const source = pair.source.distance
  const target = pair.target.distance
  const codes = flatInputs(pair)
  const colors = scratch!
  const t = shapeProgress(Math.round(progress * TEMPORAL_PROGRESS_STEPS) / TEMPORAL_PROGRESS_STEPS)
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i]
    colors[code] = palette[alphaFromDistance(interpolate(code >>> 8, code & 255, t), ramp)]
  }
  for (let i = 0; i < pixels.length; ++i) pixels[i] = colors[(source[i] << 8) | target[i]]
}
