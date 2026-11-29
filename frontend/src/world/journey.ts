/**
 * Scroll choreography for the homepage world. One progress value (0..1)
 * drives the camera, the particle morph and the captions together.
 */

export type SectionId = 'hero' | 'read' | 'build' | 'quantify' | 'estimate' | 'finale'

export type Section = { id: SectionId; index: string; kicker: string; start: number; end: number }

export const SECTIONS: Section[] = [
  { id: 'hero', index: '00', kicker: 'ArchVision', start: 0, end: 0.12 },
  { id: 'read', index: '01', kicker: 'Read', start: 0.12, end: 0.32 },
  { id: 'build', index: '02', kicker: 'Build', start: 0.32, end: 0.5 },
  { id: 'quantify', index: '03', kicker: 'Quantify', start: 0.5, end: 0.68 },
  { id: 'estimate', index: '04', kicker: 'Estimate', start: 0.68, end: 0.84 },
  { id: 'finale', index: '05', kicker: 'Start', start: 0.84, end: 1.0001 },
]

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** 0 before a, 1 after b, linear between. */
export function range(p: number, a: number, b: number) {
  if (b <= a) return p >= b ? 1 : 0
  return clamp01((p - a) / (b - a))
}

export function smoothstep(t: number) {
  const x = clamp01(t)
  return x * x * (3 - 2 * x)
}

export function easeInOutCubic(t: number) {
  const x = clamp01(t)
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2
}

export function sectionAt(p: number): Section {
  const x = clamp01(p)
  return SECTIONS.find((s) => x >= s.start && x < s.end) ?? SECTIONS[SECTIONS.length - 1]
}

/** Fades in just after a window opens and out just before it closes, so neighbours never overlap. */
export function windowOpacity(p: number, start: number, end: number, fade = 0.025) {
  return Math.min(range(p, start, start + fade), 1 - range(p, end - fade, end))
}

// ── Scene drivers ────────────────────────────────────────────────────────────

/** 0 = nebula, 1 = floor plan, 2 = building. */
export const morphStage = (p: number) => range(p, 0.07, 0.22) + range(p, 0.3, 0.46)

/** 0..1: layers pulled apart. */
export const explodeAmount = (p: number) => smoothstep(Math.min(range(p, 0.52, 0.6), 1 - range(p, 0.72, 0.8)))

/** 1 while the glass emblem is on stage. */
export const emblemAmount = (p: number) => 1 - smoothstep(range(p, 0.04, 0.15))

/** Room names on the plan. */
export const planLabelsAmount = (p: number) => windowOpacity(p, 0.2, 0.33, 0.02)

/** Layer quantity callouts while exploded. */
export const layerLabelsAmount = (p: number) => windowOpacity(p, 0.58, 0.73, 0.02)

// ── Camera ───────────────────────────────────────────────────────────────────

type Vec3 = [number, number, number]
type Keyframe = { p: number; pos: Vec3; target: Vec3; fov: number }

// Overhead views keep a small z offset so the camera always has a stable heading.
export const CAMERA_KEYS: Keyframe[] = [
  { p: 0, pos: [0, 2.2, 12], target: [0, 1.8, 0], fov: 40 },
  { p: 0.1, pos: [0, 3.5, 13], target: [0, 1.2, 0], fov: 40 },
  { p: 0.24, pos: [0, 21, 5.5], target: [0, 0, 0.4], fov: 36 },
  { p: 0.31, pos: [-1.2, 20, 6.5], target: [0, 0, 0.4], fov: 36 },
  { p: 0.46, pos: [12, 8.5, 14], target: [0, 1.2, 0], fov: 38 },
  { p: 0.56, pos: [19, 10, 20], target: [0, 1.2, 0], fov: 38 },
  { p: 0.66, pos: [13, 6, 26], target: [0, 1.2, 0], fov: 38 },
  { p: 0.78, pos: [1, 10, 26], target: [3.2, 1.2, 0], fov: 38 },
  { p: 0.9, pos: [2, 15, 25], target: [0, 3, 0], fov: 36 },
  { p: 1, pos: [0, 24, 30], target: [0, 6.5, 0], fov: 36 },
]

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

export function cameraAt(p: number, keys: Keyframe[] = CAMERA_KEYS) {
  const x = clamp01(p)
  let i = 0
  while (i < keys.length - 2 && x > keys[i + 1].p) i++
  const a = keys[i]
  const b = keys[i + 1]
  const t = easeInOutCubic(range(x, a.p, b.p))
  return { pos: lerp3(a.pos, b.pos, t), target: lerp3(a.target, b.target, t), fov: lerp(a.fov, b.fov, t) }
}

/** Vertical lift per layer when exploded (foundation, slab, walls, openings, roof). */
export const LAYER_LIFT = [-3.2, -1.2, 1.2, 1.2, 4.4] as const

/**
 * How far to pull the camera back on narrow/portrait screens so the house fits
 * the width. The hero emblem already fits, so it keeps its framing.
 */
export function portraitPullBack(aspect: number, p: number): number {
  const full = aspect < 1.45 ? Math.min(2.3, Math.pow(1.45 / aspect, 0.75)) : 1
  return 1 + (full - 1) * (1 - emblemAmount(p))
}
