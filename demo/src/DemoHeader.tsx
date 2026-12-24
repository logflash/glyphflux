import { Link } from '@tanstack/react-router'
import { persistProgress, resetEvent } from './progress'
import { useThemeToggle } from './theme'
import { useTripleTap } from './useTripleTap'
import { languages } from './catalog'
import glyphfluxLogoUrl from '../../assets/glyphflux-logo.svg?url'

const repository = 'https://github.com/logflash/glyphflux'

interface DemoHeaderProps {
  locale: string
  mode: 'controlled' | 'view'
  progress?: number
  onLocaleChange: (locale: string) => void
}

export function Copyright() {
  const shortcut = useTripleTap(repository)
  return (
    <footer>
      <small {...shortcut}>© 2026 Ian Henriques</small>
    </footer>
  )
}

export function ProjectInfo() {
  const toggleTheme = useThemeToggle()
  const shortcut = useTripleTap(glyphfluxLogoUrl)
  return (
    <aside className="project">
      <div className="identity">
        <img {...shortcut} draggable={false} src={glyphfluxLogoUrl} alt="" width="76" height="76" />
        <Link
          state={true}
          className="identity-link"
          to="/$language"
          params={{ language: 'en' }}
          onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
            persistProgress(0.5)
            window.dispatchEvent(new Event(resetEvent))
          }}
        >
          <span className="eyebrow">Glyphflux</span>
          <p>@logflash</p>
        </Link>
      </div>
      <nav aria-label="Project links">
        <a href={repository}>GitHub</a>
        <a href="https://www.npmjs.com/package/glyphflux">npm</a>
      </nav>
      <div className="side-footer">
        <Copyright />
        <button
          type="button"
          className="theme-toggle"
          aria-label="Toggle theme"
          title="Toggle theme"
          onClick={toggleTheme}
        >
          <span aria-hidden="true" className="sun">☀</span>
          <span aria-hidden="true" className="moon">☾</span>
        </button>
      </div>
    </aside>
  )
}

export function DemoHeader({ locale, mode, progress = 0, onLocaleChange }: DemoHeaderProps) {
  const controlled = mode === 'controlled'
  const selectId = controlled ? 'locale' : 'view-locale'
  return (
    <header className="demo-header">
      <nav className="modes" aria-label="Demo mode">
        {controlled ? (
          <h1 aria-current="page">Controlled transition</h1>
        ) : (
          <Link
            state={true}
            className="demo-switch-link"
            to="/$language"
            params={{ language: locale }}
            aria-label="See the controlled transition demo"
          >
            Controlled transition
          </Link>
        )}
        {controlled ? (
          <Link
            state={true}
            className="demo-switch-link"
            to="/$language/view/$style"
            params={{ language: locale, style: progress > 0.5 ? 'serif' : 'sans' }}
            aria-label="See the view transition demo"
          >
            View transition
          </Link>
        ) : (
          <h1 aria-current="page">View transition</h1>
        )}
      </nav>
      <label className="locale-control" htmlFor={selectId}>
        <span>Language</span>
        <select
          aria-label="Language"
          id={selectId}
          value={locale}
          onChange={(event) => onLocaleChange(event.target.value)}
        >
          {languages.map((language) => (
            <option key={language.code} value={language.code}>
              {language.label}
            </option>
          ))}
        </select>
      </label>
    </header>
  )
}
