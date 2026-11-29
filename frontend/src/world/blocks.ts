/**
 * The homepage's building blocks. Every block has three homes: tumbling in
 * the air, lying on the floor plan, and laid in the finished building
 * (masonry courses, footings, floor and roof slabs, doors and windows).
 * The shader moves each block between them as you scroll.
 *
 * Geometry comes from story/plan.ts, so the blocks build the same house
 * whose quantities and BOQ the page quotes.
 */
import { OPENINGS, PLAN_D, PLAN_W, WALLS, wallLength, wallPieces } from '@/story/plan'

/** Layer per block, in the order the building explodes. */
export const LAYER_ORDER = ['foundation', 'slab', 'walls', 'openings', 'roof'] as const

export type Blocks = {
  count: number
  nebula: Float32Array
  nebulaScale: Float32Array
  /** Tumble axis angles (radians) while floating. */
  spin: Float32Array
  plan: Float32Array
  planScale: Float32Array
  build: Float32Array
  buildScale: Float32Array
  /** Rotation about Y once placed (the wall's direction). */
  yaw: Float32Array
  layer: Float32Array
  /** x: free random, y: build order (0 = first), z: phase, w: shade. */
  rand: Float32Array
}

/** Deterministic PRNG so the scene is identical on every load (and in tests). */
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
const ENTRANCE = { x: 2.6, z: 0 }
const MAX_DIST = Math.hypot(PLAN_W, PLAN_D)
const GAP = 0.025

type Vec3 = [number, number, number]

export type BlockSpec = {
  layer: number
  build: Vec3
  buildScale: Vec3
  plan: Vec3
  planScale: Vec3
  yaw: number
  order?: number
}

/** AAC block course height and length, metres. */
export const COURSE = 0.3
export const BLOCK = 0.6

export function blockSpecs(): BlockSpec[] {
  const out: BlockSpec[] = []
  const toScene = (x: number, y: number, z: number): Vec3 => [x - CX, y, z - CZ]

  // Masonry: each wall piece is laid in courses of blocks.
  for (const p of wallPieces()) {
    const h = p.y1 - p.y0
    const courses = Math.max(1, Math.round(h / COURSE))
    const ch = h / courses
    const n = Math.max(1, Math.round(p.length / BLOCK))
    const bl = p.length / n
    const ux = Math.cos(p.angle)
    const uz = -Math.sin(p.angle)
    for (let i = 0; i < courses; i++) {
      for (let j = 0; j < n; j++) {
        const along = -p.length / 2 + (j + 0.5) * bl
        const x = p.cx + ux * along
        const z = p.cz + uz * along
        out.push({
          layer: 2,
          build: toScene(x, p.y0 + (i + 0.5) * ch, z),
          buildScale: [bl - GAP, ch - GAP, p.thickness],
          // On the plan the courses lie flat, slightly offset so stacked blocks never z-fight.
          plan: toScene(x, 0.01 + i * 0.002, z),
          planScale: [bl - GAP, 0.02, p.thickness],
          yaw: p.angle,
        })
      }
    }
  }

  // Strip footings under every wall.
  for (const w of WALLS) {
    const len = wallLength(w)
    const n = Math.max(1, Math.round(len / 1.2))
    const sl = len / n
    const angle = Math.atan2(-(w.bz - w.az), w.bx - w.ax)
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n
      out.push({
        layer: 0,
        build: toScene(w.ax + (w.bx - w.ax) * t, -0.35, w.az + (w.bz - w.az) * t),
        buildScale: [sl - GAP, 0.5, 0.6],
        plan: toScene(w.ax + (w.bx - w.ax) * t, -0.02, w.az + (w.bz - w.az) * t),
        planScale: [0, 0, 0],
        yaw: angle,
      })
    }
  }

  // Ground slab and roof slab, in 1 m panels.
  for (let gx = 0; gx < PLAN_W; gx++) {
    for (let gz = 0; gz < PLAN_D; gz++) {
      const x = gx + 0.5
      const z = gz + 0.5
      out.push({
        layer: 1,
        build: toScene(x, -0.075, z),
        buildScale: [1 - GAP, 0.15, 1 - GAP],
        // Hidden on the plan, so the walls read as a clean drawing; it lands during the build.
        plan: toScene(x, -0.075, z),
        planScale: [0, 0, 0],
        yaw: 0,
      })
      out.push({
        layer: 4,
        build: toScene(x, 3.075, z),
        buildScale: [1 - GAP, 0.15, 1 - GAP],
        plan: toScene(x, 3.075, z),
        planScale: [0, 0, 0],
        yaw: 0,
        order: 0.6 + ((gx * 7 + gz * 3) % 10) / 25,
      })
    }
  }

  // Doors (leaves swung open 75°) and windows (glass panes).
  for (const o of OPENINGS) {
    const w = WALLS.find((x) => x.id === o.wall) ?? WALLS[0]
    const len = wallLength(w)
    const ux = (w.bx - w.ax) / len
    const uz = (w.bz - w.az) / len
    const width = o.to - o.from
    if (o.kind === 'door') {
      const a = (75 * Math.PI) / 180
      const dx = ux * Math.cos(a) - uz * Math.sin(a)
      const dz = uz * Math.cos(a) + ux * Math.sin(a)
      const cx = w.ax + ux * o.from + (dx * width) / 2
      const cz = w.az + uz * o.from + (dz * width) / 2
      out.push({
        layer: 3,
        build: toScene(cx, o.head / 2, cz),
        buildScale: [width, o.head, 0.05],
        plan: toScene(cx, 0.012, cz),
        planScale: [width, 0.02, 0.05],
        yaw: Math.atan2(-dz, dx),
      })
    } else {
      const mid = (o.from + o.to) / 2
      const x = w.ax + ux * mid
      const z = w.az + uz * mid
      out.push({
        layer: 3,
        build: toScene(x, (o.sill + o.head) / 2, z),
        buildScale: [width, o.head - o.sill, 0.05],
        plan: toScene(x, 0.012, z),
        planScale: [width, 0.02, w.thickness + 0.12],
        yaw: Math.atan2(-uz, ux),
      })
    }
  }

  return out
}

