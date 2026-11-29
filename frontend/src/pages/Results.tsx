import { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, useNavigate, useParams } from 'react-router-dom'
import {
  Calculator,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  MessageSquare,
  Package,
  Ruler,
  Save,
  Undo2,
  Upload as UploadIcon,
} from 'lucide-react'
import Container from '@/components/Container'
import PageHeader from '@/components/studio/PageHeader'
import {
  BoqWorksheet,
  CostBreakdown,
  KpiStrip,
  MaterialsList,
  QualityBanner,
  RoomSchedule,
} from '@/components/results/ResultsPanels'
import { useAnalysisStore } from '@/stores/useAnalysisStore'
import { useNavigationStore } from '@/stores/useNavigationStore'
import { useCurrentOrganization } from '@/hooks/useCurrentOrganization'
import { API_BASE_URL, blueprintFilesApi, getClerkToken } from '@/lib/api'
import {
  type ExportFormat,
  computeTotals,
  exportBoq,
  formatMoney,
  formatNumber,
  lineAmount,
  readExtras,
  toAnalysisResult,
  withAmounts,
} from '@/lib/boq'
import type { AnalyzeBlueprintBoqItem, AnalyzeBlueprintResponse, AnalyzeBlueprintRoom } from '@/types/analysis'

type Tab = 'boq' | 'rooms' | 'materials'

type Comment = {
  id: string
  user_id: string
  user_name: string
  content: string
  created_at: string
}

type LoadedFile = {
  result: AnalyzeBlueprintResponse
  filename: string
  analyzedAt?: string
  projectId?: string
}

function roomsCsv(rooms: AnalyzeBlueprintRoom[]) {
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const rows = [['Room', 'Area', 'Unit', 'Confidence', 'Source', 'Notes']]
  for (const r of rooms) {
    rows.push([
      r.name ?? '',
      r.area != null ? String(r.area) : '',
      r.unit ?? '',
      typeof r.confidence === 'number' ? `${Math.round(r.confidence * 100)}%` : '',
      r.source ?? '',
      r.notes ?? '',
    ])
  }
  return rows.map((row) => row.map(escape).join(',')).join('\n')
}

function downloadText(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function fileSlug(name?: string) {
  return (name || 'boq').replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'boq'
}

function loadErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  if (message.includes('403')) {
    return "You don't have access to this analysis. It may belong to another organization: switch workspace in the top bar."
  }
  if (message.includes('404')) return 'This analysis no longer exists.'
  return 'Could not load this analysis. Check your connection and try again.'
}

type RecentFile = { id: string; filename: string; status: string; created_at: string; room_count?: number }

