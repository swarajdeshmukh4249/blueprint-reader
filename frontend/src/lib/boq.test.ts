import { describe, expect, it } from 'vitest'
import {
  computeTotals,
  confidenceLevel,
  groupByCategory,
  lineAmount,
  readExtras,
  toAnalysisResult,
  withAmounts,
} from '@/lib/boq'

describe('boq helpers', () => {
  it('computes line amounts from quantity × rate, falling back to amount', () => {
    expect(lineAmount({ quantity: 12.5, rate: 8 })).toBe(100)
    expect(lineAmount({ amount: 55 })).toBe(55)
    expect(lineAmount({})).toBe(0)
  })

  it('fills a missing rate from amount / quantity so it can be edited', () => {
    expect(withAmounts([{ quantity: 4, amount: 100 }])[0]).toMatchObject({ rate: 25, amount: 100 })
  })

  it('groups lines by category in first-seen order with subtotals', () => {
    const groups = groupByCategory([
      { item: 'a', quantity: 1, rate: 10, category: 'Civil' },
      { item: 'b', quantity: 2, rate: 5 },
      { item: 'c', quantity: 1, rate: 5, category: 'Civil' },
    ])
    expect(groups.map((g) => [g.category, g.subtotal, g.lines.length])).toEqual([
      ['Civil', 15, 2],
      ['General', 10, 1],
    ])
    expect(groups[0].lines.map((l) => l.index)).toEqual([0, 2])
  })

  it('applies GST to the full subtotal like the backend BOQ engine', () => {
    const totals = computeTotals([{ quantity: 100, rate: 10 }], { gstPct: 18, labourShare: 0.35, area: 50 })
    expect(totals).toEqual({
      subtotal: 1000,
      materialSubtotal: 650,
      labourSubtotal: 350,
      gstAmount: 180,
      grandTotal: 1180,
      costPerSqft: 23.6,
    })
  })

  it('maps confidence to an action level', () => {
    expect(confidenceLevel(0.9)).toBe('high')
    expect(confidenceLevel(0.75)).toBe('review')
    expect(confidenceLevel(0.5)).toBe('low')
    expect(confidenceLevel(undefined)).toBe('unknown')
  })

  it('accepts both saved UI-shaped results and raw analyzer payloads', () => {
    const saved = { rooms: [], boq: [{ item: 'x' }], raw: { gst_breakdown: { gst_pct: 12 } } }
    expect(toAnalysisResult(saved)).toBe(saved)
    const raw = toAnalysisResult({ room_data: [{ room: 'Hall', area: 100 }], boq_items: [{ description: 'Tiles', qty: 3, sno: 1 }] })
    expect(raw?.rooms?.[0]).toMatchObject({ name: 'Hall', area: 100 })
    expect(raw?.boq?.[0]).toMatchObject({ item: 'Tiles', quantity: 3, sno: '1' })
    expect(toAnalysisResult(null)).toBeUndefined()
  })

  it('reads GST, labour share and quality from the raw payload with safe defaults', () => {
    const extras = readExtras({
      raw: {
        gst_breakdown: { gst_pct: 12, material_subtotal: 600, labour_subtotal: 400, currency: 'INR' },
        extraction_quality: { level: 'medium', score: 0.6 },
        rates_basis: 'Maharashtra PWD DSR 2023-24',
      },
    })
    expect(extras).toMatchObject({ gstPct: 12, labourShare: 0.4, currency: 'INR', ratesBasis: 'Maharashtra PWD DSR 2023-24' })
    expect(extras.quality?.level).toBe('medium')
    expect(readExtras(undefined)).toMatchObject({ gstPct: 18, labourShare: 0.35, currency: 'INR' })
  })
})
