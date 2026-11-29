import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useTransform, type MotionValue } from 'framer-motion'
import { SignInButton, SignedIn, SignedOut } from '@clerk/clerk-react'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/hooks/useTheme'
import { SECTIONS, windowOpacity, type SectionId } from '@/world/journey'
import { LAYERS, ROOMS, boq, boqTotals, formatInr, layerTotal, quantities, roomArea, GST_PCT } from '@/story/plan'
import logo from '@/assets/logo.png'

export type Room = 'product' | 'contact' | null

const contactEmail = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim() || null

// ── Room state lives in the URL hash so Back closes a room ───────────────────

export function useRoom(): [Room, (r: Room) => void] {
  const location = useLocation()
  const navigate = useNavigate()
  const hash = location.hash.replace('#', '')
  const room: Room = hash === 'product' || hash === 'contact' ? hash : null
  const setRoom = useCallback(
    (r: Room) => {
      if (r === room) return
      navigate({ hash: r ?? '' }, { replace: room !== null })
    },
    [navigate, room],
  )
  return [room, setRoom]
}

// ── Top chrome ───────────────────────────────────────────────────────────────

function Wave({ active }: { active: boolean }) {
  return (
    <svg className={`world-pill__wave${active ? ' is-active' : ''}`} viewBox="0 0 60 12" aria-hidden="true">
      <path d="M0 6 C 10 0, 20 12, 30 6 S 50 0, 60 6" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}

function Chrome({ room, setRoom }: { room: Room; setRoom: (r: Room) => void }) {
  const { isDark, toggleTheme } = useTheme()
  return (
    <header className="world-chrome">
      <Link to="/" className="world-brand" aria-label="ArchVision home" onClick={() => setRoom(null)}>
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
          <button type="button" aria-expanded={room === 'product'} onClick={() => setRoom(room === 'product' ? null : 'product')}>
            {room === 'product' ? 'Close ✕' : 'Product'}
          </button>
          <Wave active={room !== null} />
          <button type="button" aria-expanded={room === 'contact'} onClick={() => setRoom(room === 'contact' ? null : 'contact')}>
            {room === 'contact' ? 'Close ✕' : 'Contact'}
          </button>
        </nav>
      </div>
    </header>
  )
}

// ── Scroll captions ──────────────────────────────────────────────────────────

const COPY: Record<'read' | 'build' | 'quantify', { title: string; body: string }> = {
  read: {
    title: 'Rooms, walls and openings, found for you.',
    body: 'PDF scans, DXF, DWG or IFC. ArchVision reads every room, its area and its edges.',
  },
  build: {
    title: 'The plan stands up.',
    body: 'Walls extrude to height and openings cut through. The drawing becomes a model you can inspect.',
  },
  quantify: {
    title: 'Every layer, measured.',
    body: 'Foundation, slab, masonry, openings, roof. Each carries its own quantity, straight from the geometry.',
  },
}

const section = (id: SectionId) => SECTIONS.find((x) => x.id === id) ?? SECTIONS[0]

function useSectionOpacity(progress: MotionValue<number>, id: SectionId) {
  const s = section(id)
  return useTransform(progress, (p) => windowOpacity(p, s.start, s.end))
}

const liveWhenVisible = (o: number) => (o > 0.5 ? 'auto' : 'none')

function Caption({ progress, id }: { progress: MotionValue<number>; id: keyof typeof COPY }) {
  const opacity = useSectionOpacity(progress, id)
  const y = useTransform(opacity, (o) => (1 - o) * 14)
  const pointerEvents = useTransform(opacity, liveWhenVisible)
  const s = section(id)
  return (
    <motion.section className="world-caption" style={{ opacity, y, pointerEvents }} aria-label={s.kicker}>
      <p className="world-kicker">
        <span aria-hidden="true">→</span> {s.index} / {s.kicker}
      </p>
      <h2>{COPY[id].title}</h2>
      <p>{COPY[id].body}</p>
    </motion.section>
  )
}

function Hero({ progress }: { progress: MotionValue<number> }) {
  // On screen at load, so no fade-in; it only fades out.
  const opacity = useTransform(progress, (p) => 1 - Math.min(1, Math.max(0, (p - 0.06) / 0.05)))
  return (
    <motion.section className="world-hero" style={{ opacity }}>
      <p className="world-kicker">✦ AI blueprint takeoff ✦</p>
      <h1>Every drawing already knows what it costs.</h1>
      <p className="world-hero__hint">
        <span>Scroll to enter</span>
        <i aria-hidden="true" />
      </p>
    </motion.section>
  )
}

function Estimate({ progress }: { progress: MotionValue<number> }) {
  const opacity = useSectionOpacity(progress, 'estimate')
  const pointerEvents = useTransform(opacity, liveWhenVisible)
  const totals = boqTotals()
  return (
    <motion.section className="world-estimate" style={{ opacity, pointerEvents }} aria-label="Estimate">
      <p className="world-kicker">
        <span aria-hidden="true">→</span> 04 / Estimate
      </p>
      <p className="world-estimate__total">{formatInr(totals.total)}</p>
      <p className="world-estimate__note">
        140 m² house · incl. {GST_PCT}% GST · {boq().length} line items
      </p>
      <ul>
        {LAYERS.map((l) => (
          <li key={l.id}>
            <span>{l.label}</span>
            <b>{formatInr(layerTotal(l.id))}</b>
          </li>
        ))}
      </ul>
      <p className="world-estimate__body">Quantities meet DSR rates, then GST. Edit any rate and the whole estimate follows.</p>
    </motion.section>
  )
}

function Finale({ progress, setRoom }: { progress: MotionValue<number>; setRoom: (r: Room) => void }) {
  // The last section stays up once it arrives.
  const start = section('finale').start
  const opacity = useTransform(progress, (p) => Math.min(1, Math.max(0, (p - start) / 0.025)))
  const pointerEvents = useTransform(opacity, liveWhenVisible)
  return (
    <motion.section className="world-finale" style={{ opacity, pointerEvents }} aria-label="Get started">
      <p className="world-kicker">✦ 05 / Start ✦</p>
      <h2 className="world-giant" aria-label="Plan, model, cost">
        Plan <span>→</span> Model <span>→</span> Cost
      </h2>
      <p className="world-finale__body">
        One workspace for the whole firm. Admins, estimators and viewers share every project, with roles that hold.
      </p>
      <div className="world-finale__ctas">
        <Link to="/upload" className="world-glass world-cta">
          Start analyzing
        </Link>
        <button type="button" className="world-cta world-cta--ghost" onClick={() => setRoom('contact')}>
          Talk to us
        </button>
      </div>
    </motion.section>
  )
}

function ScrollBar({ progress }: { progress: MotionValue<number> }) {
  const top = useTransform(progress, (p) => `${p * 88}%`)
  return (
    <div className="world-scrollbar" aria-hidden="true">
      <motion.i style={{ top }} />
    </div>
  )
}

// ── Product room: floating screens, one per capability ───────────────────────

type Feature = { id: string; label: string; title: string; summary: string; body: () => JSX.Element }

const q = quantities()
const totals = boqTotals()

const FEATURES: Feature[] = [
  {
    id: 'takeoff',
    label: 'Quantity takeoff',
    title: 'TAKEOFF',
    summary: 'Rooms, areas and wall lengths, read straight off your drawing.',
    body: () => (
      <table className="world-screen__table">
        <tbody>
          {ROOMS.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              <td>{roomArea(r).toFixed(2)} m²</td>
            </tr>
          ))}
          <tr className="is-total">
            <td>Walls · doors · windows</td>
            <td>
              {q.totalWallLength} m · {q.doorCount} · {q.windowArea} m²
            </td>
          </tr>
        </tbody>
      </table>
    ),
  },
  {
    id: 'estimate',
    label: 'BOQ & estimates',
    title: 'ESTIMATE',
    summary: 'Every quantity priced at DSR rates, with GST, ready to export.',
    body: () => (
      <table className="world-screen__table">
        <tbody>
          {boq()
            .slice(0, 6)
            .map((l) => (
              <tr key={l.item}>
                <td>{l.item}</td>
                <td>{formatInr(l.amount)}</td>
              </tr>
            ))}
          <tr className="is-total">
            <td>Total incl. GST</td>
            <td>{formatInr(totals.total)}</td>
          </tr>
        </tbody>
      </table>
    ),
  },
  {
    id: 'model',
    label: '3D model',
    title: 'MODEL',
    summary: 'The plan stands up as a model you can walk, explode and check.',
    body: () => (
      <ul className="world-screen__stats">
        <li>
          <b>3.00 m</b>
          <span>Wall height</span>
        </li>
        <li>
          <b>{q.masonryVolume} m³</b>
          <span>Masonry</span>
        </li>
        <li>
          <b>{q.plasterArea} m²</b>
          <span>Plaster</span>
        </li>
        <li>
          <b>{LAYERS.length}</b>
          <span>Layers</span>
        </li>
      </ul>
    ),
  },
  {
    id: 'teams',
    label: 'Team workspaces',
    title: 'TEAMS',
    summary: 'Organizations with real roles, so the whole firm works from one estimate.',
    body: () => (
      <ul className="world-screen__roles">
        <li>
          <b>Admin</b>
          <span>Invites people, manages the organization and every project.</span>
        </li>
        <li>
          <b>Estimator</b>
          <span>Uploads drawings, edits rates and saves estimates.</span>
        </li>
        <li>
          <b>Viewer</b>
          <span>Reads results and exports, without changing them.</span>
        </li>
      </ul>
    ),
  },
  {
    id: 'formats',
    label: 'File formats',
    title: 'FORMATS',
    summary: 'Scans, photos and CAD. Drop in whatever the architect sent.',
    body: () => (
      <ul className="world-screen__formats">
        {['PDF', 'PNG / JPG', 'DXF', 'DWG', 'IFC'].map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    ),
  },
]

