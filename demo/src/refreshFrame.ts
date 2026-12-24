import { progressStorageKey } from './progress'
import type { FontMorphProgressController } from '../../src'

const viewMetricsKey = 'glyphflux:view-metrics'
const metricsKey = 'glyphflux:endpoint-metrics'

// Both endpoints share the same geometry at every slider position.
export function rememberEndpointMetrics(source: HTMLElement, target: HTMLElement) {
  const read = (element: HTMLElement) => [
    parseFloat(element.style.getPropertyValue('--word-width')),
    parseFloat(element.style.getPropertyValue('--demo-ink-offset')),
  ]
  try {
    sessionStorage.setItem(metricsKey, JSON.stringify({
      path: location.pathname,
      width: innerWidth,
      height: innerHeight,
      source: read(source),
      target: read(target),
    }))
  } catch {
    // Measurement still runs normally when storage is unavailable.
  }
}

const refreshFrameStorageKey = 'glyphflux:refresh-frame'

interface RefreshFrame {
  path: string
  theme?: string
  viewportWidth: number
  pixelRatio: number
  image: string
  version: 4
  kind: 'controlled'
  locale: string
  progress: number
}

function writeRefreshFrame(frame: RefreshFrame) {
  try {
    window.localStorage.setItem(refreshFrameStorageKey, JSON.stringify(frame))
  } catch {
    // A refresh falls back to the font-ready first-paint gate when storage is unavailable.
  }
}

function frameIdentity() {
  return {
    theme: document.documentElement.dataset.theme,
    viewportWidth: window.innerWidth,
    pixelRatio: window.devicePixelRatio,
  }
}

function snapshotCanvas(bounds: DOMRect, density: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bounds.width * density))
  canvas.height = Math.max(1, Math.round(bounds.height * density))
  const context = canvas.getContext('2d')
  if (!context) return null
  return { canvas, context }
}

function drawRenderer(
  context: CanvasRenderingContext2D,
  snapshot: HTMLCanvasElement,
  renderer: HTMLCanvasElement,
  stageBounds: DOMRect,
  opacity: number,
) {
  const rendererBounds = renderer.getBoundingClientRect()
  if (rendererBounds.width <= 0 || rendererBounds.height <= 0 || opacity <= 0) return

  context.save()
  context.resetTransform()
  context.globalAlpha = opacity
  const sourceScaleX = renderer.width / rendererBounds.width
  const sourceScaleY = renderer.height / rendererBounds.height
  context.drawImage(
    renderer,
    (stageBounds.left - rendererBounds.left) * sourceScaleX,
    (stageBounds.top - rendererBounds.top) * sourceScaleY,
    stageBounds.width * sourceScaleX,
    stageBounds.height * sourceScaleY,
    0,
    0,
    snapshot.width,
    snapshot.height,
  )
  context.restore()
}

export function persistControlledRefreshFrame(
  locale: string,
  progress: number,
  controller: FontMorphProgressController | null,
) {
  if (progress === 0 || progress === 1) return
  const renderer = controller?.element
  const stage = document.querySelector<HTMLElement>('.stage')
  if (!(renderer instanceof HTMLCanvasElement) || !stage) return
  if (getComputedStyle(renderer).visibility !== 'visible') return

  const stageBounds = stage.getBoundingClientRect()
  const snapshot = snapshotCanvas(stageBounds, window.devicePixelRatio)
  if (!snapshot) return
  const { canvas, context } = snapshot

  // Store only the intermediate specimen. Keep both references native and
  // never seek the live controller to build a refresh image.
  drawRenderer(context, canvas, renderer, stageBounds, Number(getComputedStyle(renderer).opacity))

  writeRefreshFrame({
    version: 4,
    kind: 'controlled',
    path: window.location.pathname,
    locale,
    progress,
    ...frameIdentity(),
    image: canvas.toDataURL('image/png'),
  })
}

// Only intermediate slider shapes need a bitmap. A View heading can use
// its native font from the first paint, with no clipping or resampling.
export function rememberViewMetrics(heading: HTMLElement) {
  const root = document.documentElement
  delete root.dataset.demoViewMeasured
  root.style.removeProperty('--view-width')
  root.style.removeProperty('--view-offset')
  try {
    sessionStorage.setItem(viewMetricsKey, JSON.stringify({
      path: location.pathname,
      width: innerWidth,
      height: innerHeight,
      ratio: devicePixelRatio,
      word: parseFloat(heading.style.getPropertyValue('--word-width')),
      offset: parseFloat(heading.style.getPropertyValue('--demo-ink-offset')),
    }))
  } catch {
    // The font-ready layout measurement also works without storage.
  }
}

