/**
 * Convert signed coverage errors into two disjoint Porter-Duff masks.
 * Removing fraction r leaves a(1-r). Adding fraction s gives a+(1-a)s.
 * Both masks are transparent where the original coverage is correct.
 */
export function coverageMasks(
  native: Uint8ClampedArray,
  generated: Uint8ClampedArray,
  color: { red: number; green: number; blue: number },
) {
  for (let i = 3; i < native.length; i += 4) {
    const a = generated[i]
    const b = native[i]
    generated[i] = a > b ? (255 * (a - b)) / a : 0
    native[i] = b > a ? (255 * (b - a)) / (255 - a) : 0
    native[i - 3] = color.red
    native[i - 2] = color.green
    native[i - 1] = color.blue
  }
}

/**
 * Solve for a monotone edge adjustment that matches total ink. This keeps
 * intermediate frames from thinning out on engines with light-on-dark gamma
 * correction. Fully transparent pixels and opaque interiors stay unchanged.
 */
export function edgeGain(native: Uint8ClampedArray, generated: Uint8ClampedArray) {
  let difference = 0
  let edges = 0
  for (let i = 3; i < generated.length; i += 4) {
    const alpha = generated[i]
    difference += native[i] - alpha
    edges += alpha * (1 - alpha / 255)
  }
  return edges ? Math.max(-1, Math.min(1, difference / edges)) : 0
}

export function adjustedAlpha(alpha: number, gain: number) {
  return alpha + gain * alpha * (1 - alpha / 255)
}
