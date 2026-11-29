/**
 * Scroll choreography for the homepage story. One progress value (0..1)
 * drives the camera, the build, the explode and the overlays, so the 3D
 * world and the HTML chapters can never drift out of sync.
 */

export type ChapterId = 'draw' | 'read' | 'build' | 'walk' | 'explode' | 'estimate' | 'teams'

export type Chapter = {
  id: ChapterId
  index: string
  kicker: string
  title: string
  body: string
  start: number
  end: number
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'draw',
    index: '00',
    kicker: 'ARCHVISION',
    title: 'Every drawing already knows what it costs.',
    body: 'Upload a plan. ArchVision reads it, builds it, and prices it before your coffee cools.',
    start: 0,
    end: 0.1,
  },
  {
    id: 'read',
    index: '01',
    kicker: 'READ',
    title: 'Rooms, walls and openings, found for you.',
    body: 'PDF scans, DXF, DWG or IFC. Vision and vector parsing pull out every room, its area and its edges.',
    start: 0.1,
    end: 0.28,
  },
  {
    id: 'build',
    index: '02',
    kicker: 'BUILD',
    title: 'The plan stands up.',
    body: 'Walls extrude to height, openings cut through, and the drawing becomes a model you can inspect.',
    start: 0.28,
    end: 0.48,
  },
  {
    id: 'walk',
    index: '03',
    kicker: 'WALK',
    title: 'Walk the space before it exists.',
    body: 'Check proportions and flow at eye level, so the client signs off on what they will actually get.',
    start: 0.48,
    end: 0.64,
  },
  {
    id: 'explode',
    index: '04',
    kicker: 'QUANTIFY',
    title: 'Every layer, measured.',
    body: 'Foundation, slab, masonry, openings, roof. Each element carries its own quantity, straight from the geometry.',
    start: 0.64,
    end: 0.8,
  },
  {
    id: 'estimate',
    index: '05',
    kicker: 'ESTIMATE',
    title: 'Layers become line items.',
    body: 'Quantities meet DSR rates, then GST. Edit any rate and the whole estimate follows.',
    start: 0.8,
    end: 0.93,
  },
  {
    id: 'teams',
    index: '06',
    kicker: 'TEAMS',
    title: 'One source of truth for the whole firm.',
    body: 'Admins, estimators and viewers share projects inside your organization, with roles that hold.',
    start: 0.93,
    end: 1,
  },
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

export function chapterAt(p: number): Chapter {
  const x = clamp01(p)
  return CHAPTERS.find((c) => x >= c.start && x < c.end) ?? CHAPTERS[CHAPTERS.length - 1]
}

/** Fade in at the start of a window and out at its end (for overlays). */
export function windowOpacity(p: number, start: number, end: number, fade = 0.025) {
  return Math.min(range(p, start - fade, start + fade), 1 - range(p, end - fade, end + fade))
}

// ── Camera ───────────────────────────────────────────────────────────────────

type Vec3 = [number, number, number]
type Keyframe = { p: number; pos: Vec3; target: Vec3; fov: number }

/** The plan is centred at the origin: x ∈ [-7, 7], z ∈ [-5, 5]. Entrance door ≈ (-4.4, -5). */
// Overhead views keep a small z offset: a camera pointing straight down has no
// stable heading, so pointer parallax would spin the whole plan.
export const CAMERA_KEYS: Keyframe[] = [
  { p: 0, pos: [-7.2, 25, 7], target: [-7.2, 0, 0], fov: 34 },
  { p: 0.24, pos: [-3.5, 24, 6.5], target: [-3.5, 0, 0.5], fov: 34 },
  { p: 0.46, pos: [15, 13, 17], target: [0, 1, 0], fov: 36 },
  { p: 0.555, pos: [-4.4, 1.7, -12], target: [-4.4, 1.5, 0], fov: 42 },
  { p: 0.62, pos: [-4.2, 1.6, -3.2], target: [2.5, 1.3, 1.5], fov: 52 },
  { p: 0.67, pos: [-1, 9, 6], target: [0, 1, 0], fov: 40 },
  { p: 0.74, pos: [20, 12, 22], target: [0, 2.2, 0], fov: 38 },
  { p: 0.8, pos: [23, 13, 14], target: [0, 2.2, 0], fov: 38 },
  { p: 0.87, pos: [21, 17, 21], target: [9, 3.5, 1], fov: 36 },
  { p: 0.94, pos: [16, 13, 20], target: [4, 1.5, 0], fov: 36 },
  { p: 1, pos: [0, 30, 8], target: [0, 0, 0], fov: 34 },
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

// ── Scene drivers ────────────────────────────────────────────────────────────

/** 0..1: how far the walls have risen. */
export const buildAmount = (p: number) => range(p, 0.27, 0.46)

/** 0..1: how far apart the layers are pulled. */
export function explodeAmount(p: number) {
  return smoothstep(Math.min(range(p, 0.64, 0.74), 1 - range(p, 0.88, 0.95)))
}

/** 0..1: room labels and area callouts on the plan. */
export const planLabelsAmount = (p: number) => windowOpacity(p, 0.12, 0.3, 0.03)

/** 0..1: layer quantity callouts during the explode. */
export const layerLabelsAmount = (p: number) => windowOpacity(p, 0.7, 0.85, 0.025)

/** 0..1: dimension strings, retracted once the plan has been read. */
export const dimsAmount = (p: number) => 1 - range(p, 0.25, 0.3)

/** Chapter text: fades in after its start and out before its end, so neighbours never overlap. */
export function chapterOpacity(p: number, start: number, end: number, fade = 0.022) {
  return Math.min(range(p, start, start + fade), 1 - range(p, end - fade, end))
}

/** Per-piece rise, staggered by its order so the walls ripple up from the entrance. */
export function pieceRise(build: number, order: number) {
  return easeInOutCubic(range(build, order * 0.55, order * 0.55 + 0.45))
}
