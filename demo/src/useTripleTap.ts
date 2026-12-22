import { useRef, type PointerEvent } from 'react'

export function useTripleTap(url: string) {
  const taps = useRef({ count: 0, last: 0, start: null as number | null })
  const reset = () => {
    taps.current.count = 0
    taps.current.start = null
  }

  return {
    onPointerDown(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0 || event.ctrlKey || event.metaKey) {
        reset()
        return
      }
      taps.current.start = event.timeStamp
    },
    onPointerUp(event: PointerEvent) {
      const state = taps.current
      const start = state.start
      state.start = null
      if (start === null || event.timeStamp - start > 300 || !event.isPrimary) {
        reset()
        return
      }
      state.count = event.timeStamp - state.last <= 450 ? state.count + 1 : 1
      state.last = event.timeStamp
      if (state.count !== 3) return
      reset()
      const tab = window.open('about:blank', '_blank')
      if (!tab) return
      tab.opener = null
      tab.focus()
      tab.location.replace(new URL(url, window.location.href).href)
    },
    onPointerCancel: reset,
    onPointerLeave() {
      // Touch pointers leave after every tap.
      taps.current.start = null
    },
  }
}
