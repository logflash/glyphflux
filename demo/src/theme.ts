import { useLayoutEffect } from 'react'
import { useRouter } from '@tanstack/react-router'

type Theme = 'light' | 'dark'
const storageKey = 'glyphflux:theme'

declare module '@tanstack/react-router' {
  interface HistoryState {
    // Routes before the first toggle inherit the incoming theme. Later
    // routes follow the visitor's current Glyphflux preference.
    demoTheme?: Theme | { fallback: Theme }
  }
}

// Consume only the theme fragment before paint and before the router starts.
// A visit from another site must not overwrite a saved Glyphflux preference.
export const themeBootstrap = `(() => {
  const root = document.documentElement
  const fragment = location.hash.match(/^#theme=(light|dark)$/)?.[1]
  if (fragment) {
    // An immediate reload must not lose the handoff while scripts download.
    history.replaceState({ ...history.state, demoTheme: fragment }, '', location.pathname + location.search)
  }
  const incoming = history.state?.demoTheme
  // TanStack initializes a fresh history entry when it first assigns a key.
  if (incoming === 'light' || incoming === 'dark') root.dataset.incomingTheme = incoming
  const apply = (theme) => {
    if (theme !== 'dark' && theme !== 'light') {
      theme = root.dataset.chosenTheme
      if (!theme) {
        try { theme = localStorage.getItem('${storageKey}') } catch {}
      }
      theme ??= history.state?.demoTheme?.fallback
    }
    root.dataset.theme = theme === 'dark' || theme === 'light'
      ? theme : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  apply(incoming)
  // Forward can traverse another entry before React has hydrated.
  addEventListener('popstate', event => {
    if (event.state?.demoTheme) apply(event.state.demoTheme)
  })
})()`

export function useThemeToggle() {
  const { history } = useRouter()
  useLayoutEffect(() => {
    const root = document.documentElement
    const incoming = root.dataset.incomingTheme
    if (incoming === 'dark' || incoming === 'light') {
      delete root.dataset.incomingTheme
      if (history.location.state.demoTheme === undefined) {
        history.replace(history.location.href, { ...history.location.state, demoTheme: incoming })
      }
    }
  }, [history])

  return () => {
    const root = document.documentElement
    const theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
    const { href, state } = history.location
    root.dataset.chosenTheme = theme
    root.dataset.theme = theme
    let persisted = false
    try {
      localStorage.setItem(storageKey, theme)
      persisted = true
    } catch {
      // The history entry can carry the choice through a reload on its own.
    }
    if (state.demoTheme === 'light' || state.demoTheme === 'dark') {
      history.push(href, { ...state, demoTheme: { fallback: theme } })
    } else if (state.demoTheme && !persisted) {
      history.replace(href, { ...state, demoTheme: { fallback: theme } })
    }
  }
}
