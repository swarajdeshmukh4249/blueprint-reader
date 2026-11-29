import { useEffect, useRef, useState } from 'react'

/**
 * Measures a container's width and the height left between its top and the
 * bottom of the window, so canvas-based viewers can fill the screen exactly.
 */
export function useFillSize<T extends HTMLElement>({ minHeight = 520, bottomGap = 32 } = {}) {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const rect = el.getBoundingClientRect()
      const width = Math.floor(rect.width)
      const height = Math.max(minHeight, Math.floor(window.innerHeight - rect.top - bottomGap))
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [minHeight, bottomGap])

  return [ref, size] as const
}
