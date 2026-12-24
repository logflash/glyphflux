export const DEFAULT_FONT_MORPH_DURATION_MS = 760
export const FONT_MORPH_ENDPOINT_HANDOFF_MS = 0

function clamp(value: number) {
  return Math.min(1, Math.max(0, value))
}

/** A traversal stays in the original endpoint space, including after a reversal. */
export interface MorphSegment {
  from: number
  to: 0 | 1
  /** Exact cut in the preceding recording, including non-linear paths. */
  previousElapsed?: number
  motion?: {
    rect: MotionBox
    velocity: MotionBox
    phaseVelocity: number
    geometry: number
    geometryVelocity: number
  }
}

type MotionBox = { left: number; top: number; width: number; height: number }

// Critically damped spring in normalized time. Map the finite animation
// interval onto [0, infinity) with unit initial slope. The analytical solution
// preserves incoming velocity and can be sampled in any order during replay.
export function spring(from: number, to: number, velocity: number, t: number,
  lower = -Infinity, upper = Infinity) {
  if (t <= 0) return from
  if (t >= 1) return to
  const time = t / (1 - t)
  const room = velocity > 0 ? upper - from : from - lower
  // Keep bounded coordinates (outline phase, positive dimensions) inside
  // their domain even when the incoming velocity points away from the goal.
  const rate = 4
  const offset = from - to
  const decay = Math.exp(-rate * time)
  const carry = room > 0 ? velocity * time * Math.exp(-Math.abs(velocity) / room * time) : 0
  return to + (offset * (1 + rate * time) + carry) * decay
}

export function segmentBox(t: number, segment: MorphSegment, destination: MotionBox): MotionBox {
  const { rect, velocity } = segment.motion!
  return {
    left: spring(rect.left, destination.left, velocity.left, t),
    top: spring(rect.top, destination.top, velocity.top, t),
    width: spring(rect.width, destination.width, velocity.width, t, 0),
    height: spring(rect.height, destination.height, velocity.height, t, 0),
  }
}

export function segmentProgress(progress: number, segment?: MorphSegment) {
  const t = clamp(progress)
  if (!segment) return t
  if (segment.motion) return spring(segment.from, segment.to, segment.motion.phaseVelocity, t, 0, 1)
  return segment.from * (1 - t) + segment.to * t
}

/** Timed outlines accelerate and settle gently, with zero speed at each end. */
export function easedOutlineProgress(progress: number) {
  const value = clamp(progress)
  return value * value * (3 - 2 * value)
}

/**
 * Keeps the generated morph fully visible between its exact DOM endpoints.
 * Endpoint text is never cross-faded over an intermediate glyph: that would
 * hide correspondence defects instead of morphing them. The replacement is
 * safe only at t=0 or t=1, where generated geometry is required to match the
 * corresponding authored text.
 */
export function endpointHandoffOpacities(
  progress: number,
  duration = DEFAULT_FONT_MORPH_DURATION_MS,
  hasSource = true,
  hasDestination = true,
) {
  void duration
  const normalized = clamp(progress)
  const source = normalized === 0 && hasSource ? 1 : 0
  const destination = normalized === 1 && hasDestination ? 1 : 0
  return {
    source,
    renderer: source || destination ? 0 : 1,
    destination,
  }
}
