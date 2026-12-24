import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FONT_MORPH_DURATION_MS,
  easedOutlineProgress,
  endpointHandoffOpacities,
  segmentProgress,
  spring,
} from '../timing'

describe('endpoint handoff timing', () => {
  it('carries velocity through a turn, then brakes and settles without a tail', () => {
    const x = (t: number) => spring(0.4, 0, 1, t)
    expect(x(0)).toBe(0.4)
    expect((x(1e-6) - x(0)) / 1e-6).toBeCloseTo(1, 4)
    expect(x(0.05)).toBeGreaterThan(x(0))
    expect(x(0.5)).toBeLessThan(x(0))
    expect(x(0.999)).toBeCloseTo(0, 8)
    expect(x(1)).toBe(0)
  })

  it('keeps fast redirects within the outline pair and does not depend on sample order', () => {
    for (const from of [0, 0.001, 0.5, 0.999, 1]) {
      for (const velocity of [-20, 20]) {
        const sample = (t: number) => spring(from, 1 - from, velocity, t, 0, 1)
        const mid = sample(0.5)
        for (let i = 0; i <= 100; i++) {
          expect(sample(i / 100)).toBeGreaterThanOrEqual(0)
          expect(sample(i / 100)).toBeLessThanOrEqual(1)
        }
        expect(sample(0.5)).toBe(mid)
      }
    }
  })

  it('retraces the same outline clock across Back, Forward and replay seeks', () => {
    const back = { from: 0.4, to: 0 } as const
    expect(segmentProgress(0, back)).toBe(0.4)
    const turn = segmentProgress(0.5, back)
    expect(turn).toBeCloseTo(0.2)
    const forward = { from: turn, to: 1 } as const
    expect(segmentProgress(0, forward)).toBe(turn)
    expect(segmentProgress(0.25, forward)).toBeCloseTo(0.4)
    expect(segmentProgress(1, forward)).toBe(1)
    expect(segmentProgress(1, back)).toBe(0)
    expect(segmentProgress(-1, back)).toBe(0.4)
  })

  it('slows timed outlines to a stop without changing their endpoints or reversal', () => {
    expect(easedOutlineProgress(-1)).toBe(0)
    expect(easedOutlineProgress(0)).toBe(0)
    expect(easedOutlineProgress(1)).toBe(1)
    expect(easedOutlineProgress(2)).toBe(1)
    let previous = 0
    for (let step = 0; step <= 1_000; step += 1) {
      const progress = step / 1_000
      const eased = easedOutlineProgress(progress)
      expect(eased).toBeGreaterThanOrEqual(previous)
      expect(eased).toBeCloseTo(1 - easedOutlineProgress(1 - progress), 12)
      previous = eased
    }
    const frame = 1_000 / 60 / DEFAULT_FONT_MORPH_DURATION_MS
    const lastStep = 1 - easedOutlineProgress(1 - frame)
    const precedingStep =
      easedOutlineProgress(1 - frame) - easedOutlineProgress(1 - 2 * frame)
    expect(lastStep).toBeLessThan(precedingStep / 2)
    expect(lastStep).toBeLessThan(frame / 10)
  })

  it('uses one normalized, reversible layer selection for exact endpoints and the renderer', () => {
    for (const duration of [40, DEFAULT_FONT_MORPH_DURATION_MS, 2_000]) {
      for (let step = 0; step <= 1_000; step += 1) {
        const progress = step / 1_000
        const forward = endpointHandoffOpacities(progress, duration)
        const reverse = endpointHandoffOpacities(1 - progress, duration)
        expect(forward.source + forward.renderer + forward.destination).toBeCloseTo(1, 12)
        expect(forward.source).toBeCloseTo(reverse.destination, 12)
        expect(forward.renderer).toBeCloseTo(reverse.renderer, 12)
      }
    }
  })

  it('uses exact DOM text only at the endpoints and never cross-fades intermediate glyphs', () => {
    expect(endpointHandoffOpacities(0)).toEqual({ source: 1, renderer: 0, destination: 0 })
    expect(endpointHandoffOpacities(1)).toEqual({ source: 0, renderer: 0, destination: 1 })
    expect(endpointHandoffOpacities(0.001)).toEqual({
      source: 0,
      renderer: 1,
      destination: 0,
    })
    expect(endpointHandoffOpacities(0.79)).toEqual({
      source: 0,
      renderer: 1,
      destination: 0,
    })
    expect(endpointHandoffOpacities(0.999)).toEqual({
      source: 0,
      renderer: 1,
      destination: 0,
    })
  })
})
