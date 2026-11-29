import { Link } from 'react-router-dom'

const COLUMNS: { title: string; links: { to: string; label: string }[] }[] = [
  {
    title: 'Product',
    links: [
      { to: '/upload', label: 'Analyze a drawing' },
      { to: '/#product', label: 'Capabilities' },
      { to: '/teams', label: 'For teams' },
      { to: '/pricing', label: 'Plans' },
    ],
  },
  {
    title: 'Company',
    links: [
      { to: '/about', label: 'About' },
      { to: '/contact', label: 'Contact' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { to: '/privacy', label: 'Privacy' },
      { to: '/terms', label: 'Terms' },
    ],
  },
]

/** Footer for the public pages: link columns over a large thin wordmark. */
export default function SiteFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-ink/10">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 pb-8 pt-14 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="max-w-xs">
          <p className="studio-kicker">ArchVision</p>
          <p className="mt-3 text-sm leading-relaxed text-ink/70">
            Drawings in, quantities and estimates out. Takeoff, 3D and BOQ for architecture and construction teams.
          </p>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <p className="studio-kicker">{c.title}</p>
            <ul className="mt-3 space-y-2 text-sm">
              {c.links.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className="text-ink/75 transition hover:text-accent">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 pb-6 text-xs text-ink/50 sm:px-6">
        <span>© {new Date().getFullYear()} ArchVision</span>
        <span className="studio-kicker !text-[10px]">Plan → Model → Cost</span>
      </div>
      <p
        aria-hidden="true"
        className="pointer-events-none select-none px-2 text-center font-display text-[14.5vw] uppercase leading-[0.8] tracking-[0.02em] text-ink/[0.06]"
      >
        ArchVision
      </p>
    </footer>
  )
}
