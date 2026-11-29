import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@clerk/clerk-react'
import { useAnalysisStore } from '@/stores/useAnalysisStore'
import CommandPalette from '@/components/CommandPalette'
import SiteChrome from '@/components/site/SiteChrome'
import SiteFooter from '@/components/site/SiteFooter'
import StudioSidebar from '@/components/studio/StudioSidebar'
// The floating chrome's styles (pill menu, glass buttons) are shared with the homepage.
import '@/world/world.css'

const CACHE_OWNER_KEY = 'blueprintReader:owner'

/**
 * The last analysis is cached in localStorage for convenience. Clear it when a
 * different user signs in or the user switches organization, so results never
 * leak between people sharing a computer or between company workspaces.
 */
function useScopedResultCache() {
  const { isLoaded, userId, orgId } = useAuth()
  const reset = useAnalysisStore((s) => s.reset)

  useEffect(() => {
    if (!isLoaded) return
    const owner = userId ? `${userId}:${orgId ?? 'personal'}` : 'signed-out'
    let previous: string | null = null
    try {
      previous = localStorage.getItem(CACHE_OWNER_KEY)
    } catch {
      return
    }
    if (previous !== owner) {
      if (previous !== null) reset()
      try {
        localStorage.setItem(CACHE_OWNER_KEY, owner)
      } catch {
        // storage unavailable (private mode); nothing cached to protect
      }
    }
  }, [isLoaded, userId, orgId, reset])
}

/** Public pages share the homepage's floating chrome and footer instead of the app sidebar. */
const SITE_ROUTES = new Set(['/about', '/pricing', '/contact', '/privacy', '/terms', '/teams'])

export default function AppShell() {
  const { pathname } = useLocation()
  useScopedResultCache()

  // Start each page at the top (navigating used to keep the old scroll offset).
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  // The homepage is a full-bleed WebGL world with its own chrome.
  if (pathname === '/') {
    return (
      <div className="relative min-h-dvh text-ink">
        <Outlet />
        <CommandPalette />
      </div>
    )
  }

  if (SITE_ROUTES.has(pathname)) {
    return (
      <div className="relative min-h-dvh text-ink">
        {/* Content fades out under the floating chrome instead of colliding with it. */}
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[55] h-28 bg-gradient-to-b from-paper via-paper/85 to-transparent" />
        <SiteChrome />
        <main className="min-h-screen pt-24">
          <Outlet />
        </main>
        <SiteFooter />
        <CommandPalette />
      </div>
    )
  }

  return (
    <div className="relative min-h-dvh text-ink">
      <StudioSidebar />
      <div className="flex min-w-0 flex-col lg:pl-60">
        <main className="min-h-dvh pt-14 lg:pt-2">
          <Outlet />
        </main>
      </div>
      <CommandPalette />
    </div>
  )
}
