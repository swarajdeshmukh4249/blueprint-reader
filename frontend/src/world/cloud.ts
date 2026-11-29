/**
 * The particle cloud behind the homepage. Every particle has three homes:
 * a drifting nebula, its place on the floor plan, and its place in the 3D
 * building. The shader flies each particle between them as you scroll.
 *
 * The plan and the building come from story/plan.ts, so the particles draw
 * the same house whose quantities and BOQ the page quotes.
 */
import { OPENINGS, PLAN_D, PLAN_W, ROOMS, WALLS, WALL_HEIGHT, wallLength, wallPieces } from '@/story/plan'

/** Layer index per particle; matches LAYER_ORDER for the exploded view. */
export const LAYER_ORDER = ['foundation', 'slab', 'walls', 'openings', 'roof'] as const

export type Cloud = {
  count: number
  /** Drifting nebula positions. */
  nebula: Float32Array
  /** Positions on the floor plan (y = 0). */
  plan: Float32Array
  /** Positions in the assembled building. */
  build: Float32Array
  /** 0..4, see LAYER_ORDER. */
  layer: Float32Array
  /** Per-particle randoms: x size, y build order (0 near the entrance), z phase, w brightness. */
  rand: Float32Array
}

/** Small deterministic PRNG so the cloud is identical on every load (and in tests). */
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const CX = PLAN_W / 2
const CZ = PLAN_D / 2
const ENTRANCE = { x: 2.6 - CX, z: 0 - CZ }
const MAX_DIST = Math.hypot(PLAN_W, PLAN_D)

/** Share of particles per layer. Walls carry the drawing, so they get most. */
const SHARE: Record<(typeof LAYER_ORDER)[number], number> = {
  foundation: 0.1,
  slab: 0.1,
  walls: 0.6,
  openings: 0.1,
  roof: 0.1,
}

