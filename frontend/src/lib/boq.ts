import type { AnalyzeBlueprintBoqItem, AnalyzeBlueprintResponse } from '@/types/analysis'
import { normalizeAnalysis } from '@/lib/normalizeAnalysis'

/** Extra fields the analyzer returns alongside rooms/BOQ (see blueprint_logic.attach_boq). */
export type AnalysisExtras = {
  gstPct: number
  labourShare: number
  currency: string
  ratesBasis?: string
  buildingType?: string
  quality?: { level?: 'high' | 'medium' | 'low' | string; score?: number; avg_confidence?: number }
  notes?: string
  materials: Record<string, number>
  scaleCalibration?: {
    status?: string
    scale_ratio?: string
    mm_per_pixel?: number
    reason?: string
  }
  boqEdited?: { by?: string; at?: string }
}

export type BoqTotals = {
  subtotal: number
  materialSubtotal: number
  labourSubtotal: number
  gstAmount: number
  grandTotal: number
  costPerSqft: number
}

export type BoqGroup = {
  category: string
  lines: { line: AnalyzeBlueprintBoqItem; index: number }[]
  subtotal: number
}

const round2 = (n: number) => Math.round(n * 100) / 100

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

function num(value: unknown): number | undefined {
  const n = typeof value === 'string' ? parseFloat(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}

/**
 * A saved `analysis_result` is usually the UI shape we stored at upload time
 * ({rooms, totals, boq, raw}). Older or API-created records hold the raw
 * analyzer payload instead; normalize those.
 */
export function toAnalysisResult(saved: unknown): AnalyzeBlueprintResponse | undefined {
  if (typeof saved !== 'object' || saved === null) return undefined
  const obj = saved as Record<string, unknown>
  if ((Array.isArray(obj.rooms) || Array.isArray(obj.boq)) && 'raw' in obj) {
    return obj as AnalyzeBlueprintResponse
  }
  return normalizeAnalysis(saved)
}

export function readExtras(result: AnalyzeBlueprintResponse | undefined): AnalysisExtras {
  const raw = asRecord(result?.raw)
  const gst = asRecord(raw.gst_breakdown)
  const material = num(gst.material_subtotal)
  const labour = num(gst.labour_subtotal)
  const labourShare =
    material !== undefined && labour !== undefined && material + labour > 0
      ? labour / (material + labour)
      : 0.35
  const materials: Record<string, number> = {}
  for (const [k, v] of Object.entries(asRecord(raw.materials))) {
    const n = num(v)
    if (n !== undefined) materials[k] = n
  }
  const stored = asRecord(result as unknown)
  return {
    gstPct: num(gst.gst_pct) ?? 18,
    labourShare,
    currency: typeof gst.currency === 'string' ? gst.currency : 'INR',
    ratesBasis: typeof raw.rates_basis === 'string' && raw.rates_basis ? raw.rates_basis : undefined,
    buildingType: typeof raw.building_type === 'string' ? raw.building_type : undefined,
    quality: Object.keys(asRecord(raw.extraction_quality)).length
      ? (raw.extraction_quality as AnalysisExtras['quality'])
      : undefined,
    notes: typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim() : undefined,
    materials,
    scaleCalibration: Object.keys(asRecord(raw.scale_calibration)).length
      ? (raw.scale_calibration as AnalysisExtras['scaleCalibration'])
      : undefined,
    boqEdited: Object.keys(asRecord(stored.boq_edited)).length
      ? (stored.boq_edited as AnalysisExtras['boqEdited'])
      : undefined,
  }
}

/** Amount = quantity × rate when both are known; otherwise keep the given amount. */
export function lineAmount(line: AnalyzeBlueprintBoqItem): number {
  if (typeof line.quantity === 'number' && typeof line.rate === 'number') {
    return round2(line.quantity * line.rate)
  }
  return typeof line.amount === 'number' ? line.amount : 0
}

export function withAmounts(lines: AnalyzeBlueprintBoqItem[]): AnalyzeBlueprintBoqItem[] {
  return lines.map((line) => ({
    ...line,
    // Fill a missing rate from amount/quantity so the rate column is editable.
    rate:
      typeof line.rate === 'number'
        ? line.rate
        : line.quantity && line.amount
          ? round2(line.amount / line.quantity)
          : line.rate,
    amount: lineAmount(line),
  }))
}

export function groupByCategory(lines: AnalyzeBlueprintBoqItem[]): BoqGroup[] {
  const groups = new Map<string, BoqGroup>()
  lines.forEach((line, index) => {
    const category = line.category?.trim() || 'General'
    let group = groups.get(category)
    if (!group) {
      group = { category, lines: [], subtotal: 0 }
      groups.set(category, group)
    }
    group.lines.push({ line, index })
    group.subtotal = round2(group.subtotal + lineAmount(line))
  })
  return [...groups.values()]
}

/** Mirrors boq_engine.apply_gst_breakdown: GST on the full subtotal. */
export function computeTotals(
  lines: AnalyzeBlueprintBoqItem[],
  { gstPct, labourShare, area }: { gstPct: number; labourShare: number; area?: number },
): BoqTotals {
  const subtotal = round2(lines.reduce((sum, line) => sum + lineAmount(line), 0))
  const labourSubtotal = round2(subtotal * labourShare)
  const gstAmount = round2((subtotal * gstPct) / 100)
  const grandTotal = round2(subtotal + gstAmount)
  return {
    subtotal,
    materialSubtotal: round2(subtotal - labourSubtotal),
    labourSubtotal,
    gstAmount,
    grandTotal,
    costPerSqft: area && area > 0 ? round2(grandTotal / area) : 0,
  }
}

export type ConfidenceLevel = 'high' | 'review' | 'low' | 'unknown'

/** Room/line confidence → what the estimator should do about it. */
export function confidenceLevel(confidence?: number): ConfidenceLevel {
  if (typeof confidence !== 'number') return 'unknown'
  if (confidence >= 0.85) return 'high'
  if (confidence >= 0.7) return 'review'
  return 'low'
}

export function formatMoney(value: number | undefined, currency = 'INR'): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value)
  } catch {
    return `${currency} ${Math.round(value).toLocaleString()}`
  }
}

