/**
 * The illustrative floor plan behind the homepage story.
 *
 * Every number the story shows (room areas, wall lengths, BOQ quantities,
 * the final estimate) is derived from this one geometry, so the labels on
 * screen always agree with each other. Units: metres, x → east, z → south.
 */

export type Room = { id: string; name: string; x: number; z: number; w: number; d: number }

export type Wall = {
  id: string
  ax: number
  az: number
  bx: number
  bz: number
  thickness: number
  exterior: boolean
}

export type Opening = {
  wall: string
  /** Distance along the wall (from its A end) where the opening starts / ends. */
  from: number
  to: number
  kind: 'door' | 'window'
  sill: number
  head: number
}

/** A solid box of wall between openings, in plan-space. */
export type WallPiece = {
  wallId: string
  cx: number
  cz: number
  length: number
  angle: number
  y0: number
  y1: number
  thickness: number
  /** 0..1 order in which this piece rises during the build chapter. */
  order: number
}

export const WALL_HEIGHT = 3
export const PLAN_W = 14
export const PLAN_D = 10

export const ROOMS: Room[] = [
  { id: 'living', name: 'Living + Dining', x: 0, z: 0, w: 8, d: 6 },
  { id: 'kitchen', name: 'Kitchen', x: 8, z: 0, w: 6, d: 4 },
  { id: 'bed1', name: 'Master Bedroom', x: 8, z: 4, w: 6, d: 6 },
  { id: 'bed2', name: 'Bedroom', x: 0, z: 6, w: 5, d: 4 },
  { id: 'bath', name: 'Bath', x: 5, z: 6, w: 3, d: 4 },
]

const EXT = 0.23
const INT = 0.15

export const WALLS: Wall[] = [
  { id: 'north', ax: 0, az: 0, bx: 14, bz: 0, thickness: EXT, exterior: true },
  { id: 'east', ax: 14, az: 0, bx: 14, bz: 10, thickness: EXT, exterior: true },
  { id: 'south', ax: 14, az: 10, bx: 0, bz: 10, thickness: EXT, exterior: true },
  { id: 'west', ax: 0, az: 10, bx: 0, bz: 0, thickness: EXT, exterior: true },
  { id: 'spine', ax: 8, az: 0, bx: 8, bz: 10, thickness: INT, exterior: false },
  { id: 'kitchen-bed', ax: 8, az: 4, bx: 14, bz: 4, thickness: INT, exterior: false },
  { id: 'living-rear', ax: 0, az: 6, bx: 8, bz: 6, thickness: INT, exterior: false },
  { id: 'bed-bath', ax: 5, az: 6, bx: 5, bz: 10, thickness: INT, exterior: false },
]

const DOOR = { sill: 0, head: 2.1 }
const WIN = { sill: 0.9, head: 2.1 }

export const OPENINGS: Opening[] = [
  // Doors
  { wall: 'north', from: 2, to: 3.2, kind: 'door', ...DOOR },
  { wall: 'spine', from: 1.5, to: 2.4, kind: 'door', ...DOOR },
  { wall: 'spine', from: 4.6, to: 5.5, kind: 'door', ...DOOR },
  { wall: 'living-rear', from: 1, to: 1.9, kind: 'door', ...DOOR },
  { wall: 'living-rear', from: 6, to: 6.8, kind: 'door', ...DOOR },
  // Windows
  { wall: 'north', from: 4.6, to: 6.8, kind: 'window', ...WIN },
  { wall: 'north', from: 10, to: 12, kind: 'window', ...WIN },
  { wall: 'east', from: 6, to: 8.2, kind: 'window', ...WIN },
  { wall: 'south', from: 2, to: 4, kind: 'window', ...WIN },
  { wall: 'south', from: 10.5, to: 12, kind: 'window', sill: 1.5, head: 2.1 },
  { wall: 'west', from: 1.2, to: 2.8, kind: 'window', ...WIN },
  { wall: 'west', from: 5, to: 7.4, kind: 'window', ...WIN },
]

export function wallLength(w: Wall) {
  return Math.hypot(w.bx - w.ax, w.bz - w.az)
}

export function roomArea(r: Room) {
  return r.w * r.d
}

/**
 * Split every wall into solid boxes around its openings: full-height pieces
 * between openings, plus a sill below each window and a lintel above every
 * opening. Pieces are ordered (0..1) for the staggered "walls rise" effect.
 */
export function wallPieces(walls: Wall[] = WALLS, openings: Opening[] = OPENINGS): WallPiece[] {
  const raw: Omit<WallPiece, 'order'>[] = []
  for (const w of walls) {
    const len = wallLength(w)
    const ux = (w.bx - w.ax) / len
    const uz = (w.bz - w.az) / len
    const angle = Math.atan2(-(w.bz - w.az), w.bx - w.ax)
    const add = (s0: number, s1: number, y0: number, y1: number) => {
      if (s1 - s0 <= 1e-6 || y1 - y0 <= 1e-6) return
      const mid = (s0 + s1) / 2
      raw.push({
        wallId: w.id,
        cx: w.ax + ux * mid,
        cz: w.az + uz * mid,
        length: s1 - s0,
        angle,
        y0,
        y1,
        thickness: w.thickness,
      })
    }
    const ops = openings.filter((o) => o.wall === w.id).sort((a, b) => a.from - b.from)
    let cursor = 0
    for (const o of ops) {
      add(cursor, o.from, 0, WALL_HEIGHT)
      add(o.from, o.to, 0, o.sill)
      add(o.from, o.to, o.head, WALL_HEIGHT)
      cursor = o.to
    }
    add(cursor, len, 0, WALL_HEIGHT)
  }
  // Rise outward from the entrance so the build reads like construction.
  const ex = 2.6
  const ez = 0
  const dist = raw.map((p) => Math.hypot(p.cx - ex, p.cz - ez))
  const max = Math.max(...dist)
  return raw.map((p, i) => ({ ...p, order: max > 0 ? dist[i] / max : 0 }))
}