export function buildBlocks(seed = 7): Blocks {
  const specs = blockSpecs()
  const count = specs.length
  const rnd = mulberry32(seed)
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rnd(), 1e-9))) * Math.cos(2 * Math.PI * rnd())

  const nebula = new Float32Array(count * 3)
  const nebulaScale = new Float32Array(count * 3)
  const spin = new Float32Array(count * 3)
  const plan = new Float32Array(count * 3)
  const planScale = new Float32Array(count * 3)
  const build = new Float32Array(count * 3)
  const buildScale = new Float32Array(count * 3)
  const yaw = new Float32Array(count)
  const layer = new Float32Array(count)
  const rand = new Float32Array(count * 4)

  specs.forEach((s, i) => {
    const i3 = i * 3
    build.set(s.build, i3)
    buildScale.set(s.buildScale, i3)
    plan.set(s.plan, i3)
    planScale.set(s.planScale, i3)
    yaw[i] = s.yaw
    layer[i] = s.layer

    // Floating: a few blocks orbit the emblem, clear of the headline below it;
    // the rest wait out of sight overhead and rain down to build the plan.
    const near = rnd() < 0.16
    if (near) {
      // Angles measured from straight up; skip the wedge under the emblem where the headline sits.
      let a = (rnd() * 2 - 1) * Math.PI * 0.72
      if (rnd() < 0.5) a = a * 0.8
      const r = 3.3 + Math.abs(gauss()) * 1.6
      nebula.set([Math.sin(a) * r * 1.35, 2.2 + Math.cos(a) * r * 0.85, -1.2 - rnd() * 3.5], i3)
    } else {
      nebula.set([(rnd() - 0.5) * 44, 16 + rnd() * 26, (rnd() - 0.5) * 30 - 4], i3)
    }
    // Keep each block's proportions while floating, at a readable size.
    const maxDim = Math.max(...s.buildScale)
    const k = (near ? 0.16 + rnd() * 0.3 : 0.3 + rnd() * 0.4) / maxDim
    nebulaScale.set(
      s.buildScale.map((v) => Math.max(v * k, 0.03)),
      i3,
    )
    spin.set([rnd() * Math.PI * 2, rnd() * Math.PI * 2, rnd() * Math.PI * 2], i3)

    const [bx, by, bz] = s.build
    const dist = Math.hypot(bx + CX - ENTRANCE.x, bz + CZ - ENTRANCE.z) / MAX_DIST
    // Masonry rises course by course, rippling outward from the front door.
    const course = s.layer === 2 ? by / 3.2 : 0
    const order = s.order ?? Math.min(1, dist * 0.55 + course * 0.45)
    rand.set([rnd(), order, rnd(), rnd()], i * 4)
  })

  return { count, nebula, nebulaScale, spin, plan, planScale, build, buildScale, yaw, layer, rand }
}
