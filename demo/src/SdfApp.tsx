import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  createFontMorphProgressController,
  DEFAULT_FONT_MORPH_DURATION_MS,
  endpointHandoffOpacities,
  type FontMorphProgressController,
} from '../../src'
import { languageFor, profileFor, profileStyle } from './catalog'
import { configureDemoGlyphflux } from './configureGlyphflux'
import { DemoHeader } from './DemoHeader'
import { loadManifest, type DemoManifest } from './demoData'
import { clearRestoredRefreshFrame, persistControlledRefreshFrame, rememberEndpointMetrics } from './refreshFrame'
import { type Box, enterControlled, finishModeTransition, interpolatedBox, leaveControlled } from './modeTransition'
import { useInkCentering } from './useInkCentering'
import { persistProgress, resetEvent, sliderColor, storedProgress } from './progress'

const stops = Array.from({ length: 33 }, (_, index) => sliderColor(index / 32))
const track = `linear-gradient(to right in srgb, ${stops.join(', ')})`

function positionExactEndpoint(element: HTMLElement | null, endpoint: Box, current: Box) {
  if (!element) return
  const scaleX = current.width / Math.max(Number.EPSILON, endpoint.width)
  const scaleY = current.height / Math.max(Number.EPSILON, endpoint.height)
  if (
    Math.abs(current.left - endpoint.left) < 0.001 &&
    Math.abs(current.top - endpoint.top) < 0.001 &&
    Math.abs(scaleX - 1) < 0.000_001 &&
    Math.abs(scaleY - 1) < 0.000_001
  ) {
    element.style.transform = 'none'
    return
  }
  element.style.transform = `translate3d(${current.left - endpoint.left}px, ${current.top - endpoint.top}px, 0) scale(${scaleX}, ${scaleY})`
}

interface SdfAppProps {
  initialLocale?: string
  onLocaleChange?: (locale: string) => void
}

