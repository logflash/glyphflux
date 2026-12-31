import type { FontMorphSdfGlyphPair } from './contracts/sdf'
import { adjustedAlpha, coverageMasks, edgeGain } from './coverage'
import { fontMorphSdfCoverageRamp, renderFontMorphSdfAlphaFrame } from './sdf-runtime'

export interface RasterRequest {
  native: ImageData
  side: 'source' | 'target'
  ratio: number
  matchesAdvance: boolean
  color: { red: number; green: number; blue: number }
  glyphs: {
    glyphKey: string
    compiled: FontMorphSdfGlyphPair
    left: number
    top: number
    width: number
    height: number
  }[]
}

export interface RasterResult {
  verticalOffset: number
  gain: number
  masks?: { add: ImageData; remove: ImageData }
}

function alphaRowProjection({ data: pixels, width, height }: ImageData) {
  const projection = new Float64Array(height)
  let index = 3
  for (let y = 0; y < height; y++) {
    let sum = 0
    for (let x = 0; x < width; x++, index += 4) sum += pixels[index]
    projection[y] = sum
  }
  return projection
}

function normalizedProjection(projection: Float64Array) {
  let mass = 0
  for (const value of projection) mass += value
  if (mass <= 0) return null
  return Float64Array.from(projection, (value) => value / mass)
}

function projectionCenter(projection: Float64Array) {
  let mass = 0
  let moment = 0
  for (let index = 0; index < projection.length; index += 1) {
    mass += projection[index]
    moment += projection[index] * index
  }
  return mass > 0 ? moment / mass : null
}

function sampleProjection(projection: Float64Array, position: number) {
  const lower = Math.floor(position)
  const fraction = position - lower
  const left = lower >= 0 && lower < projection.length ? projection[lower] : 0
  const right = lower + 1 >= 0 && lower + 1 < projection.length ? projection[lower + 1] : 0
  return left + (right - left) * fraction
}

/**
 * Matches the generated endpoint's vertical coverage to the browser's native
 * font rasterizer. CSS baselines align line boxes, but Canvas/SDF and DOM text
 * can choose adjacent device-pixel rows for the same outline. Matching their
 * normalized row profiles removes that platform- and DPR-dependent handoff.
 */
function matchedVerticalRasterOffset(
  nativeProjection: Float64Array,
  sdfProjection: Float64Array,
  ratio: number,
) {
  const native = normalizedProjection(nativeProjection)
  const sdf = normalizedProjection(sdfProjection)
  if (!native || !sdf) return 0
  const nativeCenter = projectionCenter(native)
  const sdfCenter = projectionCenter(sdf)
  if (nativeCenter === null || sdfCenter === null) return 0

  const centerDelta = nativeCenter - sdfCenter
  const maximumShift = Math.max(2, ratio * 2)
  const minimum = Math.max(-maximumShift, centerDelta - ratio)
  const maximum = Math.min(maximumShift, centerDelta + ratio)
  const step = 0.125
  let bestShift = Math.max(minimum, Math.min(maximum, centerDelta))
  let bestScore = Number.POSITIVE_INFINITY
  for (let shift = minimum; shift <= maximum + step / 2; shift += step) {
    let score = 0
    for (let row = 0; row < native.length; row += 1) {
      const difference = native[row] - sampleProjection(sdf, row - shift)
      score += difference * difference
    }
    // Row profiles can contain nearly symmetric plateaus. Prefer the shift
    // whose centroid also converges when two candidates are visually equal.
    score += Math.abs(sdfCenter + shift - nativeCenter) * 1e-7
    if (
      score < bestScore - 1e-12 ||
      (Math.abs(score - bestScore) <= 1e-12 &&
        Math.abs(shift - centerDelta) < Math.abs(bestShift - centerDelta))
    ) {
      bestScore = score
      bestShift = shift
    }
  }
  return bestShift / ratio
}

// The native text must come from the document's own font rasterizer. Everything
// after that uses pixels and plain data, on either side of the worker boundary.
export function calibrate(
  { native, side, ratio, matchesAdvance, color, glyphs }: RasterRequest,
  create: (width: number, height: number) => HTMLCanvasElement | OffscreenCanvas,
): RasterResult {
  const { width: pixelWidth, height: pixelHeight } = native
  const sdfContext = create(pixelWidth, pixelHeight).getContext('2d', { willReadFrequently: true })
  if (!sdfContext) throw new Error('Missing 2D raster context')
  sdfContext.setTransform(ratio, 0, 0, ratio, 0, 0)
  const glyphCanvases = new Map<string, HTMLCanvasElement | OffscreenCanvas>()
  const glyphMasks = new Map<CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, ImageData>()
  const drawRun = (offset: number) => {
    sdfContext.clearRect(0, 0, pixelWidth / ratio, pixelHeight / ratio)
    for (const { glyphKey, compiled, left, top, width, height } of glyphs) {
      let glyphCanvas = glyphCanvases.get(glyphKey)
      if (!glyphCanvas) {
        const alpha = renderFontMorphSdfAlphaFrame(compiled, side === 'source' ? 0 : 1, undefined, {
          coverageRamp: fontMorphSdfCoverageRamp(
            compiled,
            width, height,
            ratio,
          ),
        })
        glyphCanvas = create(compiled.size, compiled.size)
        const glyphContext = glyphCanvas.getContext('2d')
        if (!glyphContext) continue
        const image = glyphContext.createImageData(compiled.size, compiled.size)
        for (let pixel = 0; pixel < alpha.length; pixel += 1) {
          image.data[pixel * 4 + 3] = alpha[pixel]
        }
        glyphContext.putImageData(image, 0, 0)
        glyphMasks.set(glyphContext, image)
        glyphCanvases.set(glyphKey, glyphCanvas)
      }
      sdfContext.drawImage(glyphCanvas, left, top + offset, width, height)
    }
  }
  drawRun(0)
  let generated = sdfContext.getImageData(0, 0, pixelWidth, pixelHeight)
  const nativeRows = alphaRowProjection(native)
  const generatedRows = alphaRowProjection(generated)
  const verticalOffset = matchedVerticalRasterOffset(nativeRows, generatedRows, ratio)
  if (!matchesAdvance || !nativeRows.some(Boolean) || !generatedRows.some(Boolean)) {
    return { verticalOffset, gain: 0 }
  }
  const gain = edgeGain(native.data, generated.data)
  // Measure residuals at the same weight and placement as the visible run.
  if (gain !== 0 || verticalOffset !== 0) {
    const corrected = new Uint8ClampedArray(256)
    for (let i = 0; i < corrected.length; i++) corrected[i] = adjustedAlpha(i, gain)
    for (const [context, image] of glyphMasks) {
      const pixels = image.data
      for (let i = 3; i < pixels.length; i += 4) pixels[i] = corrected[pixels[i]]
      context.putImageData(image, 0, 0)
    }
    drawRun(verticalOffset)
    generated = sdfContext.getImageData(0, 0, pixelWidth, pixelHeight)
  }
  coverageMasks(native.data, generated.data, color)
  return { verticalOffset, gain, masks: { add: native, remove: generated } }
}