const restoredProperties = [
  '--demo-refresh-image',
  '--demo-refresh-left',
  '--demo-refresh-top',
  '--demo-refresh-width',
  '--demo-refresh-height',
  '--demo-refresh-progress-label',
  '--demo-refresh-color',
  '--demo-reference-opacity',
  '--source-width',
  '--source-offset',
  '--target-width',
  '--target-offset',
]

export function clearRestoredRefreshFrame() {
  const root = document.documentElement
  delete root.dataset.demoRestoringProgress
  delete root.dataset.demoNativeEndpoint
  delete root.dataset.demoMeasured
  delete root.dataset.demoRefreshFrame
  for (const property of restoredProperties) root.style.removeProperty(property)
}

// Restore the controls independently of the optional raster snapshot. Its
// viewport or theme can be stale even though the saved progress is current.
export const refreshFrameBootstrap = `(() => {
  try {
    const root = document.documentElement
    const set = (name, value) => root.style.setProperty(name, value)
    const input = document.querySelector('#progress')
    if (!input) {
      const metrics = JSON.parse(sessionStorage.getItem('${viewMetricsKey}') || 'null')
      if (metrics?.path === location.pathname && metrics.width === innerWidth &&
          metrics.height === innerHeight && metrics.ratio === devicePixelRatio &&
          metrics.word > 0 && Number.isFinite(metrics.offset)) {
        set('--view-width', metrics.word)
        set('--view-offset', metrics.offset + 'px')
        root.dataset.demoViewMeasured = ''
      }
      return
    }
    const progress = parseFloat(localStorage.getItem('${progressStorageKey}'))
    if (progress >= 0 && progress <= 1) {
      input.value = Math.round(progress * 1000)
      root.dataset.demoRestoringProgress = ''
      set('--demo-refresh-progress-label', '"' + Math.round(progress * 100) + '%"')
      const mix = progress ** 3 * (progress * (progress * 6 - 15) + 10)
      set('--demo-refresh-color', 'color-mix(in srgb, var(--link), var(--ochre) ' + mix * 100 + '%)')
      if (progress === 0 || progress === 1) {
        root.dataset.demoNativeEndpoint = progress === 0 ? 'source' : 'target'
      }
      set('--demo-reference-opacity', Math.abs(progress - 0.5) - 0.3)
    }
    const metrics = JSON.parse(sessionStorage.getItem('${metricsKey}') || 'null')
    if (metrics && metrics.path === location.pathname && metrics.width === innerWidth &&
        metrics.height === innerHeight) {
      for (const role of ['source', 'target']) {
        const [width, offset] = metrics[role]
        if (!(width > 0) || !Number.isFinite(offset)) return
        set('--' + role + '-width', width)
        set('--' + role + '-offset', offset + 'px')
      }
      root.dataset.demoMeasured = ''
    }
    if (root.dataset.demoNativeEndpoint) return
    const frame = JSON.parse(localStorage.getItem('${refreshFrameStorageKey}') || 'null')
    if (!frame || frame.path !== location.pathname || frame.theme !== root.dataset.theme ||
        Math.abs(frame.viewportWidth - innerWidth) > 1 || frame.pixelRatio !== devicePixelRatio) return
    if (frame.kind !== 'controlled' || frame.version !== 4 ||
        frame.locale !== document.querySelector('main.demo')?.dataset.locale ||
        frame.progress !== (Number.isFinite(progress) ? progress : 0.5)) return
    const anchor = document.querySelector('.stage')
    if (!anchor) return
    const { left, top, width, height } = anchor.getBoundingClientRect()
    root.dataset.demoRefreshFrame = frame.kind
    set('--demo-refresh-image', 'url("' + frame.image + '")')
    set('--demo-refresh-left', (left + scrollX) + 'px')
    set('--demo-refresh-top', (top + scrollY) + 'px')
    set('--demo-refresh-width', width + 'px')
    set('--demo-refresh-height', height + 'px')
  } catch {}
})()`