function ProductRoom() {
  const [index, setIndex] = useState(0)
  const [tilt, setTilt] = useState({ x: 0, y: 0 })
  const feature = FEATURES[index]
  const step = useCallback((d: number) => setIndex((i) => (i + d + FEATURES.length) % FEATURES.length), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') step(1)
      if (e.key === 'ArrowLeft') step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step])

  return (
    <div
      className="world-room world-room--product"
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        setTilt({ x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5 })
      }}
    >
      <div className="world-glass world-stepper" role="group" aria-label="Browse capabilities">
        <button type="button" onClick={() => step(-1)} aria-label="Previous capability">
          «
        </button>
        <span aria-live="polite">
          {index + 1}. {feature.label}
        </span>
        <button type="button" onClick={() => step(1)} aria-label="Next capability">
          »
        </button>
      </div>

      <div className="world-room__menu">
        <p className="world-kicker">What are you looking for?</p>
        <ul>
          {FEATURES.map((f, i) => (
            <li key={f.id}>
              <button type="button" aria-current={i === index} onClick={() => setIndex(i)}>
                <span aria-hidden="true">→</span> {f.label}
              </button>
            </li>
          ))}
        </ul>
        <Link to="/upload" className="world-glass world-ask">
          Drop a drawing…
        </Link>
      </div>

      <div className="world-stage3d">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.article
            key={feature.id}
            className="world-screen"
            initial={{ opacity: 0, x: 140, rotateY: -30 }}
            animate={{ opacity: 1, x: 0, rotateY: tilt.x * 14, rotateX: -tilt.y * 10 }}
            exit={{ opacity: 0, x: -140, rotateY: 30 }}
            transition={{ type: 'spring', stiffness: 120, damping: 20 }}
          >
            <div className="world-screen__noise" aria-hidden="true" />
            <h3 className="world-screen__title" aria-label={feature.label}>
              {feature.title.split('').join('.')}.
            </h3>
            <p className="world-screen__summary">{feature.summary}</p>
            <div className="world-screen__body">{feature.body()}</div>
          </motion.article>
        </AnimatePresence>
        <div className="world-screen world-screen--peek" aria-hidden="true">
          <p className="world-screen__title">{FEATURES[(index + 1) % FEATURES.length].title}</p>
        </div>
      </div>
    </div>
  )
}

