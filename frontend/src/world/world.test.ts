import { describe, expect, it } from 'vitest'
import {
  LAYERS,
  OPENINGS,
  PLAN_D,
  PLAN_W,
  ROOMS,
  WALLS,
  WALL_HEIGHT,
  boq,
  boqTotals,
  layerTotal,
  quantities,
  roomArea,
  wallLength,
  wallPieces,
} from '@/story/plan'
import { blockSpecs, buildBlocks } from '@/world/blocks'
import {
  CAMERA_KEYS,
  SECTIONS,
  cameraAt,
  emblemAmount,
  explodeAmount,
  morphStage,
  sectionAt,
  windowOpacity,
} from '@/world/journey'

describe('plan', () => {
  it('rooms tile the 14 × 10 m footprint exactly', () => {
    expect(ROOMS.reduce((s, r) => s + roomArea(r), 0)).toBe(140)
  })

  it('every opening fits inside its wall', () => {
    const lengths = new Map(WALLS.map((w) => [w.id, wallLength(w)]))
    for (const o of OPENINGS) {
      expect(lengths.has(o.wall)).toBe(true)
      expect(o.from).toBeGreaterThanOrEqual(0)
      expect(o.to).toBeLessThanOrEqual(lengths.get(o.wall)!)
      expect(o.head).toBeLessThanOrEqual(WALL_HEIGHT)
    }
  })

  it('wall pieces conserve wall face area minus openings', () => {
    const pieces = wallPieces()
    const pieceArea = pieces.reduce((s, p) => s + p.length * (p.y1 - p.y0), 0)
    const gross = WALLS.reduce((s, w) => s + wallLength(w) * WALL_HEIGHT, 0)
    const holes = OPENINGS.reduce((s, o) => s + (o.to - o.from) * (o.head - o.sill), 0)
    expect(pieceArea).toBeCloseTo(gross - holes, 6)
  })

  it('quantities and BOQ are consistent', () => {
    const q = quantities()
    expect(q.totalWallLength).toBe(76)
    expect(q.doorCount).toBe(5)
    const lines = boq(q)
    for (const l of lines) expect(l.amount).toBe(Math.round(l.qty * l.rate))
    const totals = boqTotals(lines)
    expect(totals.total).toBe(totals.subtotal + totals.gst)
    expect(LAYERS.reduce((s, layer) => s + layerTotal(layer.id, lines), 0)).toBe(totals.subtotal)
  })
})

describe('building blocks', () => {
  const blocks = buildBlocks()
  const specs = blockSpecs()

  it('is deterministic', () => {
    expect(buildBlocks().nebula).toEqual(blocks.nebula)
  })

  it('masonry blocks cover the net wall face (wall area minus openings)', () => {
    const face = specs
      .filter((s) => s.layer === 2)
      .reduce((sum, s) => sum + (s.buildScale[0] + 0.025) * (s.buildScale[1] + 0.025), 0)
    const net = wallPieces().reduce((sum, p) => sum + p.length * (p.y1 - p.y0), 0)
    expect(face).toBeCloseTo(net, 6)
  })

  it('every layer is present and the slabs are 140 one-metre panels', () => {
    const counts = [0, 0, 0, 0, 0]
    for (const s of specs) counts[s.layer]++
    expect(counts.every((c) => c > 0)).toBe(true)
    expect(counts[1]).toBe(PLAN_W * PLAN_D)
    expect(counts[4]).toBe(PLAN_W * PLAN_D)
    expect(counts[3]).toBe(OPENINGS.length)
  })

  it('placed blocks sit inside the footprint, foundation to roof', () => {
    for (let i = 0; i < blocks.count; i++) {
      expect(Math.abs(blocks.build[i * 3])).toBeLessThanOrEqual(PLAN_W / 2 + 0.6)
      expect(Math.abs(blocks.build[i * 3 + 2])).toBeLessThanOrEqual(PLAN_D / 2 + 0.6)
      expect(blocks.build[i * 3 + 1]).toBeGreaterThanOrEqual(-0.6)
      expect(blocks.build[i * 3 + 1]).toBeLessThanOrEqual(WALL_HEIGHT + 0.1)
    }
  })

  it('build order and randoms are in 0..1', () => {
    expect(blocks.rand.every((v) => v >= 0 && v <= 1)).toBe(true)
  })
})

describe('journey', () => {
  it('sections cover 0..1 without gaps', () => {
    expect(SECTIONS[0].start).toBe(0)
    for (let i = 1; i < SECTIONS.length; i++) expect(SECTIONS[i].start).toBe(SECTIONS[i - 1].end)
    expect(sectionAt(1).id).toBe('finale')
    expect(sectionAt(0.4).id).toBe('build')
  })

  it('camera hits its keyframes and never jumps', () => {
    for (const k of CAMERA_KEYS) {
      const c = cameraAt(k.p)
      k.pos.forEach((v, i) => expect(c.pos[i]).toBeCloseTo(v, 6))
    }
    let prev = cameraAt(0).pos
    for (let p = 0.002; p <= 1; p += 0.002) {
      const cur = cameraAt(p).pos
      expect(Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2])).toBeLessThan(1.5)
      prev = cur
    }
  })

  it('morphs nebula → plan → building in order', () => {
    expect(morphStage(0)).toBe(0)
    expect(morphStage(0.26)).toBe(1)
    expect(morphStage(0.5)).toBe(2)
    expect(morphStage(1)).toBe(2)
  })

  it('emblem leaves before the plan forms; explode peaks in Quantify and resolves', () => {
    expect(emblemAmount(0)).toBe(1)
    expect(emblemAmount(0.2)).toBe(0)
    expect(explodeAmount(0.65)).toBe(1)
    expect(explodeAmount(0.9)).toBe(0)
  })

  it('window opacity fades in and out', () => {
    expect(windowOpacity(0.5, 0.2, 0.8)).toBe(1)
    expect(windowOpacity(0.1, 0.2, 0.8)).toBe(0)
    expect(windowOpacity(0.9, 0.2, 0.8)).toBe(0)
  })
})
