import { useEffect, useState } from 'react'

/**
 * Live dark/light state read from <html class="dark">. useTheme() keeps its own
 * state per component, so components that must react to the top-bar toggle
 * (like the WebGL scene) observe the document class instead.
 */
export function useDocumentTheme() {
  const read = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  const [isDark, setIsDark] = useState(read)

  useEffect(() => {
    const el = document.documentElement
    const observer = new MutationObserver(() => setIsDark(el.classList.contains('dark')))
    observer.observe(el, { attributes: true, attributeFilter: ['class'] })
    setIsDark(el.classList.contains('dark'))
    return () => observer.disconnect()
  }, [])

  return isDark
}

/** True when the visitor asked the OS to minimise motion. */
export function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(query).matches),
  )
  useEffect(() => {
    const mq = window.matchMedia?.(query)
    if (!mq) return
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}
