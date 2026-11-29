import { Suspense, lazy, useRef } from 'react'
import { useScroll, useSpring } from 'framer-motion'
import WorldOverlay from '@/world/WorldOverlay'
import { useDocumentTheme, usePrefersReducedMotion } from '@/hooks/useDocumentTheme'
import '@/world/world.css'

// three.js only loads on the homepage, after first paint.
const WorldScene = lazy(() => import('@/world/WorldScene'))

/**
 * Homepage: one full-screen particle world, scroll-scrubbed. Dust gathers
 * into a floor plan, stands up into a building, splits into measured layers
 * and is priced. Product and Contact open as rooms over the world.
 */
export default function Home() {
  const container = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()
  const isDark = useDocumentTheme()

  const { scrollYProgress } = useScroll({ target: container, offset: ['start start', 'end end'] })
  const smooth = useSpring(scrollYProgress, { stiffness: 70, damping: 22, mass: 0.6, restDelta: 0.0005 })
  const progress = reduced ? scrollYProgress : smooth

  return (
    <div ref={container} className="world-root" style={{ height: '700vh' }}>
      <div className="world-stage">
        <div className="world-canvas">
          <Suspense fallback={<div className="world-fallback" />}>
            <WorldScene progress={progress} isDark={isDark} reducedMotion={reduced} />
          </Suspense>
        </div>
        <div className="world-vignette" aria-hidden="true" />
        <WorldOverlay progress={progress} />
      </div>
    </div>
  )
}
