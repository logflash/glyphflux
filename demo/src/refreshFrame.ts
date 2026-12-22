import { progressStorageKey } from './progress'
import { applyComputedCanvasTextStyle } from './canvasText'
import type { FontMorphProgressController } from '../../src'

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

interface RefreshFrameBase {
  path: string
  theme?: string
  viewportWidth: number
  pixelRatio: number
  image: string
  anchorLeft: number
  anchorTop: number
  anchorWidth: number
  anchorHeight: number
}

interface ControlledRefreshFrame extends RefreshFrameBase {
  version: 2
  kind: 'controlled'
  locale: string
  progress: number
}

interface ViewRefreshFrame extends RefreshFrameBase {
  version: 3
  kind: 'view'
}

type RefreshFrame = ControlledRefreshFrame | ViewRefreshFrame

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

function baseline(element: HTMLElement) {
  const marker = element.ownerDocument.createElement('i')
  marker.setAttribute('aria-hidden', 'true')
  marker.style.cssText =
    'display:inline-block;width:0;height:0;margin:0;padding:0;border:0;vertical-align:baseline;'
  element.append(marker)
  const value = marker.getBoundingClientRect().top
  marker.remove()
  return value
}

function drawText(
  context: CanvasRenderingContext2D,
  element: HTMLElement,
  origin: DOMRect,
  geometryElement: HTMLElement = element,
) {
  const text = element.textContent ?? ''
  const sourceBounds = geometryElement.getBoundingClientRect()
  const bounds = element.getBoundingClientRect()
  if (!text || sourceBounds.width <= 0 || sourceBounds.height <= 0 || bounds.width <= 0) return

  const style = getComputedStyle(element)
  const alpha = Number.parseFloat(style.opacity)
  if (alpha <= 0) return

  const scaleY = bounds.height / sourceBounds.height
  const sourceBaseline = baseline(geometryElement) - sourceBounds.top

  context.save()
  context.globalAlpha = Number.isFinite(alpha) ? alpha : 1
  context.fillStyle = style.color
  applyComputedCanvasTextStyle(context, style)
  context.textAlign = style.direction === 'rtl' ? 'right' : 'left'
  const measuredWidth = context.measureText(text).width
  const scaleX = bounds.width / Math.max(Number.EPSILON, measuredWidth)
  context.translate(bounds.left - origin.left, bounds.top - origin.top)
  context.scale(scaleX, scaleY)
  context.fillText(text, style.direction === 'rtl' ? measuredWidth : 0, sourceBaseline)
  context.restore()
}

function snapshotCanvas(bounds: DOMRect, density: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bounds.width * density))
  canvas.height = Math.max(1, Math.round(bounds.height * density))
  const context = canvas.getContext('2d')
  if (!context) return null
  context.scale(canvas.width / bounds.width, canvas.height / bounds.height)
  return { canvas, context }
}

function snapshotAnchor(snapshot: HTMLCanvasElement, anchor: DOMRect) {
  return {
    image: snapshot.toDataURL('image/png'),
    anchorLeft: 0,
    anchorTop: 0,
    anchorWidth: anchor.width,
    anchorHeight: anchor.height,
  }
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
  const renderer = document.querySelector<HTMLCanvasElement>('canvas[data-font-morph-sdf]')
  const stage = document.querySelector<HTMLElement>('.stage')
  const source = document.querySelector<HTMLElement>('.source-endpoint .endpoint')
  const target = document.querySelector<HTMLElement>('.target-endpoint .endpoint')
  const exactSource = document.querySelector<HTMLElement>(
    '.source-endpoint .exact-endpoint',
  )
  const exactTarget = document.querySelector<HTMLElement>(
    '.target-endpoint .exact-endpoint',
  )
  if (!renderer || !stage || !source || !target || !exactSource || !exactTarget) return
  if (getComputedStyle(renderer).visibility !== 'visible') return

  const stageBounds = stage.getBoundingClientRect()
  const snapshot = snapshotCanvas(stageBounds, window.devicePixelRatio)
  if (!snapshot) return
  const { canvas, context } = snapshot

  if (controller?.renderer === 'sdf' && controller.element === renderer) {
    const originalOpacity = renderer.style.opacity
    const rendererOpacity = Number.parseFloat(getComputedStyle(renderer).opacity)
    const endpointOpacity = Number.parseFloat(getComputedStyle(source).opacity)
    const sourceHandoff = Number.parseFloat(getComputedStyle(exactSource).opacity)
    const targetHandoff = Number.parseFloat(getComputedStyle(exactTarget).opacity)
    try {
      controller.setProgress(0)
      drawRenderer(context, canvas, renderer, stageBounds, endpointOpacity)
      controller.setProgress(1)
      drawRenderer(context, canvas, renderer, stageBounds, endpointOpacity)
      controller.setProgress(progress)
      drawRenderer(
        context,
        canvas,
        renderer,
        stageBounds,
        Math.min(
          1,
          rendererOpacity + sourceHandoff + targetHandoff,
        ),
      )
    } finally {
      controller.setProgress(progress)
      renderer.style.opacity = originalOpacity
    }
  } else {
    drawText(context, source, stageBounds)
    drawText(context, target, stageBounds)
    drawText(context, exactSource, stageBounds, source)
    drawText(context, exactTarget, stageBounds, target)
    drawRenderer(
      context,
      canvas,
      renderer,
      stageBounds,
      Number.parseFloat(getComputedStyle(renderer).opacity),
    )
  }

  writeRefreshFrame({
    version: 2,
    kind: 'controlled',
    path: window.location.pathname,
    locale,
    progress,
    ...frameIdentity(),
    ...snapshotAnchor(canvas, stageBounds),
  })
}

