import { Link, NavLink } from 'react-router-dom'
import { SignInButton, SignedIn, SignedOut } from '@clerk/clerk-react'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/hooks/useTheme'
import logo from '@/assets/logo.png'

export type Room = 'product' | 'contact' | null

type Props = {
  /** On the homepage, Product and Contact open rooms over the 3D world. */
  room?: Room
  setRoom?: (r: Room) => void
}

function Wave({ active }: { active: boolean }) {
  return (
    <svg className={`world-pill__wave${active ? ' is-active' : ''}`} viewBox="0 0 60 12" aria-hidden="true">
      <path d="M0 6 C 10 0, 20 12, 30 6 S 50 0, 60 6" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}

/**
 * The floating chrome shared by the homepage and the public pages: brand on
 * the left; theme, account and a glass pill menu on the right.
 */
export default function SiteChrome({ room = null, setRoom }: Props) {
  const { isDark, toggleTheme } = useTheme()
  const rooms = Boolean(setRoom)

  const roomButton = (id: Exclude<Room, null>, label: string) => (
    <button type="button" aria-expanded={room === id} onClick={() => setRoom?.(room === id ? null : id)}>
      {room === id ? 'Close ✕' : label}
    </button>
  )
  const pillLink = (to: string, label: string) => (
    <NavLink to={to} className={({ isActive }) => (isActive ? 'is-current' : undefined)}>
      {label}
    </NavLink>
  )

  return (
    <header className="world-chrome">
      <Link to="/" className="world-brand" aria-label="ArchVision home" onClick={() => setRoom?.(null)}>
        <img src={logo} alt="" />
        <span>ArchVision</span>
      </Link>
      <div className="world-chrome__right">
        <button
          type="button"
          className="world-glass world-round"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {isDark ? <Sun size={15} strokeWidth={1.5} /> : <Moon size={15} strokeWidth={1.5} />}
        </button>
        <SignedOut>
          <SignInButton mode="redirect">
            <button type="button" className="world-glass world-chip">
              Sign in
            </button>
          </SignInButton>
        </SignedOut>
        <SignedIn>
          <Link to="/dashboard" className="world-glass world-chip">
            Dashboard
          </Link>
        </SignedIn>
        <nav className="world-glass world-pill" aria-label="Site">
          {rooms ? roomButton('product', 'Product') : pillLink('/#product', 'Product')}
          <Wave active={room !== null} />
          {pillLink('/teams', 'Teams')}
          <Wave active={room !== null} />
          {rooms ? roomButton('contact', 'Contact') : pillLink('/contact', 'Contact')}
        </nav>
      </div>
    </header>
  )
}
