import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { OrganizationSwitcher, SignInButton, SignedIn, SignedOut, UserButton } from '@clerk/clerk-react'
import {
  BarChart3,
  Download,
  FileText,
  HelpCircle,
  LayoutGrid,
  Menu,
  Moon,
  Plus,
  Ruler,
  Search,
  Settings,
  Sun,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/utils'
import logo from '@/assets/logo.png'

type Item = { to: string; label: string; icon: LucideIcon }

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Workspace',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutGrid },
      { to: '/enterprise-dashboard', label: 'Analytics', icon: BarChart3 },
      { to: '/exports', label: 'Exports', icon: Download },
    ],
  },
  {
    title: 'Tools',
    items: [
      { to: '/viewer', label: 'File viewer', icon: FileText },
      { to: '/scale-calibration', label: 'Scale calibration', icon: Ruler },
    ],
  },
  {
    title: 'Organization',
    items: [
      { to: '/team', label: 'Team', icon: Users },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
]

function openCommandPalette() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true }))
}

function NavItem({ item }: { item: Item }) {
  return (
    <NavLink
      to={item.to}
      className={({ isActive }) =>
        cn(
          'group relative flex h-9 items-center gap-3 rounded-lg px-3 text-[13.5px] transition-colors',
          isActive ? 'bg-ink/[0.07] text-ink' : 'text-ink/65 hover:bg-ink/[0.04] hover:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute -left-3 top-2 h-5 w-[2px] rounded-full bg-accent" aria-hidden="true" />}
          <item.icon
            className={cn('h-4 w-4', isActive ? 'text-accent' : 'text-ink/50 group-hover:text-ink/80')}
            strokeWidth={1.6}
          />
          {item.label}
        </>
      )}
    </NavLink>
  )
}

/**
 * The app's navigation: a calm, glassy sidebar in the homepage's style.
 * Workspace switcher and primary action at the top, grouped links, account at the bottom.
 */
export default function StudioSidebar() {
  const [open, setOpen] = useState(false)
  const { isDark, toggleTheme } = useTheme()
  const { pathname } = useLocation()

  // Close the mobile drawer on navigation.
  useEffect(() => setOpen(false), [pathname])

  const panel = (
    <div className="flex h-full flex-col gap-5 px-4 pb-4 pt-5">
      <div className="flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5" aria-label="ArchVision home">
          <img src={logo} alt="" className="h-6 w-6 object-contain" />
          <span className="font-display text-[12px] uppercase tracking-[0.3em] text-ink">ArchVision</span>
        </Link>
        <button
          type="button"
          onClick={toggleTheme}
          className="grid h-8 w-8 place-items-center rounded-full text-ink/60 transition hover:bg-ink/[0.06] hover:text-ink"
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {isDark ? <Sun className="h-4 w-4" strokeWidth={1.6} /> : <Moon className="h-4 w-4" strokeWidth={1.6} />}
        </button>
      </div>

      <SignedIn>
        <OrganizationSwitcher
          hidePersonal={false}
          afterSelectOrganizationUrl="/dashboard"
          afterSelectPersonalUrl="/dashboard"
          afterCreateOrganizationUrl="/team"
          organizationProfileUrl="/team"
          organizationProfileMode="navigation"
          appearance={{
            elements: {
              rootBox: 'w-full',
              organizationSwitcherTrigger:
                'w-full justify-between rounded-xl border border-ink/10 bg-paper/50 px-3 py-2 text-sm text-ink hover:bg-paper',
            },
          }}
        />
      </SignedIn>

      <div className="flex gap-2">
        <Link to="/upload" className="studio-btn studio-btn--primary h-9 flex-1 justify-center !px-3 !text-[11px]">
          <Plus className="h-3.5 w-3.5" /> New analysis
        </Link>
        <button
          type="button"
          onClick={openCommandPalette}
          className="grid h-9 w-9 place-items-center rounded-full border border-ink/15 text-ink/60 transition hover:border-accent hover:text-accent"
          aria-label="Search (Command K)"
          title="Search  ⌘K"
        >
          <Search className="h-4 w-4" strokeWidth={1.6} />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto pl-3 pr-1" aria-label="App">
        {GROUPS.map((g) => (
          <div key={g.title}>
            <p className="studio-kicker mb-1.5 px-3 !text-[10px]">{g.title}</p>
            <div className="space-y-0.5">
              {g.items.map((i) => (
                <NavItem key={i.to} item={i} />
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="space-y-1 border-t border-ink/10 pt-4">
        <NavLink
          to="/help"
          className="flex h-9 items-center gap-3 rounded-lg px-3 text-[13.5px] text-ink/65 transition hover:bg-ink/[0.04] hover:text-ink"
        >
          <HelpCircle className="h-4 w-4 text-ink/50" strokeWidth={1.6} /> Help
        </NavLink>
        <SignedIn>
          <div className="flex items-center px-3 py-2">
            <UserButton
              afterSignOutUrl="/"
              showName
              appearance={{ elements: { userButtonBox: 'flex-row-reverse gap-2 text-sm text-ink' } }}
            />
          </div>
        </SignedIn>
        <SignedOut>
          <SignInButton mode="redirect">
            <button type="button" className="studio-btn studio-btn--ghost h-9 w-full justify-center">
              Sign in
            </button>
          </SignInButton>
        </SignedOut>
      </div>
    </div>
  )

  return (
    <>
      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-ink/10 bg-paper/75 px-4 backdrop-blur-xl lg:hidden">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="grid h-9 w-9 place-items-center rounded-full border border-ink/15"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
        >
          {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
        <Link to="/" className="font-display text-[12px] uppercase tracking-[0.3em]">
          ArchVision
        </Link>
        <Link to="/upload" className="grid h-9 w-9 place-items-center rounded-full bg-ink text-paper" aria-label="New analysis">
          <Plus className="h-4 w-4" />
        </Link>
      </div>

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 border-r border-ink/10 bg-paper-2/70 backdrop-blur-2xl transition-transform duration-300 lg:z-30 lg:w-60 lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {panel}
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 bg-ink/20 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} aria-hidden="true" />
      )}
    </>
  )
}
