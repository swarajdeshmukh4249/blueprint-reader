import { useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { NavLink } from 'react-router-dom'
import { useMotionValueEvent, type MotionValue } from 'framer-motion'
import { ArrowDown, ArrowRight, Eye, Ruler, ShieldCheck } from 'lucide-react'
import { CHAPTERS, chapterAt, chapterOpacity, clamp01, range, windowOpacity, type Chapter } from '@/story/timeline'
import { GST_PCT, LAYERS, boq, boqTotals, formatInr, quantities } from '@/story/plan'

const GLYPHS = '/\\|-+0123456789ABCDEFXYZ#'

/** Text that decodes from drafting glyphs into words whenever it becomes active. */
export function ScrambleText({ text, active, reduced }: { text: string; active: boolean; reduced: boolean }) {
  const [out, setOut] = useState(reduced ? text : '')
  useEffect(() => {
    if (reduced) {
      setOut(text)
      return
    }
    if (!active) return
    let frame = 0
    const total = 26
    let raf = 0
    const tick = () => {
      frame++
      const revealed = Math.floor((frame / total) * text.length)
      setOut(
        text
          .split('')
          .map((ch, i) => {
            if (ch === ' ') return ' '
            if (i < revealed) return ch
            return GLYPHS[(i * 7 + frame * 3) % GLYPHS.length]
          })
          .join(''),
      )
      if (frame < total) raf = requestAnimationFrame(tick)
      else setOut(text)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [active, text, reduced])
  return (
    <span aria-label={text}>
      <span aria-hidden>{out || ' '}</span>
    </span>
  )
}

/** Calibration preloader: a scale bar fills while the counter runs to 100. */
export function Preloader({ onDone }: { onDone: () => void }) {
  const [count, setCount] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  useEffect(() => {
    const start = performance.now()
    const duration = 1500
    let raf = 0
    let timeout = 0
    const tick = (now: number) => {
      const t = clamp01((now - start) / duration)
      const eased = 1 - (1 - t) ** 3
      setCount(Math.round(eased * 100))
      if (t < 1) raf = requestAnimationFrame(tick)
      else {
        setLeaving(true)
        timeout = window.setTimeout(() => doneRef.current(), 750)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(timeout)
    }
  }, [])

  return (
    <div className={`story-preloader ${leaving ? 'is-leaving' : ''}`} role="status" aria-label="Loading">
      <div className="story-preloader__inner">
        <div className="story-preloader__count">{String(count).padStart(3, '0')}</div>
        <div className="story-preloader__scale" aria-hidden>
          <div className="story-preloader__fill" style={{ transform: `scaleX(${count / 100})` }} />
          {Array.from({ length: 11 }, (_, i) => (
            <span key={i} className="story-preloader__tick" style={{ left: `${i * 10}%` }}>
              <i />
              <b>{i}</b>
            </span>
          ))}
        </div>
        <div className="story-preloader__caption">
          <span>CALIBRATING SCALE</span>
          <span>1 : 100</span>
        </div>
      </div>
    </div>
  )
}

function useProgress(progress: MotionValue<number>) {
  const [p, setP] = useState(() => progress.get())
  useMotionValueEvent(progress, 'change', (v) => setP(v))
  return p
}

function scrollToProgress(container: RefObject<HTMLElement>, target: number) {
  const el = container.current
  if (!el) return
  const top = el.getBoundingClientRect().top + window.scrollY
  const scrollable = el.offsetHeight - window.innerHeight
  window.scrollTo({ top: top + scrollable * target + 2, behavior: 'smooth' })
}

function ChapterText({ chapter, p, reduced }: { chapter: Chapter; p: number; reduced: boolean }) {
  const o = chapterOpacity(p, chapter.start, chapter.end)
  const active = o > 0.35
  if (o < 0.01) return null
  const shift = (1 - o) * 24
  return (
    <section
      aria-labelledby={`chapter-${chapter.id}`}
      data-chapter={chapter.id}
      className="story-chapter"
      style={{ opacity: o, transform: `translateY(${shift}px)` }}
    >
      <p className="story-kicker">
        <span>{chapter.index}</span>
        <span className="story-kicker__rule" />
        <ScrambleText text={chapter.kicker} active={active} reduced={reduced} />
      </p>
      <h2 id={`chapter-${chapter.id}`} className="story-title">
        <ScrambleText text={chapter.title} active={active} reduced={reduced} />
      </h2>
      <p className="story-body">{chapter.body}</p>
    </section>
  )
}

function Hero({ p, reduced, onExplore }: { p: number; reduced: boolean; onExplore: () => void }) {
  const o = 1 - range(p, 0.035, 0.085)
  if (o < 0.01) return null
  return (
    <section
      className="story-hero"
      style={{ opacity: o, transform: `translateY(${(1 - o) * -30}px)` }}
      aria-labelledby="story-hero-title"
    >
      <p className="story-kicker">
        <span>ARCHVISION STUDIO</span>
        <span className="story-kicker__rule" />
        <span>BLUEPRINT → BOQ</span>
      </p>
      <h1 id="story-hero-title" className="story-hero__title">
        <ScrambleText text="Every drawing already" active reduced={reduced} />
        <br />
        <em>
          <ScrambleText text="knows what it costs." active reduced={reduced} />
        </em>
      </h1>
      <p className="story-hero__body">
        Upload a plan. ArchVision reads every room, raises it into 3D and prices it against DSR rates, so your
        estimators start from a takeoff, not a blank sheet.
      </p>
      <div className="story-hero__actions">
        <NavLink to="/upload" className="story-btn story-btn--primary">
          Start analyzing
          <ArrowRight className="h-4 w-4" aria-hidden />
        </NavLink>
        <button type="button" onClick={onExplore} className="story-btn story-btn--ghost">
          Watch it build
          <ArrowDown className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </section>
  )
}

function BoqPanel({ p }: { p: number }) {
  const lines = useMemo(() => boq(), [])
  const totals = useMemo(() => boqTotals(lines), [lines])
  const o = windowOpacity(p, 0.815, 0.935, 0.02)
  if (o < 0.01) return null
  const reveal = range(p, 0.82, 0.885)
  const shown = Math.ceil(reveal * lines.length)
  const running = lines.slice(0, shown).reduce((s, l) => s + l.amount, 0)
  const done = shown === lines.length

  return (
    <aside className="story-boq" style={{ opacity: o, transform: `translateX(${(1 - o) * 40}px)` }} aria-label="Bill of quantities">
      <header className="story-boq__head">
        <span>BILL OF QUANTITIES</span>
        <span>A-101 · GF</span>
      </header>
      <ol className="story-boq__rows">
        {LAYERS.map((layer) => {
          const rows = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.layer === layer.id)
          if (rows[0].i >= shown) return null
          return (
            <li key={layer.id} className="story-boq__group">
              <span className="story-boq__layer">{layer.label}</span>
              {rows
                .filter(({ i }) => i < shown)
                .map(({ l, i }) => (
                  <div key={i} className="story-boq__row">
                    <span className="story-boq__item">{l.item}</span>
                    <span className="story-boq__qty">
                      {l.qty.toLocaleString('en-IN', { maximumFractionDigits: 2 })} {l.unit}
                    </span>
                    <span className="story-boq__amt">{formatInr(l.amount)}</span>
                  </div>
                ))}
            </li>
          )
        })}
      </ol>
      <footer className="story-boq__foot">
        <div>
          <span>Subtotal</span>
          <span>{formatInr(done ? totals.subtotal : running)}</span>
        </div>
        <div className={done ? '' : 'is-pending'}>
          <span>GST {GST_PCT}%</span>
          <span>{done ? formatInr(totals.gst) : '—'}</span>
        </div>
        <div className="story-boq__total">
          <span>Estimate</span>
          <span>{done ? formatInr(totals.total) : '…'}</span>
        </div>
        <p className="story-boq__note">Illustrative plan and indicative DSR-style rates.</p>
      </footer>
    </aside>
  )
}

function Teams({ p }: { p: number }) {
  const o = range(p, 0.935, 0.965)
  if (o < 0.01) return null
  const roles = [
    { icon: ShieldCheck, name: 'Admin', text: 'Invites the team, sets roles, owns the workspace.' },
    { icon: Ruler, name: 'Estimator', text: 'Uploads drawings, tunes quantities and rates, exports.' },
    { icon: Eye, name: 'Viewer', text: 'Reviews results and estimates. Read-only.' },
  ]
  return (
    <section className="story-teams" style={{ opacity: o, transform: `translateY(${(1 - o) * 30}px)` }} aria-labelledby="story-teams-title">
      <p className="story-kicker story-kicker--center">
        <span>06</span>
        <span className="story-kicker__rule" />
        <span>TEAMS</span>
      </p>
      <h2 id="story-teams-title" className="story-title story-title--center">
        One source of truth for the whole firm.
      </h2>
      <ul className="story-roles">
        {roles.map(({ icon: Icon, name, text }) => (
          <li key={name}>
            <Icon className="h-4 w-4" aria-hidden />
            <strong>{name}</strong>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <div className="story-hero__actions">
        <NavLink to="/upload" className="story-btn story-btn--primary">
          Start analyzing
          <ArrowRight className="h-4 w-4" aria-hidden />
        </NavLink>
        <NavLink to="/contact" className="story-btn story-btn--ghost">
          Talk to us about your firm
        </NavLink>
      </div>
    </section>
  )
}

function Hud({ p, container }: { p: number; container: RefObject<HTMLElement> }) {
  const q = useMemo(() => quantities(), [])
  const totals = useMemo(() => boqTotals(), [])
  const chapter = chapterAt(p)
  const n = CHAPTERS.length - 1
  const walls = q.totalWallLength * range(p, 0.1, 0.2)
  const area = q.grossFloorArea * range(p, 0.12, 0.24)
  const estimate = totals.total * range(p, 0.8, 0.885)

  return (
    <div className="story-hud">
      <div className="story-hud__tl" aria-hidden>
        <span>SHEET A-101 — GROUND FLOOR PLAN</span>
        <span>SCALE 1:100 · 14 000 × 10 000</span>
      </div>
      <div className="story-hud__tr" aria-hidden>
        <span className="story-hud__count">
          {chapter.index}
          <small>/0{n}</small>
        </span>
        <span>{chapter.kicker}</span>
      </div>
      <div className="story-hud__bl" style={{ opacity: 1 - range(p, 0.02, 0.06) }} aria-hidden>
        <span className="story-hud__scrollcue" />
        <span>SCROLL TO BUILD</span>
      </div>
      <dl className="story-hud__br" aria-hidden>
        <div>
          <dt>WALLS</dt>
          <dd>{walls.toFixed(2)} m</dd>
        </div>
        <div>
          <dt>AREA</dt>
          <dd>{area.toFixed(2)} m²</dd>
        </div>
        <div>
          <dt>EST.</dt>
          <dd>{estimate > 0 ? formatInr(estimate) : '—'}</dd>
        </div>
      </dl>
      <nav className="story-ruler" aria-label="Story chapters">
        <span className="story-ruler__fill" style={{ transform: `scaleY(${clamp01(p)})` }} />
        {CHAPTERS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`story-ruler__tick ${chapter.id === c.id ? 'is-active' : ''}`}
            style={{ top: `${c.start * 100}%` }}
            aria-label={`Jump to ${c.kicker.toLowerCase()}`}
            onClick={() => scrollToProgress(container, c.id === 'draw' ? 0 : (c.start + c.end) / 2)}
          >
            <span>{c.index}</span>
            <em>{c.kicker}</em>
          </button>
        ))}
      </nav>
    </div>
  )
}

export default function StoryOverlay({
  progress,
  container,
  reduced,
}: {
  progress: MotionValue<number>
  container: RefObject<HTMLElement>
  reduced: boolean
}) {
  const p = useProgress(progress)
  return (
    <div className="story-overlay">
      <Hud p={p} container={container} />
      <Hero p={p} reduced={reduced} onExplore={() => scrollToProgress(container, 0.19)} />
      {CHAPTERS.filter((c) => c.id !== 'draw' && c.id !== 'teams').map((c) => (
        <ChapterText key={c.id} chapter={c} p={p} reduced={reduced} />
      ))}
      <BoqPanel p={p} />
      <Teams p={p} />
    </div>
  )
}
