import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { beginFontMorph, prepareFontMorph } from '../../src'
import { configureDemoGlyphflux } from './configureGlyphflux'
import { languageFor, profileFor, profileStyle } from './catalog'
import { DemoHeader } from './DemoHeader'
import { persistViewRefreshFrame } from './refreshFrame'
import { useInkCentering } from './useInkCentering'

const transitionKey = 'glyphflux-route-heading'

interface ViewTransitionDemoProps {
  locale: string
  fontRole: 'sans' | 'serif'
  onNavigate: (fontRole: 'sans' | 'serif') => void
  onLocaleChange: (locale: string) => void
}

export function ViewTransitionDemo({
  locale,
  fontRole,
  onNavigate,
  onLocaleChange,
}: ViewTransitionDemoProps) {
  const language = languageFor(locale)
  const profile = profileFor(language)
  const [moving, setMoving] = useState(false)
  const headingPositionRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const nextRole = fontRole === 'sans' ? 'serif' : 'sans'
  const router = useRouter()

  useInkCentering(
    headingRef,
    headingPositionRef,
    headingRef,
    `${language.code}:${fontRole}`,
  )

  useLayoutEffect(() => {
    configureDemoGlyphflux()
  }, [])

  // Capture the outgoing heading before React replaces it on browser traversal.
  // A second traversal during playback reverses the same Glyphflux animation.
  useLayoutEffect(() => {
    return router.history.subscribe(({ location, action }) => {
      if (action.type === 'PUSH' || action.type === 'REPLACE') return
      if (location.pathname === `/${locale}/view/${nextRole}`) beginFontMorph(transitionKey)
    })
  }, [router, locale, nextRole])

  useEffect(() => {
    setMoving(false)
    void prepareFontMorph(transitionKey)
  }, [fontRole, locale])

  useEffect(() => {
    const persist = () => persistViewRefreshFrame(headingRef.current)
    const timeout = window.setTimeout(persist, 150)
    window.addEventListener('beforeunload', persist)
    window.addEventListener('pagehide', persist)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('beforeunload', persist)
      window.removeEventListener('pagehide', persist)
    }
  }, [fontRole, locale])

  const navigate = async () => {
    if (moving) return
    setMoving(true)
    const heading = headingRef.current
    await prepareFontMorph(transitionKey)
    if (!heading || headingRef.current !== heading) return
    beginFontMorph(transitionKey)
    onNavigate(nextRole)
  }

  return (
    <main
      className={`view-demo ${fontRole}`}
      data-view-demo={fontRole}
      data-font-profile={language.profile}
      style={profileStyle(language)}
    >
      <DemoHeader
        locale={language.code}
        mode="view"
        onLocaleChange={onLocaleChange}
      />
      <section className="view-demo-scene">
        <div ref={headingPositionRef} className={`view-heading-position ${fontRole}`}>
          <h1
            key={fontRole}
            ref={headingRef}
            className={`view-heading ${fontRole}`}
            data-font-morph={transitionKey}
            lang={language.language ?? language.code}
            dir={language.direction}
          >
            {language.text}
          </h1>
        </div>
        <div className="view-demo-action">
          <button type="button" disabled={moving} onClick={() => void navigate()}>
            Morph to {nextRole === 'serif' ? profile.targetLabel : profile.sourceLabel}
          </button>
        </div>
      </section>
    </main>
  )
}