/** Shown when no analysis is open: the workspace's latest drawings, one click from their results. */
function RecentAnalyses() {
  const [files, setFiles] = useState<RecentFile[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setFailed(false)
    // Right after a page load the session token can still be on its way, so retry briefly before giving up.
    const load = async () => {
      for (let tries = 0; tries < 3; tries++) {
        try {
          const rows = await blueprintFilesApi.list(undefined, 8)
          if (!cancelled) setFiles(Array.isArray(rows) ? rows : [])
          return
        } catch {
          await new Promise((r) => setTimeout(r, 700))
        }
      }
      if (!cancelled) setFailed(true)
    }
    load()
    return () => {
      cancelled = true
    }
  }, [attempt])

  if (failed) {
    return (
      <div className="studio-panel p-10 text-center">
        <p className="font-display text-2xl uppercase">Couldn't load your analyses</p>
        <p className="mt-2 text-sm text-ink/60">Check your connection, then try again.</p>
        <button type="button" onClick={() => setAttempt((a) => a + 1)} className="studio-btn studio-btn--ghost mt-6">
          Try again
        </button>
      </div>
    )
  }
  if (files === null) {
    return <div className="studio-panel h-40 animate-pulse" aria-label="Loading recent analyses" />
  }
  if (files.length === 0) {
    return (
      <div className="studio-panel p-10 text-center">
        <p className="font-display text-2xl uppercase">No analyses yet</p>
        <p className="mt-2 text-sm text-ink/60">Upload a drawing to generate a room schedule, a 3D model and a priced BOQ.</p>
      </div>
    )
  }
  return (
    <ul className="studio-panel divide-y divide-ink/10 overflow-hidden">
      {files.map((f) => (
        <li key={f.id}>
          <NavLink
            to={`/results/${f.id}`}
            className="flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-ink/[0.03]"
          >
            <span className="min-w-0">
              <span className="block truncate font-medium">{f.filename}</span>
              <span className="text-xs text-ink/50">
                {new Date(f.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                {f.room_count ? ` · ${f.room_count} rooms` : ''}
              </span>
            </span>
            <span className="studio-kicker shrink-0 !text-[10px]">{f.status} →</span>
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

export default function Results() {
  const { fileId } = useParams<{ fileId?: string }>()
  const navigate = useNavigate()

  const storeFilename = useAnalysisStore((s) => s.filename)
  const storeResult = useAnalysisStore((s) => s.result)
  const { setCurrentAnalysis } = useNavigationStore()
  const { organization, canEdit } = useCurrentOrganization()

  // ── Load the analysis for this URL ─────────────────────────────────────
  // With a fileId, always load that file's saved analysis (never the last
  // upload cached in the browser, which could be a different drawing).
  const [loaded, setLoaded] = useState<LoadedFile | null>(null)
  const [loading, setLoading] = useState(Boolean(fileId))
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!fileId) {
      setLoaded(null)
      setLoading(false)
      setLoadError(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    blueprintFilesApi
      .get(fileId)
      .then((file: { filename: string; analyzed_at?: string; project_id?: string; analysis_result?: unknown }) => {
        if (cancelled) return
        const result = toAnalysisResult(file.analysis_result)
        if (!result) {
          setLoadError('This file has not been analyzed yet.')
          return
        }
        setLoaded({
          result,
          filename: file.filename,
          analyzedAt: file.analyzed_at,
          projectId: file.project_id ?? undefined,
        })
        setCurrentAnalysis({
          fileId,
          projectId: file.project_id ?? undefined,
          fileName: file.filename,
          originPath: `/results/${fileId}`,
        })
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(loadErrorMessage(e))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [fileId, setCurrentAnalysis])

  const result = fileId ? loaded?.result : storeResult
  const filename = fileId ? loaded?.filename : storeFilename
  const extras = useMemo(() => readExtras(result), [result])

  // ── Editable BOQ ───────────────────────────────────────────────────────
  const [lines, setLines] = useState<AnalyzeBlueprintBoqItem[]>([])
  const [dirty, setDirty] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    setLines(withAmounts(result?.boq ?? []))
    setDirty(false)
    setSaveState('idle')
  }, [result])

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const area = result?.totals?.total_area
  const areaUnit = result?.totals?.unit || 'sq ft'
  const totals = useMemo(
    () => computeTotals(lines, { gstPct: extras.gstPct, labourShare: extras.labourShare, area }),
    [lines, extras.gstPct, extras.labourShare, area],
  )

  const onChangeLine = useCallback((index: number, patch: Partial<AnalyzeBlueprintBoqItem>) => {
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== index) return line
        const next = { ...line, ...patch }
        return { ...next, amount: lineAmount(next) }
      }),
    )
    setDirty(true)
    setSaveState('idle')
  }, [])

  const discardEdits = () => {
    setLines(withAmounts(result?.boq ?? []))
    setDirty(false)
    setSaveState('idle')
  }

  const saveEdits = async () => {
    if (!fileId) return
    setSaveState('saving')
    setSaveError(null)
    try {
      const file = await blueprintFilesApi.updateBoq(fileId, lines, {
        boq_total: totals.grandTotal,
        cost_per_sqft: totals.costPerSqft,
      })
      const saved = toAnalysisResult(file.analysis_result)
      if (saved && loaded) setLoaded({ ...loaded, result: saved })
      setDirty(false)
      setSaveState('saved')
    } catch (e) {
      setSaveState('error')
      const message = e instanceof Error ? e.message : ''
      setSaveError(
        message.includes('403')
          ? 'Your role is view-only in this organization.'
          : 'Could not save changes. Try again.',
      )
    }
  }

  // ── Export ─────────────────────────────────────────────────────────────
  const [exportOpen, setExportOpen] = useState(false)
  const [exporting, setExporting] = useState<ExportFormat | 'rooms' | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)

  const runExport = async (format: ExportFormat | 'rooms') => {
    setExportOpen(false)
    setExportError(null)
    if (format === 'rooms') {
      downloadText(`${fileSlug(filename)}-rooms.csv`, roomsCsv(result?.rooms ?? []), 'text/csv')
      return
    }
    setExporting(format)
    try {
      await exportBoq(format, lines, totals, {
        companyName: organization?.name || 'ArchVision',
        letterhead: [filename, extras.ratesBasis].filter(Boolean).join(' · '),
        filename: `${fileSlug(filename)}-boq`,
      })
    } catch (e) {
      setExportError(e instanceof Error && e.message.includes('openpyxl')
        ? 'Excel export is not available on the server yet. Try PDF or CSV.'
        : 'Export failed. Try again.')
    } finally {
      setExporting(null)
    }
  }

  // ── Comments ───────────────────────────────────────────────────────────
  const [comments, setComments] = useState<Comment[]>([])
  const [newComment, setNewComment] = useState('')
  const [postingComment, setPostingComment] = useState(false)

  useEffect(() => {
    if (!fileId) return
    let cancelled = false
    ;(async () => {
      try {
        const token = await getClerkToken()
        const res = await fetch(`${API_BASE_URL}/analysis/analysis-jobs/${fileId}/comments`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (res.ok && !cancelled) setComments(await res.json())
      } catch {
        // comments are optional; the rest of the page still works
      }
    })()
    return () => {
      cancelled = true
    }
  }, [fileId])

  const addComment = async () => {
    if (!newComment.trim() || !fileId) return
    setPostingComment(true)
    try {
      const token = await getClerkToken()
      const res = await fetch(`${API_BASE_URL}/analysis/analysis-jobs/${fileId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ content: newComment }),
      })
      if (res.ok) {
        const created = await res.json()
        setComments((prev) => [...prev, created])
        setNewComment('')
      }
    } finally {
      setPostingComment(false)
    }
  }

  const rooms = result?.rooms ?? []
  const [tab, setTab] = useState<Tab>('boq')
  useEffect(() => {
    setTab((result?.boq?.length ?? 0) > 0 ? 'boq' : 'rooms')
  }, [result])

  // ── States ─────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <Container className="py-24">
        <div className="flex items-center justify-center gap-3 text-sm text-ink/60" role="status">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-ink/15 border-t-accent" />
          Loading analysis…
        </div>
      </Container>
    )
  }

  if (loadError) {
    return (
      <Container className="py-16">
        <div className="mx-auto max-w-lg rounded-2xl border border-ink/10 bg-paper/80 p-8 text-center">
          <h1 className="font-display text-2xl tracking-tight">Can't open this analysis</h1>
          <p className="mt-3 text-sm text-ink/70">{loadError}</p>
          <NavLink
            to="/dashboard"
            className="mt-6 inline-flex rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-ink/90"
          >
            Back to dashboard
          </NavLink>
        </div>
      </Container>
    )
  }

  if (!result) {
    return (
      <Container className="py-10 lg:py-12">
        <PageHeader
          kicker="Results"
          title="Open an analysis"
          description="Pick a recent drawing to see its worksheet, rooms and 3D model, or analyze a new one."
          actions={
            <NavLink to="/upload" className="studio-btn studio-btn--primary">
              New analysis
            </NavLink>
          }
        />
        <RecentAnalyses />
      </Container>
    )
  }

  const currency = extras.currency
  const editable = canEdit && Boolean(fileId)
  const tabs: { id: Tab; label: string; icon: typeof Calculator; count?: number }[] = [
    { id: 'boq', label: 'Bill of Quantities', icon: Calculator, count: lines.length },
    { id: 'rooms', label: 'Room schedule', icon: FileText, count: rooms.length },
    { id: 'materials', label: 'Materials', icon: Package },
  ]

  return (
    <div className="pb-20">
      {/* Breadcrumb + context */}
      <div className="border-b border-ink/10 bg-paper/70 backdrop-blur-xl">
        <Container className="flex max-w-7xl flex-wrap items-center gap-2 py-3 text-sm text-ink/60">
          <button onClick={() => navigate('/dashboard')} className="inline-flex items-center gap-1.5 hover:text-ink">
            <LayoutDashboard className="h-3.5 w-3.5" aria-hidden />
            Dashboard
          </button>
          {loaded?.projectId && (
            <>
              <span className="text-ink/30">/</span>
              <button onClick={() => navigate(`/project/${loaded.projectId}`)} className="hover:text-ink">
                Project
              </button>
            </>
          )}
          <span className="text-ink/30">/</span>
          <span className="max-w-xs truncate font-medium text-ink">{filename || 'Results'}</span>
          {organization && (
            <span className="ml-auto hidden rounded-full border border-ink/10 px-2.5 py-0.5 text-xs sm:inline">
              {organization.name}
            </span>
          )}
        </Container>
      </div>

      <Container className="max-w-7xl space-y-6 pt-8">
        {/* Header */}
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs tracking-[0.22em] text-ink/55">TAKEOFF RESULTS</p>
            <h1 className="mt-1 truncate font-display text-3xl tracking-tight md:text-4xl" title={filename}>
              {filename || 'Latest analysis'}
            </h1>
            <p className="mt-1 text-sm text-ink/60">
              {[
                extras.buildingType,
                loaded?.analyzedAt && `Analyzed ${new Date(loaded.analyzedAt).toLocaleString()}`,
                extras.boqEdited?.by && `Edited by ${extras.boqEdited.by}`,
              ]
                .filter(Boolean)
                .join(' · ') || 'Review quantities, adjust rates, then export.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {fileId && (
              <button
                type="button"
                onClick={() => navigate(`/scale-calibration?file=${fileId}${loaded?.projectId ? `&project=${loaded.projectId}` : ''}`)}
                className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-paper px-4 py-2 text-sm text-ink/80 hover:text-ink"
              >
                <Ruler className="h-4 w-4" aria-hidden />
                Calibrate scale
              </button>
            )}

            {dirty && (
              <>
                <button
                  type="button"
                  onClick={discardEdits}
                  className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-paper px-4 py-2 text-sm text-ink/80 hover:text-ink"
                >
                  <Undo2 className="h-4 w-4" aria-hidden />
                  Discard
                </button>
                <button
                  type="button"
                  onClick={saveEdits}
                  disabled={saveState === 'saving'}
                  className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-medium text-paper hover:bg-accent/90 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" aria-hidden />
                  {saveState === 'saving' ? 'Saving…' : 'Save changes'}
                </button>
              </>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setExportOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={exportOpen}
                disabled={exporting !== null}
                className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/90 disabled:opacity-60"
              >
                <Download className="h-4 w-4" aria-hidden />
                {exporting ? 'Exporting…' : 'Export'}
                <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              </button>
              {exportOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-30 mt-2 w-60 overflow-hidden rounded-xl border border-ink/10 bg-paper py-1 text-sm shadow-lg"
                >
                  {[
                    { id: 'xlsx' as const, label: 'BOQ · Excel (.xlsx)', icon: FileSpreadsheet, disabled: lines.length === 0 },
                    { id: 'pdf' as const, label: 'BOQ · PDF', icon: FileText, disabled: lines.length === 0 },
                    { id: 'csv' as const, label: 'BOQ · CSV', icon: FileText, disabled: lines.length === 0 },
                    { id: 'rooms' as const, label: 'Room schedule · CSV', icon: FileText, disabled: rooms.length === 0 },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      role="menuitem"
                      type="button"
                      disabled={opt.disabled}
                      onClick={() => runExport(opt.id)}
                      className="flex w-full items-center gap-2 px-4 py-2 text-left text-ink hover:bg-ink/5 disabled:opacity-40"
                    >
                      <opt.icon className="h-4 w-4 text-ink/60" aria-hidden />
                      {opt.label}
                    </button>
                  ))}
                  {dirty && <p className="border-t border-ink/10 px-4 py-2 text-xs text-ink/55">Exports include your unsaved edits.</p>}
                </div>
              )}
            </div>
          </div>
        </header>

        {(saveState === 'saved' || saveError || exportError) && (
          <p
            role="status"
            className={`text-sm ${saveState === 'saved' && !exportError ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}
          >
            {exportError || saveError || 'Changes saved. Everyone in this organization now sees the updated BOQ.'}
          </p>
        )}
        {!fileId && (
          <p className="text-sm text-ink/60">
            This is your most recent upload. Open it from the dashboard to save edits and share it with your team.
          </p>
        )}
        {fileId && !canEdit && (
          <p className="text-sm text-ink/60">You have view-only access in this organization.</p>
        )}

        <QualityBanner extras={extras} />

        <KpiStrip
          items={[
            { label: 'Built-up area', value: `${formatNumber(area, 0)}`, hint: areaUnit },
            { label: 'Rooms', value: String(result.totals?.room_count ?? rooms.length) },
            { label: 'Estimate (incl. GST)', value: formatMoney(lines.length ? totals.grandTotal : result.totals?.boq_total, currency) },
            {
              label: `Cost / ${areaUnit}`,
              value: formatMoney(lines.length ? totals.costPerSqft : result.totals?.cost_per_sqft, currency),
            },
            { label: 'Rate basis', value: extras.ratesBasis ? 'DSR' : '—', hint: extras.ratesBasis },
          ]}
        />

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          {/* Worksheet */}
          <section className="min-w-0 overflow-hidden rounded-2xl border border-ink/10 bg-paper/90">
            <div role="tablist" aria-label="Result views" className="flex gap-1 overflow-x-auto border-b border-ink/10 px-3 pt-3">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  type="button"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                    tab === t.id ? 'border-accent text-ink' : 'border-transparent text-ink/55 hover:text-ink'
                  }`}
                >
                  <t.icon className="h-4 w-4" aria-hidden />
                  {t.label}
                  {typeof t.count === 'number' && (
                    <span className="rounded-full bg-ink/5 px-1.5 text-xs text-ink/60">{t.count}</span>
                  )}
                </button>
              ))}
            </div>
            <div role="tabpanel">
              {tab === 'boq' && (
                <BoqWorksheet
                  lines={lines}
                  totals={totals}
                  extras={extras}
                  canEdit={editable}
                  onChangeLine={onChangeLine}
                />
              )}
              {tab === 'rooms' && <RoomSchedule rooms={rooms} unit={areaUnit} />}
              {tab === 'materials' && <MaterialsList materials={extras.materials} />}
            </div>
          </section>

          {/* Side rail */}
          <aside className="space-y-6">
            <CostBreakdown lines={lines} totals={totals} currency={currency} />

            {extras.scaleCalibration?.status === 'manual_required' && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
                <p className="font-medium text-ink">Scale needs one reference distance</p>
                {extras.scaleCalibration.reason && <p className="mt-1 text-ink/70">{extras.scaleCalibration.reason}</p>}
              </div>
            )}
            {extras.scaleCalibration?.status === 'auto_calibrated' && (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
                <p className="font-medium text-ink">Scale calibrated automatically</p>
                <p className="mt-1 text-ink/70">
                  {extras.scaleCalibration.scale_ratio}
                  {typeof extras.scaleCalibration.mm_per_pixel === 'number' &&
                    ` · ${extras.scaleCalibration.mm_per_pixel.toFixed(3)} mm/px`}
                </p>
              </div>
            )}

            {fileId && (
              <section aria-labelledby="comments-title" className="rounded-2xl border border-ink/10 bg-paper/80 p-5">
                <h2 id="comments-title" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-ink/60">
                  <MessageSquare className="h-4 w-4" aria-hidden />
                  Comments
                </h2>
                <ul className="mt-4 max-h-72 space-y-3 overflow-y-auto">
                  {comments.length === 0 && <li className="text-sm text-ink/55">No comments yet.</li>}
                  {comments.map((c) => (
                    <li key={c.id} className="rounded-lg bg-ink/[0.03] p-3">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-ink">{c.user_name}</span>
                        <time className="text-ink/45" dateTime={c.created_at}>
                          {new Date(c.created_at).toLocaleDateString()}
                        </time>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-ink/80">{c.content}</p>
                    </li>
                  ))}
                </ul>
                <label className="mt-4 block">
                  <span className="sr-only">Add a comment</span>
                  <textarea
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    rows={3}
                    placeholder="Add a note for your team…"
                    className="w-full rounded-xl border border-ink/15 bg-paper px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                  />
                </label>
                <button
                  type="button"
                  onClick={addComment}
                  disabled={!newComment.trim() || postingComment}
                  className="mt-2 w-full rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/90 disabled:opacity-40"
                >
                  {postingComment ? 'Posting…' : 'Post comment'}
                </button>
              </section>
            )}

            <NavLink
              to="/upload"
              className="flex items-center justify-center gap-2 rounded-full border border-ink/15 px-4 py-2.5 text-sm font-medium text-ink hover:bg-ink/5"
            >
              <UploadIcon className="h-4 w-4" aria-hidden />
              Analyze another drawing
            </NavLink>
          </aside>
        </div>
      </Container>
    </div>
  )
}
