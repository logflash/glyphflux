import { createHash } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib'
import {
  compileFontMorphManifest,
  fontMorphPreparedKey,
  type FontMorphCompileRequest,
  type FontMorphPreparedOutline,
} from '../index'
import { stableStringify } from '../contracts/stableJson'

declare const GLYPHFLUX_OUTLINE_REVISION: string
const revision = typeof GLYPHFLUX_OUTLINE_REVISION === 'string' ? GLYPHFLUX_OUTLINE_REVISION : 'source'
const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
type Entry = { input: string; file: string }
type Index = Record<string, Entry>
type Fonts = Parameters<typeof compileFontMorphManifest>[0]
type Outlines = Record<string, FontMorphPreparedOutline>

// Prepared points already have three decimal places. Second differences
// turn straight lines into runs of zeros and smooth curves into small integers.
function transform(outlines: Outlines, decode: boolean) {
  for (const outline of Object.values(outlines)) {
    for (const contour of outline.contours ?? []) {
      for (const points of [contour.source, contour.target]) {
        for (const axis of [0, 1] as const) {
          let position = 0
          let step = 0
          for (const point of points) {
            if (decode) {
              step += point[axis]
              position += step
              point[axis] = position / 1000
            } else {
              const next = Math.round(point[axis] * 1000)
              if (!Number.isSafeInteger(next) || next / 1000 !== point[axis])
                throw new Error('Unsupported Glyphflux outline precision')
              point[axis] = next - position - step
              step = next - position
              position = next
            }
          }
        }
      }
    }
  }
  return outlines
}

function unpack(bytes: Buffer): Outlines {
  return transform(JSON.parse(brotliDecompressSync(bytes).toString()), true)
}

async function optional(path: string) {
  try {
    return await readFile(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
}

export async function planOutlines(dir: string, fonts: Fonts, requests: FontMorphCompileRequest[]) {
  const path = join(dir, 'index.json')
  let previous: Index = {}
  try {
    const bytes = await optional(path)
    if (bytes) {
      const index = JSON.parse(bytes.toString())
      if (index?.checksum === hash(stableStringify(index?.entries ?? {})))
        previous = index.entries ?? {}
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
  }
  const fontIds = (['sans', 'serif'] as const).map(role =>
    fonts[role].map(data => hash(new Uint8Array(data))),
  )
  const byText = new Map<string, FontMorphCompileRequest[]>()
  for (const request of requests) {
    const group = byText.get(request.text) ?? []
    group.push(request)
    byText.set(request.text, group)
  }
  const entries: Index = Object.create(null)
  const changes: string[] = []
  const hits = new Map<string, Buffer>()
  const missing: FontMorphCompileRequest[] = []
  for (const [text, group] of byText) {
    const input = hash(stableStringify([revision, fontIds, group]))
    const old = Object.hasOwn(previous, text) ? previous[text] : undefined
    const data = old?.input === input && /^[a-f0-9]{64}$/.test(old.file)
      ? await optional(join(dir, old.file + '.br'))
      : undefined
    if (data && hash(data) === old?.file) {
      entries[text] = old
      hits.set(text, data)
    } else {
      changes.push((old ? 'update ' : 'add ') + JSON.stringify(text))
      entries[text] = { input, file: '' }
      missing.push(...group)
    }
  }
  for (const text of Object.keys(previous)) {
    if (!byText.has(text)) changes.push('remove ' + JSON.stringify(text))
  }

  async function compile(sync: boolean) {
    const fresh = missing.length ? (await compileFontMorphManifest(fonts, missing)).outlines : {}
    const outlines: Outlines = {}
    if (sync) await mkdir(dir, { recursive: true })
    for (const [text, group] of byText) {
      const data = hits.get(text)
      if (data) {
        if (!sync) Object.assign(outlines, unpack(data))
        continue
      }
      const part: Outlines = {}
      for (const {source, target} of group) {
        const key = fontMorphPreparedKey(text, source, target)
        part[key] = fresh[key]
      }
      if (sync) {
        const original = stableStringify(part)
        const packed = brotliCompressSync(JSON.stringify(transform(JSON.parse(original), false)), {
          params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
        })
        if (JSON.stringify(unpack(packed)) !== original)
          throw new Error('Lossless outline verification failed for ' + JSON.stringify(text))
        const file = hash(packed)
        entries[text].file = file
        await writeFile(join(dir, file + '.br'), packed)
      } else Object.assign(outlines, part)
    }
    if (sync && changes.length) {
      const checksum = hash(stableStringify(entries))
      await writeFile(path, stableStringify({checksum, entries}, 2) + '\n')
      const keep = new Set(Object.values(entries).map(entry => entry.file))
      for (const file of new Set(Object.values(previous).map(entry => entry?.file))) {
        if (!/^[a-f0-9]{64}$/.test(file) || keep.has(file)) continue
        const name = join(dir, file + '.br')
        const old = await optional(name)
        if (old && hash(old) === file) await unlink(name)
      }
    }
    return {version: 1 as const, outlines}
  }
  return { changes, compile }
}
