import type { RefObject } from 'react'
import { useLayoutEffect } from 'react'
import { applyComputedCanvasTextStyle } from './canvasText'
import { rememberViewMetrics } from './refreshFrame'

export function measureLine(text: HTMLElement) {
  const marker = text.ownerDocument.createElement('i')
  marker.setAttribute('aria-hidden', 'true')
  marker.style.cssText =
    'display:inline-block;width:0;height:0;margin:0;padding:0;border:0;vertical-align:baseline;'
  text.append(marker)
  const baseline = marker.getBoundingClientRect().top
  const line = text.getBoundingClientRect()
  marker.remove()
  return { baseline, line }
}

function centerVisibleInk(
  text: HTMLElement,
  container: HTMLElement,
  shifted: HTMLElement,
) {
  const style = getComputedStyle(text)
  const context = text.ownerDocument.createElement('canvas').getContext('2d')
  if (!context) return
  // Measure at a fixed em size. Measuring at the fitted size feeds font
  // rounding back into the next ResizeObserver pass, moving the destination
  // after the animation has already captured it.
  const content = text.textContent ?? ''
  const em = 100
  applyComputedCanvasTextStyle(context, style, em + 'px')
  const widthInEm = context.measureText(content).width / em
  if (widthInEm > 0) {
    shifted.style.setProperty('--word-width', String(widthInEm))
  }
  applyComputedCanvasTextStyle(context, style)
  const metrics = context.measureText(content)

  const { baseline, line } = measureLine(text)
  if (line.height > 0) text.dataset.demoBaseline = String((baseline - line.top) / line.height)

  const inkOffset = (metrics.actualBoundingBoxDescent - metrics.actualBoundingBoxAscent) / 2
  const bounds = container.getBoundingClientRect()
  const desiredCenter = bounds.top + bounds.height / 2
  const currentOffset =
    Number.parseFloat(getComputedStyle(shifted).getPropertyValue('--demo-ink-offset')) || 0
  // Align the DOM baseline to a CSS pixel so native text and the canvas
  // do not round a fractional baseline in opposite directions at handoff.
  const nextOffset = currentOffset + Math.round(desiredCenter - inkOffset) - baseline
  if (!Number.isFinite(nextOffset)) return
  shifted.dataset.demoInkOffset = String(nextOffset)
  shifted.style.setProperty('--demo-ink-offset', `${nextOffset}px`)
}

function canvasFont(text: HTMLElement) {
  const context = text.ownerDocument.createElement('canvas').getContext('2d')
  if (!context) return null
  applyComputedCanvasTextStyle(context, getComputedStyle(text))
  return context.font
}

export function useInkCentering(
  textRef: RefObject<HTMLElement | null>,
  containerRef: RefObject<HTMLElement | null>,
  shiftedRef: RefObject<HTMLElement | null>,
  identity: string,
) {
  useLayoutEffect(() => {
    const text = textRef.current
    const container = containerRef.current
    const shifted = shiftedRef.current
    if (!text || !container || !shifted) return
    let current = true
    shifted.removeAttribute('data-demo-ink-centered')

    const update = (reveal = false) => {
      if (!current) return
      centerVisibleInk(text, container, shifted)
      if (reveal) {
        shifted.dataset.demoInkCentered = ''
      }
      if (text === shifted && shifted.hasAttribute('data-demo-ink-centered')) rememberViewMetrics(text)
    }
    const refresh = () => update()
    const fonts = text.ownerDocument.fonts
    const font = canvasFont(text)
    const content = text.textContent ?? ''
    if (!font || (fonts.status === 'loaded' && fonts.check(font, content))) {
      update(true)
    } else {
      void fonts.load(font, content).catch(() => undefined)
      void fonts.ready.then(() => update(true))
    }

    const observer = new ResizeObserver(refresh)
    observer.observe(container)
    text.ownerDocument.defaultView?.addEventListener('resize', refresh)
    return () => {
      current = false
      observer.disconnect()
      text.ownerDocument.defaultView?.removeEventListener('resize', refresh)
      shifted.removeAttribute('data-demo-ink-centered')
    }
  }, [containerRef, identity, shiftedRef, textRef])
}