// ── Contact room ─────────────────────────────────────────────────────────────

function Globe() {
  return (
    <svg className="world-globe" viewBox="-100 -100 200 200" aria-hidden="true">
      <circle r="96" />
      {[-60, -30, 0, 30, 60].map((lat) => {
        const y = Math.sin((lat * Math.PI) / 180) * 96
        const rx = Math.cos((lat * Math.PI) / 180) * 96
        return <ellipse key={lat} cx="0" cy={y} rx={rx} ry={rx * 0.16} />
      })}
      <g className="world-globe__spin">
        {[0, 30, 60, 90, 120, 150].map((lon) => (
          <ellipse key={lon} cx="0" cy="0" rx={Math.abs(Math.cos((lon * Math.PI) / 180)) * 96 + 0.5} ry="96" />
        ))}
      </g>
    </svg>
  )
}

function ContactRoom() {
  return (
    <div className="world-room world-room--contact">
      <Globe />
      <p className="world-kicker">✦ Contact us ✦</p>
      <p className="world-giant" aria-label="Plan, model, cost">
        Plan <span>→</span> Model <span>→</span> Cost
      </p>
      <div className="world-contact__foot">
        <ul className="world-contact__links">
          <li>
            <Link to="/about">About</Link>
          </li>
          <li>
            <Link to="/contact">Contact form</Link>
          </li>
          <li>
            <Link to="/team">Teams</Link>
          </li>
        </ul>
        {contactEmail ? (
          <a className="world-contact__mail" href={`mailto:${contactEmail}`}>
            {contactEmail}
          </a>
        ) : (
          <Link className="world-contact__mail" to="/contact">
            Write to us
          </Link>
        )}
        <Link to="/upload" className="world-contact__start">
          [ Start a project ]
        </Link>
      </div>
    </div>
  )
}