export function persistViewRefreshFrame(heading: HTMLElement | null) {
  const position = heading?.closest<HTMLElement>('.view-heading-position')
  if (!heading || !position || !heading.hasAttribute('data-demo-ink-centered')) return

  const positionBounds = position.getBoundingClientRect()
  const headingBounds = heading.getBoundingClientRect()
  const snapshot = snapshotCanvas(headingBounds, window.devicePixelRatio)
  if (!snapshot) return
  drawText(snapshot.context, heading, headingBounds)

  writeRefreshFrame({
    version: 3,
    kind: 'view',
    path: window.location.pathname,
    ...frameIdentity(),
    ...snapshotAnchor(snapshot.canvas, headingBounds),
    anchorLeft: (headingBounds.left - positionBounds.left) / positionBounds.width,
    anchorTop: headingBounds.top - positionBounds.top - positionBounds.height / 2,
    anchorWidth: headingBounds.width / positionBounds.width,
  })
}

const restoredProperties = [
  '--demo-refresh-image',
  '--demo-refresh-left',
  '--demo-refresh-top',
  '--demo-refresh-width',
  '--demo-refresh-height',
  '--demo-refresh-progress-label',
  '--demo-refresh-color',
  '--source-width',
  '--source-offset',
  '--target-width',
  '--target-offset',
]

export function clearRestoredRefreshFrame(kind: RefreshFrame['kind']) {
  const root = document.documentElement
  if (kind === 'controlled') {
    delete root.dataset.demoRestoringProgress
    delete root.dataset.demoNativeEndpoint
    delete root.dataset.demoMeasured
  }
  if (kind === 'view' && root.dataset.demoRefreshFrame !== kind) return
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
    const progress = parseFloat(localStorage.getItem('${progressStorageKey}'))
    if (input && progress >= 0 && progress <= 1) {
      input.value = Math.round(progress * 1000)
      root.dataset.demoRestoringProgress = ''
      set('--demo-refresh-progress-label', '"' + Math.round(progress * 100) + '%"')
      const mix = progress ** 3 * (progress * (progress * 6 - 15) + 10)
      set('--demo-refresh-color', 'color-mix(in srgb, var(--link), var(--ochre) ' + mix * 100 + '%)')
      if (progress === 0 || progress === 1) {
        root.dataset.demoNativeEndpoint = progress === 0 ? 'source' : 'target'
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
        return
      }
    }
    const frame = JSON.parse(localStorage.getItem('${refreshFrameStorageKey}') || 'null')
    if (!frame || frame.path !== location.pathname || frame.theme !== root.dataset.theme ||
        Math.abs(frame.viewportWidth - innerWidth) > 1 || frame.pixelRatio !== devicePixelRatio) return
    const controlled = frame.kind === 'controlled'
    if (controlled) {
      if (frame.version !== 2 || !input || frame.locale !== document.querySelector('main.demo')?.dataset.locale ||
          frame.progress !== (Number.isFinite(progress) ? progress : 0.5)) return
    } else if (frame.kind !== 'view' || frame.version !== 3) return
    const anchor = document.querySelector(controlled ? '.stage' : '.view-heading-position')
    if (!anchor) return
    const bounds = anchor.getBoundingClientRect()
    const left = controlled ? bounds.left : bounds.left + frame.anchorLeft * bounds.width
    const top = controlled ? bounds.top : bounds.top + bounds.height / 2 + frame.anchorTop
    root.dataset.demoRefreshFrame = frame.kind
    set('--demo-refresh-image', 'url("' + frame.image + '")')
    set('--demo-refresh-left', (left + scrollX) + 'px')
    set('--demo-refresh-top', (top + scrollY) + 'px')
    set('--demo-refresh-width', (controlled ? bounds.width : frame.anchorWidth * bounds.width) + 'px')
    set('--demo-refresh-height', (controlled ? bounds.height : frame.anchorHeight) + 'px')
  } catch {}
})()`
