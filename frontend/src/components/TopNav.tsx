import { Moon, Sun, Upload as UploadIcon } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { OrganizationSwitcher, SignedIn, SignedOut, SignInButton, UserButton } from '@clerk/clerk-react'
import { useTheme } from '@/hooks/useTheme'
import Container from '@/components/Container'
import logo from '@/assets/logo.png'

export default function TopNav() {
  const { isDark, toggleTheme } = useTheme()

  return (
    <header className="fixed inset-x-0 top-0 z-50 h-16">
      <div className="pointer-events-none absolute inset-0 bg-paper/70 backdrop-blur-xl" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-ink/10" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-ink/10" />
      <Container className="relative pointer-events-auto flex h-full items-center justify-between !mx-0 !px-4 !max-w-full">
        <NavLink to="/" className="group flex items-center gap-3">
          <img 
            src={logo} 
            alt="ArchVision Logo" 
            className="h-20 w-auto object-contain"
          />
          <div className="flex flex-col">
            <span className="text-xl font-bold tracking-tight text-ink">
              ArchVision Studio
            </span>
            <span className="text-xs tracking-[0.15em] text-ink/60 mt-0.5">
              Architectural BOQ Solutions
            </span>
          </div>
        </NavLink>

        <SignedIn>
          <nav className="hidden items-center gap-6 text-sm font-medium text-ink/70 md:flex">
            <NavLink to="/dashboard" className={({ isActive }) => (isActive ? 'text-ink' : 'hover:text-ink')}>
              Dashboard
            </NavLink>
            <NavLink to="/enterprise-dashboard" className={({ isActive }) => (isActive ? 'text-ink' : 'hover:text-ink')}>
              Analytics
            </NavLink>
          </nav>
        </SignedIn>

        <SignedOut>
          <nav className="hidden items-center gap-6 text-sm font-medium text-ink/70 md:flex">
            <NavLink to="/pricing" className="hover:text-ink">
              Pricing
            </NavLink>
            <NavLink to="/about" className="hover:text-ink">
              About
            </NavLink>
            <NavLink to="/contact" className="hover:text-ink">
              Contact
            </NavLink>
          </nav>
        </SignedOut>

        <div className="flex items-center gap-3">
          {/* Always reachable, regardless of sidebar state or auth — the
              core action of the product shouldn't require finding the
              sidebar or scrolling back to the hero. */}
          <NavLink
            to="/upload"
            className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-sm font-medium text-paper transition hover:bg-accent"
          >
            <UploadIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Upload</span>
          </NavLink>

          <button
            type="button"
            onClick={toggleTheme}
            className="group inline-flex h-9 w-9 items-center justify-center rounded-full border border-ink/15 bg-paper/60 text-ink/70 transition hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {isDark ? (
              <Sun className="h-4 w-4 transition-transform group-hover:-rotate-12" />
            ) : (
              <Moon className="h-4 w-4 transition-transform group-hover:rotate-12" />
            )}
          </button>
          
          <SignedIn>
            {/* Company workspace switcher. Selecting an org scopes every API
                call to it (the session token carries the active org). */}
            <div className="hidden sm:block">
              <OrganizationSwitcher
                hidePersonal={false}
                afterSelectOrganizationUrl="/dashboard"
                afterSelectPersonalUrl="/dashboard"
                afterCreateOrganizationUrl="/team"
                organizationProfileUrl="/team"
                organizationProfileMode="navigation"
                appearance={{
                  elements: {
                    rootBox: 'flex items-center',
                    organizationSwitcherTrigger:
                      'rounded-full border border-ink/15 bg-paper/60 px-3 py-1.5 text-sm text-ink hover:bg-paper',
                  },
                }}
              />
            </div>
            <UserButton afterSignOutUrl="/" />
          </SignedIn>
          
          <SignedOut>
            <SignInButton mode="redirect">
              <button className="rounded-full border border-ink/15 bg-paper/60 px-4 py-2 text-sm font-medium text-ink transition hover:bg-paper">
                Sign In
              </button>
            </SignInButton>
          </SignedOut>
        </div>
      </Container>
    </header>
  )
}

