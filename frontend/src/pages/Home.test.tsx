import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Home from '@/pages/Home'

// jsdom has no WebGL context; the 3D story scene is irrelevant to what this test verifies.
vi.mock('@/story/StoryScene', () => ({
  default: () => null,
}))

describe('Home', () => {
  afterEach(() => cleanup())

  it('renders the hero headline and primary CTA', () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(/every drawing already/i)
    expect(screen.getAllByRole('link', { name: /start analyzing/i })[0]).toHaveAttribute('href', '/upload')
  })

  it('shows the chapter ruler for keyboard and mouse navigation', () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    )

    expect(screen.getByRole('navigation', { name: /story chapters/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /jump to estimate/i })).toBeInTheDocument()
  })
})
