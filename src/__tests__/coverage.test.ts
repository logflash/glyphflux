import { expect, it } from 'vitest'
import { adjustedAlpha, coverageMasks, edgeGain } from '../coverage'

it('matches every pair of 8-bit alpha values within rounding error', () => {
  const add = new Uint8ClampedArray(256 * 256 * 4)
  const remove = new Uint8ClampedArray(add.length)
  for (let i = 0; i < 65536; i++) {
    remove[i * 4 + 3] = i >> 8
    add[i * 4 + 3] = i & 255
  }

  coverageMasks(add, remove, { red: 24, green: 52, blue: 110 })
  let maxError = 0
  let overlap = 0
  for (let i = 0; i < 65536; i++) {
    const a = i >> 8
    const b = i & 255
    const r = remove[i * 4 + 3] / 255
    const s = add[i * 4 + 3] / 255
    const remaining = a * (1 - r)
    const actual = remaining + (255 - remaining) * s
    maxError = Math.max(maxError, Math.abs(actual - b))
    overlap += r * s
  }
  expect(maxError).toBeLessThanOrEqual(0.5 + Number.EPSILON * 255)
  expect(overlap).toBe(0)
  expect(Array.from(add.slice(4 * 255, 4 * 256))).toEqual([24, 52, 110, 255])
})

it('keeps edges monotone and interiors unchanged for light and dark text', () => {
  const pixel = (alpha: number) => Uint8ClampedArray.of(0, 0, 0, alpha)
  for (const target of [0, 96, 128, 160, 255]) {
    const gain = edgeGain(pixel(target), pixel(128))
    expect(adjustedAlpha(0, gain)).toBe(0)
    expect(adjustedAlpha(255, gain)).toBe(255)
    for (let i = 1; i <= 255; i++) {
      expect(adjustedAlpha(i, gain)).toBeGreaterThanOrEqual(adjustedAlpha(i - 1, gain))
    }
    if (target > 0 && target < 255) expect(adjustedAlpha(128, gain)).toBeCloseTo(target)
  }
  expect(edgeGain(pixel(0), pixel(255))).toBe(0)
})
