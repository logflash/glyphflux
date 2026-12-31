export function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value))
}

export function interpolate(source: number, target: number, progress: number) {
  // Barycentric form is deliberately symmetric under
  // (source, target, t) -> (target, source, 1 - t).
  return source * (1 - progress) + target * progress
}

export function smoothstep(value: number) {
  const clamped = clamp(value, 0, 1)
  return clamped * clamped * (3 - 2 * clamped)
}

export const MINIMUM_SDF_COVERAGE_RAMP = 4
export const TEMPORAL_PROGRESS_STEPS = 0x1_0000

export function alphaFromDistance(distance: number, ramp = MINIMUM_SDF_COVERAGE_RAMP) {
  const delta = distance - 128
  if (delta < -0.5 * ramp) return 0
  if (delta > 0.5 * ramp) return 255
  const coverage = Math.round((0.5 + delta / ramp) * 255)
  // Widening the antialiasing band must not move its structural boundary.
  // Reserve the upper half of coverage for positive signed distance and the
  // lower half for negative/zero distance; the one-level correction is below
  // visible precision but prevents a thin stroke from splitting transiently.
  return distance > 128 ? Math.max(129, coverage) : Math.min(128, coverage)
}

export function shapeProgress(progress: number) {
  // Ease the field itself, rather than widening its coverage ramp. Widening
  // makes source-only and target-only strokes translucent and becomes a hidden
  // cross-dissolve. This symmetric construction keeps a crisp spatial edge,
  // reaches each endpoint with zero velocity, and remains identical in reverse.
  return progress <= 0.5 ? smoothstep(progress) : 1 - smoothstep(1 - progress)
}
