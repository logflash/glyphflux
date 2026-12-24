import type { FontMorphRaster } from './rasterize'

const ORTHOGONAL = 3
const DIAGONAL = 4

/** Deterministic chamfer distance to the nearest background pixel. */
export function glyphDistanceField(raster: FontMorphRaster) {
  const { width, height, data } = raster
  const distances = new Uint16Array(data.length)
  for (let index = 0; index < data.length; index += 1) {
    distances[index] = data[index] ? 0xffff : 0
  }

  // Each pass sees the preceding pixel and the three adjacent pixels
  // in the preceding row. Mirror the offsets without allocating per pixel.
  for (const step of [1, -1]) {
    const first = step === 1 ? 0 : width - 1
    const rowStep = step * width
    let index = step === 1 ? 0 : width * height - 1
    for (let row = 0; row < height; row++) {
      for (let x = first; x >= 0 && x < width; x += step, index += step) {
        if (!data[index]) continue
        let best = distances[index]
        if (x !== first) best = Math.min(best, distances[index - step] + ORTHOGONAL)
        if (row > 0) {
          const above = index - rowStep
          best = Math.min(best, distances[above] + ORTHOGONAL)
          if (x > 0) best = Math.min(best, distances[above - 1] + DIAGONAL)
          if (x + 1 < width) best = Math.min(best, distances[above + 1] + DIAGONAL)
        }
        distances[index] = best
      }
    }
  }
  return distances
}
