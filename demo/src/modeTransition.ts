import { DEFAULT_FONT_MORPH_DURATION_MS, interruptFontMorph, type FontMorphProgressController } from '../../src'
import { easedOutlineProgress, spring } from '../../src/timing'
import { measureLine } from './useInkCentering'

export type Box = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>
type Heading = {
  box: Box
  copy: HTMLElement
  raster: Box
  rasterBaseline: number
  stack?: HTMLElement
  progress: number
  baseline: number
}
type Frame = { box: Box; progress: number; phase: number; heading?: Heading; phaseVelocity?: number }
type Controlled = {
  controller: FontMorphProgressController
  source: Box
  target: Box
  baselines: [number, number]
  progress: number
  endpoint?: Heading
}

type Slider = Pick<Controlled, 'controller' | 'progress'> & { source: HTMLElement; target: HTMLElement }

function captureSlider({ controller, source, target, progress }: Slider, mounted: boolean): Controlled {
  const endpoint = progress === 0 ? source : progress === 1 ? target : null
  return {
    controller, progress,
    source: source.getBoundingClientRect(),
    target: target.getBoundingClientRect(),
    baselines: [Number(source.dataset.demoBaseline), Number(target.dataset.demoBaseline)],
    endpoint: endpoint ? {
      ...captureHeading(endpoint, progress),
      stack: mounted ? endpoint.parentElement ?? undefined : undefined,
    } : undefined,
  }
}

export function interpolatedBox(a: Box, b: Box, t: number): Box {
  const mix = (x: number, y: number) => x + (y - x) * t
  return {
    left: mix(a.left, b.left),
    top: mix(a.top, b.top),
    width: mix(a.width, b.width),
    height: mix(a.height, b.height),
  }
}

// The two routes share a single, short-lived handoff. Keep the last painted
// frame across React's layout cleanup and the incoming route's font load.
let pending: { locale: string; frame: Frame; release: () => void; controlled?: Controlled } | undefined
let active: { frame: Frame; stop: () => void } | undefined
let timeout: number

export function finishModeTransition() {
  clearTimeout(timeout)
  pending?.release()
  pending = undefined
  active?.stop()
  active = undefined
  delete document.documentElement.dataset.modeTransition
}

function hold(next: NonNullable<typeof pending>) {
  finishModeTransition()
  pending = next
  document.documentElement.dataset.modeTransition = 'waiting'
  timeout = window.setTimeout(finishModeTransition, 2000)
}