export function formatNumber(value: number | undefined, digits = 2): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  return value.toLocaleString(undefined, { maximumFractionDigits: digits })
}

function rootApiUrl(path: string) {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined) || ''
  const base = raw.replace(/\/$/, '')
  if (!base || base.startsWith('/')) return path
  try {
    return `${new URL(base).origin}${path}`
  } catch {
    return path
  }
}

export type ExportFormat = 'xlsx' | 'pdf' | 'csv'

/** Export the (possibly edited) BOQ through the backend's /export/boq. */
export async function exportBoq(
  format: ExportFormat,
  lines: AnalyzeBlueprintBoqItem[],
  totals: BoqTotals,
  { companyName, letterhead, filename }: { companyName: string; letterhead?: string; filename: string },
) {
  const response = await fetch(rootApiUrl('/export/boq'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      format,
      company_name: companyName,
      letterhead_line: letterhead ?? '',
      items: lines.map((line, i) => ({
        sno: line.sno ?? String(i + 1),
        description: line.item ?? '',
        unit: line.unit ?? '',
        qty: line.quantity ?? 0,
        rate: line.rate ?? 0,
        amount: lineAmount(line),
        category: line.category ?? '',
        notes: line.notes ?? '',
      })),
      summary: {
        material_subtotal: totals.materialSubtotal,
        labour_subtotal: totals.labourSubtotal,
        gst_amount: totals.gstAmount,
        grand_total: totals.grandTotal,
      },
    }),
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(detail || `Export failed (${response.status})`)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${filename}.${format}`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