// ── Quantities ───────────────────────────────────────────────────────────────

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d

export function quantities(
  walls: Wall[] = WALLS,
  openings: Opening[] = OPENINGS,
  rooms: Room[] = ROOMS,
) {
  const lengthByWall = new Map(walls.map((w) => [w.id, wallLength(w)]))
  const totalWallLength = [...lengthByWall.values()].reduce((s, l) => s + l, 0)
  const openingArea = (o: Opening) => (o.to - o.from) * (o.head - o.sill)

  let masonryVolume = 0
  let netWallFace = 0
  for (const w of walls) {
    const gross = (lengthByWall.get(w.id) ?? 0) * WALL_HEIGHT
    const holes = openings.filter((o) => o.wall === w.id).reduce((s, o) => s + openingArea(o), 0)
    netWallFace += gross - holes
    masonryVolume += (gross - holes) * w.thickness
  }

  const doors = openings.filter((o) => o.kind === 'door')
  const windows = openings.filter((o) => o.kind === 'window')
  const grossFloor = rooms.reduce((s, r) => s + roomArea(r), 0)
  const wallFootprint = walls.reduce((s, w) => s + (lengthByWall.get(w.id) ?? 0) * w.thickness, 0)

  return {
    totalWallLength: round(totalWallLength),
    grossFloorArea: round(grossFloor),
    netFloorArea: round(grossFloor - wallFootprint),
    masonryVolume: round(masonryVolume),
    plasterArea: round(netWallFace * 2),
    doorCount: doors.length,
    windowArea: round(windows.reduce((s, o) => s + openingArea(o), 0)),
    excavation: round(totalWallLength * 0.9 * 1.0),
    pcc: round(totalWallLength * 0.9 * 0.1),
    plinthBeam: round(totalWallLength * 0.23 * 0.45),
    groundSlab: round(PLAN_W * PLAN_D * 0.15),
    roofSlab: round(PLAN_W * PLAN_D * 0.15),
  }
}

// ── Bill of quantities, grouped by the layers the building explodes into ─────

export type LayerId = 'foundation' | 'slab' | 'walls' | 'openings' | 'roof'

export type BoqLine = { layer: LayerId; item: string; qty: number; unit: string; rate: number; amount: number }

export const LAYERS: { id: LayerId; label: string }[] = [
  { id: 'foundation', label: 'Foundation' },
  { id: 'slab', label: 'Ground slab + floors' },
  { id: 'walls', label: 'Walls + finishes' },
  { id: 'openings', label: 'Doors + windows' },
  { id: 'roof', label: 'Roof slab' },
]

/** Indicative DSR-style rates (₹). Illustrative example, not a quotation. */
export function boq(q = quantities()): BoqLine[] {
  const line = (layer: LayerId, item: string, qty: number, unit: string, rate: number): BoqLine => ({
    layer,
    item,
    qty,
    unit,
    rate,
    amount: Math.round(qty * rate),
  })
  return [
    line('foundation', 'Excavation for foundations', q.excavation, 'm³', 350),
    line('foundation', 'PCC 1:4:8 bed, 100 mm', q.pcc, 'm³', 6200),
    line('foundation', 'RCC M25 plinth beam', q.plinthBeam, 'm³', 8400),
    line('slab', 'RCC ground slab, 150 mm', q.groundSlab, 'm³', 8400),
    line('slab', 'Vitrified tile flooring', q.netFloorArea, 'm²', 1450),
    line('walls', 'AAC block masonry', q.masonryVolume, 'm³', 6100),
    line('walls', 'Cement plaster, 12 mm', q.plasterArea, 'm²', 310),
    line('walls', 'Acrylic emulsion paint', q.plasterArea, 'm²', 165),
    line('openings', 'Flush doors with frame', q.doorCount, 'nos', 14500),
    line('openings', 'UPVC windows', q.windowArea, 'm²', 7200),
    line('roof', 'RCC roof slab, 150 mm', q.roofSlab, 'm³', 8400),
  ]
}

export const GST_PCT = 18

export function boqTotals(lines: BoqLine[] = boq()) {
  const subtotal = lines.reduce((s, l) => s + l.amount, 0)
  const gst = Math.round((subtotal * GST_PCT) / 100)
  return { subtotal, gst, total: subtotal + gst }
}

export function layerTotal(layer: LayerId, lines: BoqLine[] = boq()) {
  return lines.filter((l) => l.layer === layer).reduce((s, l) => s + l.amount, 0)
}

export function formatInr(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n)
}
