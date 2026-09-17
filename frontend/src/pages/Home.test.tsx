import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import Home from '@/pages/Home'

// jsdom has no WebGL context; the real component renders a three.js canvas
// purely for decoration, which is irrelevant to what this test verifies.
vi.mock('@/components/ArchVision3D', () => ({
  default: () => null,
}))

describe('Home', () => {
  it('renders hero headline and primary CTA', () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    )

    expect(screen.getByText('Vision')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /start analyzing/i })).toHaveAttribute('href', '/upload')
  })
})
