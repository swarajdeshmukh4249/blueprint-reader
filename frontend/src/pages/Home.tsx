import { Suspense, lazy, useCallback, useRef, useState } from 'react'
import { useScroll, useSpring } from 'framer-motion'
import StoryOverlay, { Preloader } from '@/story/StoryOverlay'
import { useDocumentTheme, usePrefersReducedMotion } from '@/hooks/useDocumentTheme'
import '@/story/story.css'

// three.js only loads on the homepage, after first paint.
const StoryScene = lazy(() => import('@/story/StoryScene'))

const INTRO_KEY = 'archvision:intro-seen'

function introSeen() {
  try {
    return sessionStorage.getItem(INTRO_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Homepage: one pinned stage, scroll-scrubbed. A floor plan draws itself,
 * stands up into 3D, is walked through, exploded into measured layers, and
 * priced into a BOQ. Every figure comes from story/plan.ts.
 */
export default function Home() {
  const container = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()
  const isDark = useDocumentTheme()

  const { scrollYProgress } = useScroll({ target: container, offset: ['start start', 'end end'] })
  const smooth = useSpring(scrollYProgress, { stiffness: 80, damping: 24, mass: 0.5, restDelta: 0.0005 })
  const progress = reduced ? scrollYProgress : smooth

  const [showIntro, setShowIntro] = useState(() => !reduced && !introSeen())
  // With no intro, the linework is already drawn.
  const [drawStart, setDrawStart] = useState<number | null>(() =>
    !reduced && !introSeen() ? null : performance.now() - 10_000,
  )

  const finishIntro = useCallback(() => {
    setShowIntro(false)
    setDrawStart(performance.now())
    try {
      sessionStorage.setItem(INTRO_KEY, '1')
    } catch {
      // storage unavailable; the intro will simply play again next visit
    }
  }, [])

  return (
    <div ref={container} className="story-root" style={{ height: '900vh' }}>
      <div className="story-stage">
        <div className="story-canvas">
          <Suspense fallback={<div className="story-fallback" />}>
            <StoryScene progress={progress} isDark={isDark} drawStart={drawStart} reducedMotion={reduced} />
          </Suspense>
        </div>
        <StoryOverlay progress={progress} container={container} reduced={reduced} />
      </div>
      {showIntro && <Preloader onDone={finishIntro} />}
    </div>
  )
}