function motionAllowed() {
  return !matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function leaveControlled(locale: string, slider: Slider) {
  const { controller, progress } = slider
  if (!motionAllowed() || !location.pathname.startsWith('/' + locale + '/view/')) {
    finishModeTransition()
    controller.destroy()
    return
  }
  const controlled = captureSlider(slider, false)
  const { source, target } = controlled
  const frame = active?.frame ?? { phase: 0, progress, box: interpolatedBox(source, target, progress) }
  hold({ locale, frame, controlled, release: () => controller.destroy() })
  paint(controlled, frame)
}

export function movingToView() {
  return Boolean(active && pending?.controlled)
}

export function leaveView(locale: string, heading: HTMLElement, progress: number, key: string) {
  const sameView = location.pathname.startsWith('/' + locale + '/view/')
  if (!sameView) {
    const frozen = interruptFontMorph(key)
    if (frozen && motionAllowed() && location.pathname === '/' + locale) {
      const shape = frozen.sourceRole === 'serif' ? 1 - frozen.progress : frozen.progress
      hold({ locale, frame: { box: frozen.rect, progress: shape, phase: 1 }, release: frozen.release })
      return
    }
    frozen?.release()
  }
  if (!motionAllowed() || (location.pathname !== '/' + locale && !sameView)) {
    finishModeTransition()
    return
  }
  if (active && pending?.controlled) {
    // Reverse before the new slider controller is ready, without revealing
    // the destination heading for a frame.
    pending.frame = active.frame
    active.stop()
    active = undefined
    document.documentElement.dataset.modeTransition = 'waiting'
    timeout = window.setTimeout(finishModeTransition, 2000)
    return
  }
  if (sameView) return
  const native = captureHeading(heading, progress, true)
  document.body.append(native.copy)
  measureRaster(native)
  alignRaster(native, native.box)
  hold({
    locale,
    frame: { box: native.box, progress, phase: 1, heading: native },
    release: () => native.copy.remove(),
  })
}

function captureHeading(heading: HTMLElement, progress: number, view = false): Heading {
  const box = heading.getBoundingClientRect()
  const style = getComputedStyle(heading)
  const copy = document.createElement('span')
  copy.textContent = heading.textContent
  copy.lang = heading.lang
  copy.dir = heading.dir
  copy.setAttribute('aria-hidden', 'true')
  Object.assign(copy.style, {
    position: 'fixed', left: box.left + 'px', top: box.top + 'px',
    color: progress === 0 ? 'var(--link)' : 'var(--ochre)',
    font: style.font, fontFamily: style.fontFamily,
    fontSize: style.fontSize, fontWeight: style.fontWeight,
    lineHeight: String(parseFloat(style.lineHeight) / parseFloat(style.fontSize)),
    fontOpticalSizing: style.fontOpticalSizing, fontVariationSettings: style.fontVariationSettings,
    whiteSpace: 'nowrap', pointerEvents: 'none', transformOrigin: 'top left',
    fontKerning: style.fontKerning, fontVariantLigatures: style.fontVariantLigatures, letterSpacing: style.letterSpacing,
  })
  if (view) copy.className = 'view-handoff'
  const baseline = Number(heading.dataset.demoBaseline)
  return { box, raster: box, rasterBaseline: baseline * box.height, copy, progress, baseline }
}

// Mobile text scaling can differ between an in-flow heading and an overlay.
// Measure the untransformed copy once in each host, before the first paint.
function measureRaster(native: Heading) {
  const { copy, box } = native
  copy.style.transform = 'none'
  const { line, baseline } = measureLine(copy)
  if (!line.width || !box.width) return
  // A user override may change line spacing independently of the font.
  // Use the run's advance for scale and its alphabetic baseline for position.
  const { left, top, width } = line
  native.raster = { left, top, width, height: box.height * width / box.width }
  native.rasterBaseline = baseline - top
}

// Finish the outline first. Only the two rasters of the same finished
// glyphs share coverage during the last stretch of the movement.
const shapeEnd = 0.8
function smoothStep(t: number) {
  const x = Math.max(0, Math.min(1, t))
  return x * x * x * (10 + x * (6 * x - 15))
}

function alignRaster(native: Heading, box: Box) {
  const { copy: layer, raster: exact } = native
  const scaleX = box.width / exact.width
  const scaleY = box.height / exact.height
  const dx = box.left - exact.left
  const dy = box.top - exact.top + native.baseline * box.height - native.rasterBaseline * scaleY
  // Avoid changing the browser's pixel rounding with a near-identity transform.
  const error = Math.max(Math.abs(dx), Math.abs(dy),
    Math.abs(box.width - exact.width), Math.abs(box.height - exact.height))
  if (error < 0.25 / devicePixelRatio) {
    layer.style.transform = 'none'
    return
  }
  layer.style.transform = `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`
}

function paintNative(layer: FontMorphProgressController['element'], native: Heading, box: Box, coverage: number) {
  const { copy } = native
  const stack = native.stack?.isConnected ? native.stack : undefined
  const parent = stack ?? layer.parentElement
  if (copy.parentElement !== parent) {
    // Match the controlled endpoint's additive blend with its dim reference.
    if (stack) copy.style.left = copy.style.top = '0px'
    copy.style.position = 'absolute'
    if (!copy.classList.contains('view-handoff')) copy.style.mixBlendMode = 'plus-lighter'
    parent?.append(copy)
    measureRaster(native)
  }
  copy.style.opacity = String(coverage)
  if (coverage) alignRaster(native, box)
}

function paint({ controller, endpoint, baselines }: Controlled, { box, progress, phase, heading }: Frame) {
  const viewInk = heading ? easedOutlineProgress((phase - shapeEnd) / (1 - shapeEnd)) : 0
  const sliderInk = endpoint && endpoint.progress === progress
    ? easedOutlineProgress(1 - phase / (1 - shapeEnd)) : 0
  const layer = controller.element
  if (heading) paintNative(layer, heading, box, viewInk)
  if (endpoint) paintNative(layer, endpoint, box, sliderInk)
  // View text is painted over a solid background. Keep the canvas underneath
  // at full strength so normal source-over compositing preserves coverage.
  const opacity = 1 - sliderInk
  if (opacity > 0) {
    // Line boxes scale continuously, but native baselines round independently
    // at each font size. Interpolate that difference along with the placement.
    const delta = heading ? heading.baseline - baselines[heading.progress] : 0
    const top = box.top + (Number.isFinite(delta) ? delta * box.height * smoothStep(phase) : 0)
    controller.setProgress(progress, { ...box, top })
  }
  layer.style.visibility = 'visible'
  layer.style.opacity = String(opacity)
  layer.dataset.modeProgress = String(progress)
}

function animate(controlled: Controlled, from: Frame, to: Frame, view: boolean) {
  clearTimeout(timeout)
  const layer = controlled.controller.element
  const heading = to.heading ?? from.heading
  const root = document.documentElement
  root.dataset.modeTransition = view ? 'view' : 'controlled'
  const start = performance.now()
  // Carry the clock velocity only when another mode change interrupts this one.
  const distance = Math.abs(to.phase - from.phase)
  const phaseAt = (elapsed: number) => from.phaseVelocity === undefined
    ? from.phase + (view ? elapsed : -elapsed)
    : spring(from.phase, to.phase, from.phaseVelocity * distance, elapsed / distance, 0, 1)
  const shapeStart = controlled.endpoint && (!view || from.progress === controlled.progress) ? 1 - shapeEnd : 0
  const end = heading ? shapeEnd : 1
  const shapeAt = (t: number) => smoothStep((t - shapeStart) / (end - shapeStart))
  const initial = smoothStep(from.phase)
  const range = to.phase - initial
  const initialShape = shapeAt(from.phase)
  const shapeRange = to.phase - initialShape
  let raf = 0
  const animation = {
    frame: from,
    stop() {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', finishModeTransition)
      window.removeEventListener('scroll', finishModeTransition)
      if (!view) {
        heading?.copy.remove()
        controlled.endpoint?.copy.remove()
        delete layer.dataset.modeProgress
        controlled.controller.setProgress(controlled.progress)
        layer.style.opacity = controlled.progress === 0 || controlled.progress === 1 ? '0' : '1'
      }
    },
  }
  active = animation
  window.addEventListener('resize', finishModeTransition)
  window.addEventListener('scroll', finishModeTransition)
  const tick = (time: number) => {
    const elapsed = Math.max(0, time - start) / DEFAULT_FONT_MORPH_DURATION_MS
    if (elapsed >= distance || !range) return finishModeTransition()
    const phase = phaseAt(elapsed)
    const amount = (smoothStep(phase) - initial) / range
    const shape = shapeRange ? (shapeAt(phase) - initialShape) / shapeRange : 1
    animation.frame = {
      heading,
      phase,
      phaseVelocity: (phaseAt(elapsed + 0.0001) - phase) / 0.0001,
      box: interpolatedBox(from.box, to.box, amount),
      progress: from.progress + (to.progress - from.progress) * shape,
    }
    paint(controlled, animation.frame)
    raf = requestAnimationFrame(tick)
  }
  tick(start)
}

export function enterView(locale: string, heading: HTMLElement, progress: number) {
  if (pending?.locale !== locale || !pending.controlled) return finishModeTransition()
  if (!heading.hasAttribute('data-demo-ink-centered')) {
    const outgoing = pending
    void document.fonts.ready.then(() => {
      if (pending === outgoing && heading.isConnected) {
        if (heading.hasAttribute('data-demo-ink-centered')) enterView(locale, heading, progress)
        else finishModeTransition()
      }
    })
    return
  }
  const native = captureHeading(heading, progress, true)
  // A different View role is a new destination, not a reversal toward
  // the old heading. Start its clock at the visible shape and position.
  if (pending.frame.heading?.progress !== progress) {
    pending.frame.phase = 0
    pending.frame.phaseVelocity = undefined
  }
  pending.frame.heading?.copy.remove()
  animate(pending.controlled, pending.frame, {
    box: native.box, progress, phase: 1, heading: native,
  }, true)
}

export function enterControlled(locale: string, slider: Slider) {
  if (!pending) return
  if (pending.locale !== locale) return finishModeTransition()
  const controlled = captureSlider(slider, true)
  const { frame } = pending
  finishModeTransition()
  const { source, target, progress } = controlled
  animate(controlled, frame, { box: interpolatedBox(source, target, progress), progress, phase: 0 }, false)
}
