import { availableParallelism } from 'node:os'
import { Worker, parentPort, workerData } from 'node:worker_threads'
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fontMorphPreparedKey } from '../dist/index.mjs'
import {
  createSdfTextMorphCompiler,
  stableStringify,
} from '../dist/compiler/index.mjs'
import { createHarfBuzzRunShaper } from '../dist/build/index.mjs'

const started = performance.now()
const packageRoot = fileURLToPath(new URL('..', import.meta.url))
const outputDirectory = resolve(packageRoot, 'demo/public/generated')
const catalog = JSON.parse(await readFile(resolve(packageRoot, 'demo/catalog.json'), 'utf8'))
const samples = Object.fromEntries(
  catalog.languages.map((language) => {
    const profile = catalog.profiles[language.profile]
    if (!profile) throw new Error(`Unknown profile ${language.profile} for ${language.code}`)
    return [
      language.code,
      {
        label: language.label,
        text: language.text,
        language: language.language ?? language.code,
        sourceLabel: profile.sourceLabel,
        targetLabel: profile.targetLabel,
        direction: language.direction,
        pair: language.profile,
      },
    ]
  }),
)
if (Object.keys(samples).length !== catalog.languages.length) {
  throw new Error('Demo language codes must be unique')
}
const pairFiles = Object.fromEntries(
  Object.entries(catalog.profiles).map(([id, profile]) => [
    id,
    [
      { file: profile.sourceFile, axes: profile.sourceAxes },
      { file: profile.targetFile, axes: profile.targetAxes },
    ],
  ]),
)
const readFont = async ({ file, axes }) => {
  const bytes = await readFile(resolve(packageRoot, 'demo/public/fonts', file))
  return {
    data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    ...(axes ? { axes } : {}),
  }
}
// Only the isolated verifier opts in. Determinism tests and normal builds
// still compile from scratch. Keep one validated result per font profile.
const cache = process.env.PUBLISH_BUILD_CACHE
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
async function compile(selected) {
  const shaper = createHarfBuzzRunShaper()
  const inputs = [process.versions, process.platform, process.arch]
  if (cache) {
    const dist = await readdir(resolve(packageRoot, 'dist'), { recursive: true })
    for (const file of [
      'scripts/build-sdf-demo.mjs', 'package.json', 'pnpm-lock.yaml',
      ...dist.filter(file => /\.[cm]?js$/.test(file)).sort().map(file => 'dist/' + file),
    ]) {
      inputs.push([file, digest(await readFile(resolve(packageRoot, file)))])
    }
    await mkdir(cache, { recursive: true })
  }
  const pairs = {}
  let reused = 0
  for (const [profileIndex, [id, [sourceSpec, targetSpec]]] of Object.entries(pairFiles).entries()) {
    if (!selected.includes(profileIndex)) continue
    const source = await readFont(sourceSpec)
    const target = await readFont(targetSpec)
    const matchingSamples = Object.values(samples).filter((candidate) => candidate.pair === id)
    if (!matchingSamples.length) throw new Error(`Missing sample for ${id}`)
    const path = cache && resolve(cache, digest(id) + '.json')
    const key = cache && digest(JSON.stringify([
      inputs, profileIndex, id, sourceSpec, targetSpec, matchingSamples,
      digest(Buffer.from(source.data)), digest(Buffer.from(target.data)),
    ]))
    if (path) {
      try {
        const entry = JSON.parse(await readFile(path, 'utf8'))
        if (typeof entry?.payload === 'string' && digest(key + entry.payload) === entry.hash) {
          const { pair, runs } = JSON.parse(entry.payload)
          pairs[id] = pair
          matchingSamples.forEach((sample, i) => Object.assign(sample, runs[i]))
          reused++
          continue
        }
      } catch (error) {
        if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error
      }
    }
    let compiler
    try {
      compiler = createSdfTextMorphCompiler(source, target, {
        size: 256,
        pixelsPerEm: 1024,
        maximumDistance: 64,
        supersampling: 4,
        shaper,
      })
    } catch (error) {
      throw new Error(`Unable to initialize Glyphflux demo profile ${id}`, { cause: error })
    }
    const glyphs = {}
    for (const sample of matchingSamples) {
      let morph
      try {
        morph = compiler.compile({
          text: sample.text,
          language: sample.language,
          direction: sample.direction,
        })
      } catch (error) {
        throw new Error(
          `Unable to compile Glyphflux demo sample ${sample.label} (${sample.language}) with profile ${id}`,
          { cause: error },
        )
      }
      Object.assign(glyphs, morph.glyphs)
      sample.sourceRun = morph.sourceRun
      sample.targetRun = morph.targetRun
      sample.preparedKey = fontMorphPreparedKey(
        sample.text,
        {
          role: 'sans',
          weight: sourceSpec.axes?.wght ?? 400,
          opticalSize: 0,
          fontFileIndex: profileIndex,
        },
        {
          role: 'serif',
          weight: targetSpec.axes?.wght ?? 600,
          opticalSize: targetSpec.axes?.opsz ?? 0,
          fontFileIndex: profileIndex,
        },
      )
    }
    pairs[id] = {
      sourceFontInstanceId: compiler.sourceFontInstanceId,
      targetFontInstanceId: compiler.targetFontInstanceId,
      glyphs: Object.fromEntries(
        Object.entries(glyphs).map(([key, glyph]) => [
          key,
          {
            ...glyph,
            source: {
              ...glyph.source,
              distanceBase64: Buffer.from(glyph.source.distance).toString('base64'),
              distance: undefined,
            },
            target: {
              ...glyph.target,
              distanceBase64: Buffer.from(glyph.target.distance).toString('base64'),
              distance: undefined,
            },
          },
        ]),
      ),
    }
    if (path) {
      const payload = JSON.stringify({ pair: pairs[id], runs: matchingSamples })
      await writeFile(path, JSON.stringify({ payload, hash: digest(key + payload) }))
    }
  }
  const runs = Object.fromEntries(Object.entries(samples).filter(([, sample]) => Object.hasOwn(pairs, sample.pair)))
  return { pairs, runs, reused }
}