export function buildCloud(count = 14000, seed = 7): Cloud {
  const rnd = mulberry32(seed)
  const gauss = () => {
    const u = Math.max(rnd(), 1e-9)
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd())
  }

  const nebula = new Float32Array(count * 3)
  const plan = new Float32Array(count * 3)
  const build = new Float32Array(count * 3)
  const layer = new Float32Array(count)
  const rand = new Float32Array(count * 4)

  // Wall pieces weighted by face area, for even coverage of the masonry.
  const pieces = wallPieces()
  const pieceWeights = pieces.map((p) => p.length * (p.y1 - p.y0))
  const pieceTotal = pieceWeights.reduce((s, w) => s + w, 0)
  const pickPiece = () => {
    let r = rnd() * pieceTotal
    for (let i = 0; i < pieces.length; i++) {
      r -= pieceWeights[i]
      if (r <= 0) return pieces[i]
    }
    return pieces[pieces.length - 1]
  }

  // Walls by length, for the foundation footings under them.
  const wallTotal = WALLS.reduce((s, w) => s + wallLength(w), 0)
  const pickWallPoint = () => {
    let r = rnd() * wallTotal
    for (const w of WALLS) {
      const l = wallLength(w)
      if (r <= l) {
        const t = r / l
        return { x: w.ax + (w.bx - w.ax) * t, z: w.az + (w.bz - w.az) * t, w }
      }
      r -= l
    }
    const w = WALLS[0]
    return { x: w.ax, z: w.az, w }
  }

  const roomTotal = ROOMS.reduce((s, r) => s + r.w * r.d, 0)
  const pickFloorPoint = () => {
    let r = rnd() * roomTotal
    for (const room of ROOMS) {
      const a = room.w * room.d
      if (r <= a) return { x: room.x + 0.15 + rnd() * (room.w - 0.3), z: room.z + 0.15 + rnd() * (room.d - 0.3) }
      r -= a
    }
    return { x: rnd() * PLAN_W, z: rnd() * PLAN_D }
  }

  const thresholds: number[] = []
  let acc = 0
  for (const id of LAYER_ORDER) {
    acc += SHARE[id]
    thresholds.push(acc)
  }

  for (let i = 0; i < count; i++) {
    const r = rnd()
    let li = thresholds.findIndex((t) => r <= t)
    if (li < 0) li = 2
    let bx = 0
    let by = 0
    let bz = 0
    let px = 0
    let pz = 0

    if (li === 0) {
      // Strip footings under every wall.
      const p = pickWallPoint()
      const len = wallLength(p.w)
      const nx = -(p.w.bz - p.w.az) / len
      const nz = (p.w.bx - p.w.ax) / len
      const off = (rnd() - 0.5) * 0.9
      bx = p.x + nx * off
      bz = p.z + nz * off
      by = -0.7 * rnd()
      px = p.x + nx * off * 0.3
      pz = p.z + nz * off * 0.3
    } else if (li === 1) {
      // Floor slab, a faint hatch on the plan.
      const p = pickFloorPoint()
      bx = p.x
      bz = p.z
      by = 0.02
      px = p.x
      pz = p.z
    } else if (li === 2) {
      // Masonry: a random point on a wall piece's faces.
      const p = pickPiece()
      const ux = Math.cos(p.angle)
      const uz = -Math.sin(p.angle)
      let along = (rnd() - 0.5) * p.length
      const side = (rnd() < 0.5 ? -0.5 : 0.5) * p.thickness
      by = p.y0 + rnd() * (p.y1 - p.y0)
      // A third of the masonry traces the piece's edges, so the model reads as linework.
      const edge = rnd()
      if (edge < 0.2) by = rnd() < 0.5 ? p.y0 : p.y1
      else if (edge < 0.32) along = (rnd() < 0.5 ? -0.5 : 0.5) * p.length
      bx = p.cx + ux * along - uz * side
      bz = p.cz + uz * along + ux * side
      px = bx
      pz = bz
    } else if (li === 3) {
      // Openings: door leaves swing to 75°, windows are glass panes.
      const o = OPENINGS[Math.floor(rnd() * OPENINGS.length)]
      const w = WALLS.find((x) => x.id === o.wall) ?? WALLS[0]
      const len = wallLength(w)
      const ux = (w.bx - w.ax) / len
      const uz = (w.bz - w.az) / len
      const width = o.to - o.from
      const hx = w.ax + ux * o.from
      const hz = w.az + uz * o.from
      if (o.kind === 'door') {
        const a = (75 * Math.PI) / 180
        const t = rnd()
        bx = hx + (ux * Math.cos(a) - uz * Math.sin(a)) * width * t
        bz = hz + (uz * Math.cos(a) + ux * Math.sin(a)) * width * t
        by = rnd() * o.head
        // The plan shows the swing arc.
        const arc = rnd() * (Math.PI / 2)
        px = hx + (ux * Math.cos(arc) - uz * Math.sin(arc)) * width
        pz = hz + (uz * Math.cos(arc) + ux * Math.sin(arc)) * width
      } else {
        const t = rnd()
        bx = hx + ux * width * t
        bz = hz + uz * width * t
        by = o.sill + rnd() * (o.head - o.sill)
        const side = rnd() < 0.5 ? -0.06 : 0.06
        px = bx - uz * side
        pz = bz + ux * side
      }
    } else {
      // Roof slab: dense along the parapet edge, sparse across the top.
      if (rnd() < 0.75) {
        const s = rnd() * 2 * (PLAN_W + PLAN_D)
        if (s < PLAN_W) {
          bx = s
          bz = 0
        } else if (s < PLAN_W + PLAN_D) {
          bx = PLAN_W
          bz = s - PLAN_W
        } else if (s < 2 * PLAN_W + PLAN_D) {
          bx = s - PLAN_W - PLAN_D
          bz = PLAN_D
        } else {
          bx = 0
          bz = s - 2 * PLAN_W - PLAN_D
        }
        by = WALL_HEIGHT + rnd() * 0.45
      } else {
        bx = rnd() * PLAN_W
        bz = rnd() * PLAN_D
        by = WALL_HEIGHT + 0.15
      }
      px = bx
      pz = bz
    }

    const i3 = i * 3
    build[i3] = bx - CX
    build[i3 + 1] = by
    build[i3 + 2] = bz - CZ
    plan[i3] = px - CX
    plan[i3 + 1] = 0
    plan[i3 + 2] = pz - CZ

    // Nebula: a column of dust rising from below, thickest near the floor,
    // with a loose ring around the emblem.
    if (rnd() < 0.1) {
      const a = rnd() * Math.PI * 2
      const rad = 2.7 + gauss() * 0.25
      nebula[i3] = Math.cos(a) * rad
      nebula[i3 + 1] = 2.2 + Math.sin(a) * rad
      nebula[i3 + 2] = gauss() * 0.6
    } else {
      const h = rnd() ** 1.8
      const spread = 1.2 + (1 - h) * 5.5
      nebula[i3] = gauss() * spread
      nebula[i3 + 1] = -7 + h * 12
      nebula[i3 + 2] = gauss() * spread * 0.8 - 1
    }

    layer[i] = li
    const dist = Math.hypot(bx - CX - ENTRANCE.x, bz - CZ - ENTRANCE.z) / MAX_DIST
    const i4 = i * 4
    rand[i4] = rnd()
    rand[i4 + 1] = Math.min(1, dist)
    rand[i4 + 2] = rnd()
    rand[i4 + 3] = rnd()
  }

  return { count, nebula, plan, build, layer, rand }
}
