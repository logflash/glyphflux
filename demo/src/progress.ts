export const resetEvent = 'glyphflux:reset'

// Match the renderer's smootherstep in sRGB, including the slow handoff at both ends.
export function sliderColor(t: number) {
  const mix = t ** 3 * (t * (t * 6 - 15) + 10)
  return `color-mix(in srgb, var(--link), var(--ochre) ${mix * 100}%)`
}

export const progressStorageKey = 'glyphflux:controlled-progress'

export function storedProgress() {
  try {
    const stored = Number.parseFloat(window.localStorage.getItem(progressStorageKey) ?? '')
    if (Number.isFinite(stored)) return Math.min(1, Math.max(0, stored))
  } catch {
    // Storage can be unavailable in privacy-restricted browser contexts.
  }
  return 0.5
}

export function persistProgress(progress: number) {
  try {
    window.localStorage.setItem(progressStorageKey, String(progress))
  } catch {
    // The demo remains fully functional when persistent storage is unavailable.
  }
}
