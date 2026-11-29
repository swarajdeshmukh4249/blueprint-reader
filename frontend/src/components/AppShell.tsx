import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@clerk/clerk-react'
import { useAnalysisStore } from '@/stores/useAnalysisStore'
import Footer from '@/components/Footer'
import TopNav from '@/components/TopNav'
import SideNav from '@/components/SideNav'
import CommandPalette from '@/components/CommandPalette'
import SimpleCube from '@/components/SimpleCube'
import Blueprint3DBackground from '@/components/Blueprint3DBackground'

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

export default function AppShell() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const { pathname } = useLocation()
  useScopedResultCache()

  // Start each page at the top (navigating used to keep the old scroll offset).
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  // The homepage is a full-bleed WebGL story: no sidebar, and no second
  // decorative canvas competing with it for the GPU.
  const immersive = pathname === '/'

  return (
    <div className="relative min-h-dvh text-ink selection:bg-accent/25 selection:text-ink">
      {!immersive && (
        <>
          {/* 3D Blueprint Background */}
          <div className="pointer-events-none">
            <Blueprint3DBackground />
          </div>

          {/* Floating Cube */}
          <div className="fixed bottom-4 right-4 z-10 pointer-events-none opacity-40 mix-blend-screen">
            <SimpleCube />
          </div>
        </>
      )}

      {/* Navigation (the homepage world brings its own floating chrome) */}
      {!immersive && <TopNav />}

      <div className="relative z-10 flex">
        {!immersive && <SideNav onCollapsedChange={setSidebarCollapsed} />}

        {/* Footer lives inside the offset column so the fixed sidebar
            doesn't cover it on desktop. */}
        <div
          className={`flex min-w-0 flex-1 flex-col transition-all duration-300 ${
            immersive || sidebarCollapsed ? 'lg:ml-0' : 'lg:ml-64'
          }`}
        >
          <main className={immersive ? '' : 'min-h-screen pt-20 lg:pt-16'}>
            <Outlet />
          </main>
          {!immersive && <Footer />}
        </div>
      </div>

      <CommandPalette />
    </div>
  )
}