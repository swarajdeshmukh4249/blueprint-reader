import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronDown, Info, Search } from 'lucide-react'
import type { AnalyzeBlueprintBoqItem, AnalyzeBlueprintRoom } from '@/types/analysis'
import {
  type AnalysisExtras,
  type BoqTotals,
  confidenceLevel,
  formatMoney,
  formatNumber,
  groupByCategory,
  lineAmount,
} from '@/lib/boq'

const cell = 'px-3 py-2 align-top'
const numCell = `${cell} text-right tabular-nums`

/* ── Extraction quality ─────────────────────────────────────────────────── */

export function QualityBanner({ extras }: { extras: AnalysisExtras }) {
  const level = extras.quality?.level
  if (!level && !extras.notes) return null

  const tone =
    level === 'low'
      ? { icon: AlertTriangle, box: 'border-amber-500/30 bg-amber-500/10', title: 'Low-confidence extraction: verify before pricing' }
      : level === 'medium'
        ? { icon: Info, box: 'border-sky-500/30 bg-sky-500/10', title: 'Medium-confidence extraction: review flagged rooms' }
        : { icon: CheckCircle2, box: 'border-emerald-500/30 bg-emerald-500/10', title: 'High-confidence extraction' }
  const Icon = tone.icon

  return (
    <div role="status" className={`flex gap-3 rounded-xl border p-4 text-sm ${tone.box}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="space-y-1">
        <p className="font-medium text-ink">
          {tone.title}
          {typeof extras.quality?.score === 'number' && (
            <span className="ml-2 font-normal text-ink/60">score {Math.round(extras.quality.score * 100)}/100</span>
          )}
        </p>
        {extras.notes && <p className="text-ink/75">{extras.notes}</p>}
      </div>
    </div>
  )
}

/* ── KPI strip ──────────────────────────────────────────────────────────── */

export function KpiStrip({
  items,
}: {
  items: { label: string; value: string; hint?: string }[]
}) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-ink/10 bg-ink/10 md:grid-cols-3 xl:grid-cols-5">
      {items.map((kpi) => (
        <div key={kpi.label} className="bg-paper/90 p-4">
          <dt className="text-xs uppercase tracking-[0.12em] text-ink/55">{kpi.label}</dt>
          <dd className="mt-1 font-display text-2xl tracking-tight text-ink tabular-nums">{kpi.value}</dd>
          {kpi.hint && <dd className="mt-0.5 truncate text-xs text-ink/55" title={kpi.hint}>{kpi.hint}</dd>}
        </div>
      ))}
    </dl>
  )
}

/* ── BOQ worksheet ──────────────────────────────────────────────────────── */

function NumberInput({
  value,
  onChange,
  label,
}: {
  value: number | undefined
  onChange: (value: number | undefined) => void
  label: string
}) {
  return (
    <input
      type="number"
      inputMode="decimal"
      min={0}
      step="any"
      aria-label={label}
      value={value ?? ''}
      onChange={(e) => {
        const n = parseFloat(e.target.value)
        onChange(Number.isFinite(n) && n >= 0 ? n : undefined)
      }}
      className="w-24 rounded-md border border-ink/15 bg-paper px-2 py-1 text-right tabular-nums text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
    />
  )
}

export function BoqWorksheet({
  lines,
  totals,
  extras,
  canEdit,
  onChangeLine,
}: {
  lines: AnalyzeBlueprintBoqItem[]
  totals: BoqTotals
  extras: AnalysisExtras
  canEdit: boolean
  onChangeLine: (index: number, patch: Partial<AnalyzeBlueprintBoqItem>) => void
}) {
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const currency = extras.currency

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const all = groupByCategory(lines)
    if (!q) return all
    return all
      .map((g) => ({
        ...g,
        lines: g.lines.filter(
          ({ line }) =>
            g.category.toLowerCase().includes(q) ||
            (line.item ?? '').toLowerCase().includes(q) ||
            (line.notes ?? '').toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.lines.length > 0)
  }, [lines, query])

  if (lines.length === 0) {
    return <p className="p-6 text-sm text-ink/60">No BOQ lines were generated for this drawing.</p>
  }

  const toggle = (category: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(category)) next.delete(category)
      else next.add(category)
      return next
    })

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 p-4">
        <label className="relative w-full max-w-xs">
          <span className="sr-only">Search BOQ lines</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search items or categories"
            className="w-full rounded-full border border-ink/15 bg-paper py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink/40 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
        </label>
        <p className="text-xs text-ink/60">
          {lines.length} lines · {groupByCategory(lines).length} categories
          {canEdit ? ' · quantities and rates are editable' : ' · view only'}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-paper text-left text-xs uppercase tracking-[0.08em] text-ink/55">
            <tr className="border-b border-ink/10">
              <th scope="col" className={`${cell} w-12`}>#</th>
              <th scope="col" className={cell}>Description</th>
              <th scope="col" className={`${cell} text-right`}>Qty</th>
              <th scope="col" className={cell}>Unit</th>
              <th scope="col" className={`${cell} text-right`}>Rate</th>
              <th scope="col" className={`${cell} text-right`}>Amount</th>
            </tr>
          </thead>
          {groups.map((group) => {
            const isCollapsed = collapsed.has(group.category)
            const share = totals.subtotal > 0 ? (group.subtotal / totals.subtotal) * 100 : 0
            return (
              <tbody key={group.category} className="border-b border-ink/10">
                <tr className="bg-ink/[0.03]">
                  <th scope="rowgroup" colSpan={5} className={`${cell} text-left`}>
                    <button
                      type="button"
                      onClick={() => toggle(group.category)}
                      aria-expanded={!isCollapsed}
                      className="inline-flex items-center gap-2 font-semibold text-ink"
                    >
                      <ChevronDown className={`h-4 w-4 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} aria-hidden />
                      {group.category}
                      <span className="font-normal text-ink/55">
                        {group.lines.length} {group.lines.length === 1 ? 'line' : 'lines'} · {share.toFixed(1)}%
                      </span>
                    </button>
                  </th>
                  <td className={`${numCell} font-semibold text-ink`}>{formatMoney(group.subtotal, currency)}</td>
                </tr>
                {!isCollapsed &&
                  group.lines.map(({ line, index }) => (
                    <tr key={index} className="border-t border-ink/5 hover:bg-accent/[0.04]">
                      <td className={`${cell} text-ink/50 tabular-nums`}>{line.sno ?? index + 1}</td>
                      <td className={cell}>
                        <div className="text-ink">{line.item || 'Unnamed item'}</div>
                        {line.notes && <div className="mt-0.5 text-xs text-ink/55">{line.notes}</div>}
                      </td>
                      <td className={numCell}>
                        {canEdit ? (
                          <NumberInput
                            label={`Quantity for ${line.item ?? `line ${index + 1}`}`}
                            value={line.quantity}
                            onChange={(quantity) => onChangeLine(index, { quantity })}
                          />
                        ) : (
                          formatNumber(line.quantity)
                        )}
                      </td>
                      <td className={`${cell} text-ink/70`}>{line.unit ?? ''}</td>
                      <td className={numCell}>
                        {canEdit ? (
                          <NumberInput
                            label={`Rate for ${line.item ?? `line ${index + 1}`}`}
                            value={line.rate}
                            onChange={(rate) => onChangeLine(index, { rate })}
                          />
                        ) : (
                          formatNumber(line.rate)
                        )}
                      </td>
                      <td className={`${numCell} text-ink`}>{formatMoney(lineAmount(line), currency)}</td>
                    </tr>
                  ))}
              </tbody>
            )
          })}
          <tfoot className="text-sm">
            <tr>
              <th scope="row" colSpan={5} className={`${cell} text-right font-normal text-ink/70`}>Subtotal</th>
              <td className={numCell}>{formatMoney(totals.subtotal, currency)}</td>
            </tr>
            <tr>
              <th scope="row" colSpan={5} className={`${cell} text-right font-normal text-ink/55`}>
                of which material / labour ({Math.round(extras.labourShare * 100)}% labour)
              </th>
              <td className={`${numCell} text-ink/55`}>
                {formatMoney(totals.materialSubtotal, currency)} / {formatMoney(totals.labourSubtotal, currency)}
              </td>
            </tr>
            <tr>
              <th scope="row" colSpan={5} className={`${cell} text-right font-normal text-ink/70`}>GST ({extras.gstPct}%)</th>
              <td className={numCell}>{formatMoney(totals.gstAmount, currency)}</td>
            </tr>
            <tr className="border-t-2 border-ink/20">
              <th scope="row" colSpan={5} className={`${cell} text-right font-semibold text-ink`}>Grand total</th>
              <td className={`${numCell} font-display text-lg font-semibold text-ink`}>{formatMoney(totals.grandTotal, currency)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

/* ── Room schedule ──────────────────────────────────────────────────────── */

const CONFIDENCE_CHIP: Record<string, { label: string; className: string }> = {
  high: { label: 'High', className: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' },
  review: { label: 'Review', className: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' },
  low: { label: 'Verify', className: 'bg-rose-500/15 text-rose-800 dark:text-rose-300' },
  unknown: { label: '—', className: 'bg-ink/5 text-ink/60' },
}

const SOURCE_LABEL: Record<string, string> = {
  dxf_polygon: 'CAD geometry',
  vision_ai: 'AI vision',
  ocr_inline: 'Drawing text',
  text_extraction: 'Drawing text',
  text_dimensions_mm: 'Dimensions',
  area_statement: 'Area statement',
}

export function RoomSchedule({ rooms, unit }: { rooms: AnalyzeBlueprintRoom[]; unit: string }) {
  const [sortByArea, setSortByArea] = useState(true)
  const sorted = useMemo(
    () => (sortByArea ? [...rooms].sort((a, b) => (b.area ?? 0) - (a.area ?? 0)) : rooms),
    [rooms, sortByArea],
  )
  const total = rooms.reduce((sum, r) => sum + (r.area ?? 0), 0)
  const needsReview = rooms.filter((r) => ['review', 'low'].includes(confidenceLevel(r.confidence))).length

  if (rooms.length === 0) {
    return <p className="p-6 text-sm text-ink/60">No rooms were detected. Try a clearer scan or a DXF file.</p>
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 p-4 text-sm">
        <p className="text-ink/70">
          {rooms.length} rooms
          {needsReview > 0 && (
            <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
              {needsReview} to verify
            </span>
          )}
        </p>
        <button
          type="button"
          onClick={() => setSortByArea((v) => !v)}
          className="text-xs text-ink/60 underline-offset-2 hover:text-ink hover:underline"
        >
          {sortByArea ? 'Show drawing order' : 'Sort by area'}
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.08em] text-ink/55">
            <tr className="border-b border-ink/10">
              <th scope="col" className={cell}>Room</th>
              <th scope="col" className={`${cell} text-right`}>Area ({unit})</th>
              <th scope="col" className={`${cell} text-right`}>Share</th>
              <th scope="col" className={cell}>Confidence</th>
              <th scope="col" className={cell}>Found via</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((room, i) => {
              const level = confidenceLevel(room.confidence)
              const chip = CONFIDENCE_CHIP[level]
              return (
                <tr key={`${room.name}-${i}`} className="border-t border-ink/5 hover:bg-accent/[0.04]">
                  <td className={cell}>
                    <div className="text-ink">{room.name || `Room ${i + 1}`}</div>
                    {room.notes && <div className="mt-0.5 text-xs text-ink/55">{room.notes}</div>}
                  </td>
                  <td className={numCell}>{formatNumber(room.area, 1)}</td>
                  <td className={`${numCell} text-ink/60`}>
                    {total > 0 && room.area ? `${((room.area / total) * 100).toFixed(1)}%` : '—'}
                  </td>
                  <td className={cell}>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${chip.className}`}
                      title={typeof room.confidence === 'number' ? `${Math.round(room.confidence * 100)}%` : undefined}
                    >
                      {chip.label}
                      {typeof room.confidence === 'number' && ` · ${Math.round(room.confidence * 100)}%`}
                    </span>
                  </td>
                  <td className={`${cell} text-ink/65`}>{(room.source && SOURCE_LABEL[room.source]) || room.source || '—'}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-ink/20 font-semibold text-ink">
              <th scope="row" className={`${cell} text-left`}>Total</th>
              <td className={numCell}>{formatNumber(total, 1)}</td>
              <td className={numCell} colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

/* ── Materials ──────────────────────────────────────────────────────────── */

export function MaterialsList({ materials }: { materials: Record<string, number> }) {
  const entries = Object.entries(materials)
  if (entries.length === 0) {
    return <p className="p-6 text-sm text-ink/60">No material estimate is available for this drawing.</p>
  }
  return (
    <div className="p-4">
      <p className="mb-3 text-xs text-ink/60">Rule-of-thumb quantities from total built-up area. Use for early ordering only.</p>
      <dl className="grid gap-px overflow-hidden rounded-xl border border-ink/10 bg-ink/10 sm:grid-cols-2">
        {entries.map(([name, qty]) => (
          <div key={name} className="flex items-baseline justify-between bg-paper/90 px-4 py-3">
            <dt className="text-sm text-ink/75">{name}</dt>
            <dd className="font-medium tabular-nums text-ink">{formatNumber(qty, 0)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/* ── Cost breakdown ─────────────────────────────────────────────────────── */

export function CostBreakdown({
  lines,
  totals,
  currency,
}: {
  lines: AnalyzeBlueprintBoqItem[]
  totals: BoqTotals
  currency: string
}) {
  const groups = groupByCategory(lines).sort((a, b) => b.subtotal - a.subtotal)
  if (groups.length === 0 || totals.subtotal <= 0) return null
  const top = groups.slice(0, 7)
  const rest = groups.slice(7).reduce((s, g) => s + g.subtotal, 0)
  const rows = rest > 0 ? [...top, { category: 'Other', subtotal: rest, lines: [] }] : top

  return (
    <section aria-labelledby="cost-breakdown-title" className="rounded-2xl border border-ink/10 bg-paper/80 p-5">
      <h2 id="cost-breakdown-title" className="text-sm font-semibold uppercase tracking-[0.12em] text-ink/60">
        Cost by category
      </h2>
      <ul className="mt-4 space-y-3">
        {rows.map((g) => {
          const pct = (g.subtotal / totals.subtotal) * 100
          return (
            <li key={g.category}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate text-ink">{g.category}</span>
                <span className="shrink-0 tabular-nums text-ink/70">
                  {formatMoney(g.subtotal, currency)} <span className="text-ink/45">· {pct.toFixed(0)}%</span>
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink/10" aria-hidden>
                <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(pct, 1)}%` }} />
              </div>
            </li>
          )
        })}
      </ul>
      <p className="mt-4 text-xs text-ink/55">Before GST. Percentages of the {formatMoney(totals.subtotal, currency)} subtotal.</p>
    </section>
  )
}