export function SdfApp({ initialLocale = 'en', onLocaleChange }: SdfAppProps) {
  const [data, setData] = useState<DemoManifest | null>(null)
  const [locale, setLocale] = useState(() => languageFor(initialLocale).code)
  const [progress, setProgress] = useState(0.5)
  const [layoutVersion, setLayoutVersion] = useState(0)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const stageRef = useRef<HTMLElement>(null)
  const sourceRef = useRef<HTMLSpanElement>(null)
  const targetRef = useRef<HTMLSpanElement>(null)
  const exactSourceRef = useRef<HTMLSpanElement>(null)
  const exactTargetRef = useRef<HTMLSpanElement>(null)
  const selectableRef = useRef<HTMLSpanElement>(null)
  const sourceStackRef = useRef<HTMLSpanElement>(null)
  const targetStackRef = useRef<HTMLSpanElement>(null)
  const controllerRef = useRef<FontMorphProgressController | null>(null)
  const frameVersionRef = useRef(0)
  const progressRef = useRef(progress)
  const language = languageFor(locale)
  const profile = profileFor(language)
  const sample = data?.samples[language.code]
  const handoff = endpointHandoffOpacities(progress, DEFAULT_FONT_MORPH_DURATION_MS)

  progressRef.current = progress
  useInkCentering(sourceRef, stageRef, sourceStackRef, `${locale}:source`)
  useInkCentering(targetRef, stageRef, targetStackRef, `${locale}:target`)

  useLayoutEffect(() => {
    const restored = storedProgress()
    progressRef.current = restored
    setProgress(restored)
    const reset = () => {
      finishModeTransition()
      setProgress(0.5)
    }
    window.addEventListener(resetEvent, reset)
    return () => window.removeEventListener(resetEvent, reset)
  }, [])

  useEffect(() => setLocale(languageFor(initialLocale).code), [initialLocale])

  useEffect(() => {
    configureDemoGlyphflux()
    void loadManifest().then(setData, (reason: unknown) =>
      setError(reason instanceof Error ? reason.message : String(reason)),
    )
  }, [])

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const update = () => setLayoutVersion((value) => value + 1)
    void document.fonts.ready.then(update)
    const observer = new ResizeObserver(update)
    observer.observe(stage)
    const theme = new MutationObserver(update)
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    return () => {
      observer.disconnect()
      theme.disconnect()
    }
  }, [sample])

  useLayoutEffect(() => {
    if (ready && sourceStackRef.current && targetStackRef.current) {
      rememberEndpointMetrics(sourceStackRef.current, targetStackRef.current)
    }
  }, [layoutVersion, ready, locale])

  useEffect(() => {
    if (!ready) return
    const persist = () => {
      if (!document.documentElement.dataset.modeTransition)
        persistControlledRefreshFrame(locale, progress, controllerRef.current)
    }
    const saveWhenSettled = () => {
      if (document.documentElement.dataset.modeTransition) {
        timeout = window.setTimeout(saveWhenSettled, 150)
      } else persist()
    }
    let timeout = window.setTimeout(saveWhenSettled, 150)
    window.addEventListener('beforeunload', persist)
    window.addEventListener('pagehide', persist)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('beforeunload', persist)
      window.removeEventListener('pagehide', persist)
    }
  }, [locale, progress, ready])

  useLayoutEffect(() => {
    const source = sourceRef.current
    const target = targetRef.current
    if (!source || !target || !sample) return

    let disposed = false
    setReady(false)
    setError('')
    controllerRef.current?.destroy()
    controllerRef.current = null
    configureDemoGlyphflux()

    void document.fonts.ready
      .then(() =>
        createFontMorphProgressController({
          source,
          target,
          initialProgress: progressRef.current,
        }),
      )
      .then(
        (controller) => {
          if (disposed) {
            controller.destroy()
            return
          }
          controller.element.style.visibility = 'hidden'
          controller.element.dataset.fontMorphSdf = ''
          controllerRef.current = controller
          setReady(true)
          setLayoutVersion((value) => value + 1)
        },
        (reason: unknown) => {
          if (!disposed) setError(reason instanceof Error ? reason.message : String(reason))
        },
      )

    return () => {
      disposed = true
      const controller = controllerRef.current
      if (controller) leaveControlled(locale, {
        controller, source, target,
        progress: progressRef.current,
      })
      controllerRef.current = null
    }
  }, [locale, sample])

  useLayoutEffect(() => {
    const controller = controllerRef.current
    const source = sourceRef.current
    const target = targetRef.current
    if (!controller || !source || !target) return

    controller.refresh()
    // Keep colors and metrics current without replacing an in-flight frame
    // with the slider's eventual position.
    if (document.documentElement.dataset.modeTransition === 'controlled') return
    controller.setProgress(progress)
    controller.element.style.opacity = String(handoff.renderer)
    controller.element.style.visibility = ready ? 'visible' : 'hidden'
    frameVersionRef.current += 1
    controller.element.dataset.fontMorphSdfFrame = `${locale}:${progress}:${frameVersionRef.current}`

    const sourceBox = source.getBoundingClientRect()
    const targetBox = target.getBoundingClientRect()
    const currentBox = interpolatedBox(sourceBox, targetBox, progress)
    positionExactEndpoint(exactSourceRef.current, sourceBox, currentBox)
    positionExactEndpoint(exactTargetRef.current, targetBox, currentBox)
    positionExactEndpoint(selectableRef.current, sourceBox, currentBox)
    if (ready) {
      clearRestoredRefreshFrame()
      enterControlled(locale, { controller, source, target, progress })
    }
  }, [handoff.renderer, layoutVersion, locale, progress, ready])

  return (
    <main
      className="demo"
      data-demo-status={ready ? 'ready' : error ? 'error' : 'loading'}
      data-locale={locale}
      data-font-profile={language.profile}
      style={profileStyle(language)}
    >
      <DemoHeader
        locale={locale}
        mode="controlled"
        progress={progress}
        onLocaleChange={(nextLocale) => {
          persistProgress(0)
          setProgress(0)
          setLocale(nextLocale)
          onLocaleChange?.(nextLocale)
        }}
      />
      <section ref={stageRef} className="stage" aria-label={`${language.label} font morph`}>
        <div
          className="endpoint-row"
          style={language.profile === 'tamil'
            ? { '--reference-opacity': Math.abs(progress - 0.5) - 0.3 } as CSSProperties
            : undefined}
        >
          <span ref={sourceStackRef} className="endpoint-stack source-endpoint">
            <span
              ref={sourceRef}
              className="endpoint"
              data-demo-endpoint="source"
              aria-hidden="true"
              lang={language.language ?? language.code}
              dir={language.direction}
            >
              {language.text}
            </span>
            <span
              ref={exactSourceRef}
              className="exact-endpoint"
              data-demo-exact-endpoint="source"
              lang={language.language ?? language.code}
              dir={language.direction}
              style={{ opacity: handoff.source }}
              aria-hidden="true"
            >
              {language.text}
            </span>
            {/* The canvas has no text selection. Share its interpolated bounds
                with one native text run, including at 0% and 100%. */}
            <span
              ref={selectableRef}
              className="controlled-word"
              lang={language.language ?? language.code}
              dir={language.direction}
            >
              {language.text}
            </span>
          </span>
          <span ref={targetStackRef} className="endpoint-stack target-endpoint">
            <span
              ref={targetRef}
              className="endpoint"
              data-demo-endpoint="target"
              aria-hidden="true"
              lang={language.language ?? language.code}
              dir={language.direction}
            >
              {language.text}
            </span>
            <span
              ref={exactTargetRef}
              className="exact-endpoint"
              data-demo-exact-endpoint="target"
              lang={language.language ?? language.code}
              dir={language.direction}
              style={{ opacity: handoff.destination }}
              aria-hidden="true"
            >
              {language.text}
            </span>
          </span>
        </div>
        <div className="endpoint-caption source-caption">{profile.sourceLabel}</div>
        <div className="endpoint-caption target-caption">{profile.targetLabel}</div>
      </section>
      <div className="progress-control">
        <div className="progress-label">
          <label htmlFor="progress">Progress</label>
          <output htmlFor="progress">
            {Math.round(progress * 100)}%
          </output>
        </div>
        <input
          id="progress"
          style={{ '--track': track, '--thumb': sliderColor(progress) } as CSSProperties}
          type="range"
          min="0"
          max="1000"
          step="1"
          value={Math.round(progress * 1000)}
          aria-disabled={!ready}
          onChange={(event) => {
            const nextProgress = Number(event.target.value) / 1000
            finishModeTransition()
            persistProgress(nextProgress)
            setProgress(nextProgress)
          }}
        />
      </div>
      <p className="status" role="status">
        {error}
      </p>
    </main>
  )
}