function shard(indices) {
  return new Promise((accept, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: indices })
    let result
    worker.once('message', value => { result = value })
    worker.once('error', reject)
    worker.once('exit', code => {
      if (code || !result) reject(new Error(`Font worker failed (${code})`))
      else accept(result)
    })
  })
}

if (parentPort) {
  parentPort.postMessage(await compile(workerData))
} else {
  const profiles = Object.keys(pairFiles)
  const parallelism = cache ? Math.min(6, profiles.length, Math.ceil(availableParallelism() / 2)) : 1
  const groups = Array.from({ length: parallelism }, () => [])
  // Preserve catalog indices even when independent profiles compile out of order.
  profiles.forEach((_, i) => groups[i % parallelism].push(i))
  const results = parallelism === 1 ? [await compile(groups[0])] : await Promise.all(groups.map(shard))
  const pairs = {}
  let reused = 0
  for (const result of results) {
    Object.assign(samples, result.runs)
    Object.assign(pairs, result.pairs)
    reused += result.reused
  }
  if (cache) console.log(`Reused ${reused}/${Object.keys(pairs).length} font profiles`)

  await rm(resolve(outputDirectory, 'sdf.json'), { force: true })
  await mkdir(resolve(outputDirectory, 'pairs'), { recursive: true })
  const manifest = `${stableStringify(
    {
      version: 2,
      languageOrder: catalog.languages.map(({ code }) => code),
      samples,
      pairIds: Object.keys(pairs).sort(),
    },
    2,
  )}\n`
  await writeFile(resolve(outputDirectory, 'manifest.json'), manifest)
  let byteLength = Buffer.byteLength(manifest)
  for (const [id, pair] of Object.entries(pairs)) {
    const serialized = `${stableStringify({ version: 1, ...pair }, 2)}\n`
    await writeFile(resolve(outputDirectory, 'pairs', `${id}.json`), serialized)
    byteLength += Buffer.byteLength(serialized)
  }
  console.log(
    `wrote ${(byteLength / 1_000_000).toFixed(2)} MB of distance-field demo data to ${outputDirectory} in ${(performance.now() - started).toFixed(1)}ms`,
  )
}
