import type { FontMorphSdfGlyphPair } from './contracts/sdf'
import { fontMorphSdfCoverageRamp, renderFontMorphSdfAlphaFrame } from './sdf-runtime'
import { flatInputs, paintFlatGlyph } from './sdf-runtime/flat'

export type Fields = Record<string, FontMorphSdfGlyphPair>

export interface PaintRequest {
  draws: { glyphKey: string; left: number; top: number; width: number; height: number }[]
  width: number
  height: number
  x: number
  y: number
  sx: number
  sy: number
  tx: number
  ty: number
  ratio: number
  outlineProgress: number
  palette: Uint32Array
}

export interface BackgroundPainter {
  paint(request: PaintRequest): Promise<ImageBitmap | undefined>
  dispose(): void
}

export function createPainter(
  fields: Fields,
  create: (size: number) => HTMLCanvasElement | OffscreenCanvas,
) {
  const glyphCanvases = new Map<string, HTMLCanvasElement | OffscreenCanvas>()
  const glyphImages = new Map<string, ImageData>()
  const frames = new Map<string, Uint8ClampedArray<ArrayBufferLike>>()
  for (const pair of Object.values(fields)) {
    if (!pair.warpRegions.length) flatInputs(pair)
  }
  return (context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, request: PaintRequest) => {
    const { ratio, x, y, sx, sy, tx, ty, palette, outlineProgress, draws } = request
    const renderedGlyphs = new Set<string>()
    context.setTransform(ratio, 0, 0, ratio, -x, -y)
    context.transform(sx, 0, 0, sy, tx, ty)
    context.imageSmoothingEnabled = true
    for (const { glyphKey, left, top, width, height } of draws) {
      const compiled = fields[glyphKey]
      let glyphCanvas = glyphCanvases.get(glyphKey)
      if (!glyphCanvas) {
        glyphCanvas = create(compiled.size)
        glyphCanvases.set(glyphKey, glyphCanvas)
      }
      if (!renderedGlyphs.has(glyphKey)) {
        const glyphContext = glyphCanvas.getContext('2d')
        if (!glyphContext) continue
        let image = glyphImages.get(glyphKey)
        if (!image) {
          image = glyphContext.createImageData(compiled.size, compiled.size)
          glyphImages.set(glyphKey, image)
        }
        const pixels = new Uint32Array(image.data.buffer, image.data.byteOffset, compiled.size ** 2)
        const coverageRamp = fontMorphSdfCoverageRamp(compiled, width * sx, height * sy, ratio)
        if (!compiled.warpRegions.length) {
          paintFlatGlyph(compiled, outlineProgress, coverageRamp, palette, pixels)
        } else {
          let sdfFrame = frames.get(glyphKey)
          if (!sdfFrame) {
            sdfFrame = new Uint8ClampedArray(pixels.length)
            frames.set(glyphKey, sdfFrame)
          }
          renderFontMorphSdfAlphaFrame(compiled, outlineProgress, sdfFrame, { coverageRamp })
          for (let pixel = 0; pixel < sdfFrame.length; pixel++) pixels[pixel] = palette[sdfFrame[pixel]]
        }
        glyphContext.putImageData(image, 0, 0)
        renderedGlyphs.add(glyphKey)
      }
      context.drawImage(glyphCanvas, left, top, width, height)
    }
  }
}
