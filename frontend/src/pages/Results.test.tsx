import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Results from '@/pages/Results'
import { useAnalysisStore } from '@/stores/useAnalysisStore'

// jsdom has no WebGL context; the real component renders a three.js canvas
// purely for decoration, which is irrelevant to what this test verifies.
vi.mock('@/components/Blueprint3DBackground', () => ({
  default: () => null,
}))

describe('Results', () => {
  beforeEach(() => {
    useAnalysisStore.getState().reset()
  })

  it('shows empty state when no results exist', () => {
    render(
      <MemoryRouter>
        <Results />
      </MemoryRouter>,
    )

    expect(screen.getByText(/no results yet/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /go to upload/i })).toBeInTheDocument()
  })
})
