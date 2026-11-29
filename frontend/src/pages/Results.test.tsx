import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Results from '@/pages/Results'
import { useAnalysisStore } from '@/stores/useAnalysisStore'
import type { AnalyzeBlueprintResponse } from '@/types/analysis'

// jsdom has no WebGL context; the real component renders a three.js canvas
// purely for decoration, which is irrelevant to what this test verifies.
vi.mock('@/components/Blueprint3DBackground', () => ({
  default: () => null,
}))

const orgState = vi.hoisted(() => ({ canEdit: true }))
vi.mock('@/hooks/useCurrentOrganization', () => ({
  useCurrentOrganization: () => ({
    organization: { id: 'o1', name: 'Acme Builders', role: orgState.canEdit ? 'admin' : 'viewer' },
    loading: false,
    error: null,
    canEdit: orgState.canEdit,
    canManage: orgState.canEdit,
  }),
}))

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), updateBoq: vi.fn(), list: vi.fn() }))
vi.mock('@/lib/api', () => ({
  API_BASE_URL: '/api/v1',
  getClerkToken: async () => 'token',
  blueprintFilesApi: apiMocks,
}))

const savedFile: AnalyzeBlueprintResponse = {
  rooms: [
    { name: 'Living Room', area: 240, unit: 'sq ft', confidence: 0.93, source: 'dxf_polygon' },
    { name: 'Store', area: 40, unit: 'sq ft', confidence: 0.6, source: 'vision_ai' },
  ],
  totals: { total_area: 280, unit: 'sq ft', room_count: 2 },
  boq: [
    { sno: '1', item: 'Vitrified tile flooring', quantity: 280, unit: 'sq ft', rate: 100, amount: 28000, category: 'Flooring' },
    { sno: '2', item: 'Interior emulsion paint', quantity: 900, unit: 'sq ft', rate: 20, amount: 18000, category: 'Finishes' },
  ],
  raw: { gst_breakdown: { gst_pct: 18, currency: 'INR' }, extraction_quality: { level: 'low', score: 0.4 } },
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/results/:fileId?" element={<Results />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Results', () => {
  beforeEach(() => {
    useAnalysisStore.getState().reset()
    orgState.canEdit = true
    apiMocks.get.mockReset()
    apiMocks.updateBoq.mockReset()
  })

  // vitest runs without globals here, so Testing Library can't auto-unmount.
  afterEach(() => cleanup())

  it('with no analysis open, lists recent analyses to open', async () => {
    apiMocks.list.mockResolvedValue([
      { id: 'f1', filename: 'tower-a.pdf', status: 'completed', created_at: '2026-11-20T10:00:00Z', room_count: 6 },
    ])
    renderAt('/results')

    expect(screen.getByRole('heading', { name: /open an analysis/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /new analysis/i })).toHaveAttribute('href', '/upload')
    expect(await screen.findByRole('link', { name: /tower-a\.pdf/i })).toHaveAttribute('href', '/results/f1')
  })

  it('with nothing analyzed yet, says so', async () => {
    apiMocks.list.mockResolvedValue([])
    renderAt('/results')

    expect(await screen.findByText(/no analyses yet/i)).toBeInTheDocument()
  })

  it("loads the opened file's saved analysis, not the last cached upload", async () => {
    // A different drawing is cached from the last upload in this browser.
    useAnalysisStore.getState().setResult('other.pdf', {
      boq: [{ item: 'CACHED ITEM FROM ANOTHER FILE', quantity: 1, rate: 1, category: 'Other' }],
    })
    apiMocks.get.mockResolvedValue({ filename: 'tower-a.pdf', project_id: 'p1', analysis_result: savedFile })

    renderAt('/results/file-123')

    expect(await screen.findByRole('heading', { name: 'tower-a.pdf' })).toBeInTheDocument()
    expect(apiMocks.get).toHaveBeenCalledWith('file-123')
    expect(screen.getByText('Vitrified tile flooring')).toBeInTheDocument()
    expect(screen.queryByText('CACHED ITEM FROM ANOTHER FILE')).not.toBeInTheDocument()
    // GST 18% on 46,000 → grand total 54,280
    const grandTotalRow = screen.getByRole('row', { name: /grand total/i })
    expect(within(grandTotalRow).getByText(/54,280/)).toBeInTheDocument()
    expect(screen.getByText(/low-confidence extraction/i)).toBeInTheDocument()
  })

  it('recalculates totals when a rate is edited and saves the edit', async () => {
    apiMocks.get.mockResolvedValue({ filename: 'tower-a.pdf', analysis_result: savedFile })
    apiMocks.updateBoq.mockResolvedValue({ filename: 'tower-a.pdf', analysis_result: savedFile })

    renderAt('/results/file-123')
    const rate = await screen.findByLabelText('Rate for Vitrified tile flooring')
    fireEvent.change(rate, { target: { value: '150' } })

    // 280×150 + 18,000 = 60,000 → +18% GST = 70,800
    const grandTotalRow = screen.getByRole('row', { name: /grand total/i })
    expect(within(grandTotalRow).getByText(/70,800/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
    expect(await screen.findByText(/changes saved/i)).toBeInTheDocument()
    const [, savedLines, savedTotals] = apiMocks.updateBoq.mock.calls[0]
    expect(savedLines[0]).toMatchObject({ rate: 150, amount: 42000 })
    expect(savedTotals).toMatchObject({ boq_total: 70800 })
  })

  it('is read-only for viewers', async () => {
    orgState.canEdit = false
    apiMocks.get.mockResolvedValue({ filename: 'tower-a.pdf', analysis_result: savedFile })

    renderAt('/results/file-123')

    expect(await screen.findByText('Vitrified tile flooring')).toBeInTheDocument()
    expect(screen.queryByLabelText('Rate for Vitrified tile flooring')).not.toBeInTheDocument()
    expect(screen.getByText(/view-only access/i)).toBeInTheDocument()
  })

  it('explains when the analysis belongs to another organization', async () => {
    apiMocks.get.mockRejectedValue(new Error('API error: 403 - Access denied to this file'))

    renderAt('/results/file-123')

    expect(await screen.findByText(/switch workspace/i)).toBeInTheDocument()
  })
})