// ── Overlay ──────────────────────────────────────────────────────────────────

export default function WorldOverlay({ progress }: { progress: MotionValue<number> }) {
  const [room, setRoom] = useRoom()
  const roomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!room) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRoom(null)
    }
    window.addEventListener('keydown', onKey)
    const html = document.documentElement
    const prev = html.style.overflow
    html.style.overflow = 'hidden'
    roomRef.current?.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      html.style.overflow = prev
    }
  }, [room, setRoom])

  return (
    <div className={`world-overlay${room ? ' has-room' : ''}`}>
      <Chrome room={room} setRoom={setRoom} />
      <div className="world-story" aria-hidden={room ? true : undefined}>
        <Hero progress={progress} />
        <Caption progress={progress} id="read" />
        <Caption progress={progress} id="build" />
        <Caption progress={progress} id="quantify" />
        <Estimate progress={progress} />
        <Finale progress={progress} setRoom={setRoom} />
        <ScrollBar progress={progress} />
      </div>
      <AnimatePresence>
        {room && (
          <motion.div
            key={room}
            ref={roomRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={room === 'product' ? 'Product' : 'Contact'}
            className="world-room-shell"
            initial={{ opacity: 0, filter: 'blur(12px)' }}
            animate={{ opacity: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, filter: 'blur(12px)' }}
            transition={{ duration: 0.5, ease: [0.2, 0.7, 0.2, 1] }}
          >
            {room === 'product' ? <ProductRoom /> : <ContactRoom />}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
