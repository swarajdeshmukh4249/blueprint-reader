import { describe, expect, it } from 'vitest'
import {
  OPENINGS,
  ROOMS,
  WALLS,
  WALL_HEIGHT,
  boq,
  boqTotals,
  layerTotal,
  LAYERS,
  quantities,
  roomArea,
  wallLength,
  wallPieces,
} from '@/story/plan'
import {
  CAMERA_KEYS,
  CHAPTERS,
  buildAmount,
  cameraAt,
  chapterAt,
  explodeAmount,
  pieceRise,
  windowOpacity,
} from '@/story/timeline'

describe('story plan', () => {
  it('rooms tile the 14 × 10 m footprint exactly', () => {
    expect(ROOMS.reduce((s, r) => s + roomArea(r), 0)).toBe(140)
  })

  it('every opening fits inside its wall', () => {
    const lengths = new Map(WALLS.map((w) => [w.id, wallLength(w)]))
    for (const o of OPENINGS) {
      expect(lengths.has(o.wall)).toBe(true)
      expect(o.from).toBeGreaterThanOrEqual(0)
      expect(o.to).toBeLessThanOrEqual(lengths.get(o.wall)!)
      expect(o.to).toBeGreaterThan(o.from)
      expect(o.head).toBeLessThanOrEqual(WALL_HEIGHT)
    }
  })

  it('wall pieces conserve wall face area minus openings', () => {
    const pieces = wallPieces()
    const pieceArea = pieces.reduce((s, p) => s + p.length * (p.y1 - p.y0), 0)
    const gross = WALLS.reduce((s, w) => s + wallLength(w) * WALL_HEIGHT, 0)
    const holes = OPENINGS.reduce((s, o) => s + (o.to - o.from) * (o.head - o.sill), 0)
    expect(pieceArea).toBeCloseTo(gross - holes, 6)
    expect(pieces.every((p) => p.order >= 0 && p.order <= 1)).toBe(true)
  })

  it('quantities and BOQ are consistent', () => {
    const q = quantities()
    expect(q.totalWallLength).toBe(76) // 48 perimeter + 10 + 6 + 8 + 4
    expect(q.doorCount).toBe(5)
    const lines = boq(q)
    for (const l of lines) expect(l.amount).toBe(Math.round(l.qty * l.rate))
    const totals = boqTotals(lines)
    expect(totals.total).toBe(totals.subtotal + totals.gst)
    expect(LAYERS.reduce((s, layer) => s + layerTotal(layer.id, lines), 0)).toBe(totals.subtotal)
  })
})

describe('story timeline', () => {
  it('chapters cover 0..1 without gaps', () => {
    expect(CHAPTERS[0].start).toBe(0)
    expect(CHAPTERS[CHAPTERS.length - 1].end).toBe(1)
    for (let i = 1; i < CHAPTERS.length; i++) expect(CHAPTERS[i].start).toBe(CHAPTERS[i - 1].end)
    expect(chapterAt(0).id).toBe('draw')
    expect(chapterAt(0.5).id).toBe('walk')
    expect(chapterAt(1).id).toBe('teams')
  })

  it('camera hits its keyframes and stays continuous', () => {
    for (const k of CAMERA_KEYS) {
      cameraAt(k.p).pos.forEach((v, i) => expect(v).toBeCloseTo(k.pos[i], 6))
    }
    let prev = cameraAt(0).pos
    for (let p = 0.001; p <= 1; p += 0.001) {
      const pos = cameraAt(p).pos
      expect(Math.hypot(pos[0] - prev[0], pos[1] - prev[1], pos[2] - prev[2])).toBeLessThan(1.5)
      prev = pos
    }
  })

  it('walls are down at the start, fully up after the build chapter', () => {
    expect(buildAmount(0)).toBe(0)
    expect(buildAmount(0.5)).toBe(1)
    expect(pieceRise(1, 1)).toBe(1)
    expect(pieceRise(0, 0)).toBe(0)
  })

  it('explode peaks in the quantify chapter and resolves before the end', () => {
    expect(explodeAmount(0.5)).toBe(0)
    expect(explodeAmount(0.8)).toBe(1)
    expect(explodeAmount(1)).toBe(0)
  })

  it('window opacity fades in and out', () => {
    expect(windowOpacity(0.5, 0.4, 0.6)).toBe(1)
    expect(windowOpacity(0.2, 0.4, 0.6)).toBe(0)
    expect(windowOpacity(0.9, 0.4, 0.6)).toBe(0)
  })
})
