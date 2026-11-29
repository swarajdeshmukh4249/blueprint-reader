import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Home from '@/pages/Home'

// jsdom has no WebGL context; the 3D world is irrelevant to what this test verifies.
vi.mock('@/world/WorldScene', () => ({
  default: () => null,
}))

vi.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ isDark: true, toggleTheme: () => {} }),
}))

// The page renders Clerk's signed-in / signed-out switches; show the signed-out state.
vi.mock('@clerk/clerk-react', () => ({
  SignedIn: () => null,
  SignedOut: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SignInButton: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

const renderHome = () =>
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  )

describe('Home', () => {
  afterEach(() => cleanup())

  it('renders the hero headline and the start CTA', () => {
    renderHome()
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(/i am not joking, tanvi/i)
    expect(screen.getByRole('link', { name: /start analyzing/i })).toHaveAttribute('href', '/upload')
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
  })

  it('opens the product room and steps through capabilities', () => {
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Product' }))
    expect(screen.getByRole('dialog', { name: 'Product' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Quantity takeoff' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /next capability/i }))
    expect(screen.getByText(/2\. BOQ & estimates/)).toBeInTheDocument()
  })

  it('opens the contact room from the pill', () => {
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Contact' }))
    expect(screen.getByRole('dialog', { name: 'Contact' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /start a project/i })).toHaveAttribute('href', '/upload')
  })
})
