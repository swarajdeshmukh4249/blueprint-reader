import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  Building2,
  Check,
  FileSpreadsheet,
  History,
  KeyRound,
  Layers,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  Upload,
  Users,
} from 'lucide-react'

const reveal = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
  transition: { duration: 0.6, ease: [0.2, 0.7, 0.2, 1] },
} as const

const STEPS = [
  {
    icon: Building2,
    title: 'Set up your organization',
    body: 'Create a workspace for the firm and invite people by email. Each person gets a role from day one.',
  },
  {
    icon: Upload,
    title: 'Estimators upload drawings',
    body: 'PDF scans, CAD or IFC go into shared projects. Rooms, walls and openings are read and measured automatically.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Everyone works from one estimate',
    body: 'Rates are edited in one place, totals update with GST, and the whole team exports the same numbers.',
  },
]

const ROLES = ['Admin', 'Estimator', 'Viewer'] as const
const PERMISSIONS: { label: string; values: [boolean, boolean, boolean] }[] = [
  { label: 'View projects, results and 3D models', values: [true, true, true] },
  { label: 'Export BOQ to Excel, CSV or PDF', values: [true, true, true] },
  { label: 'Upload drawings and run analysis', values: [true, true, false] },
  { label: 'Edit quantities and rates', values: [true, true, false] },
  { label: 'Create and delete projects', values: [true, true, false] },
  { label: 'Invite people and change roles', values: [true, false, false] },
  { label: 'Manage organization settings', values: [true, false, false] },
]

const FEATURES = [
  {
    icon: Layers,
    title: 'Shared projects',
    body: 'Every drawing, analysis and estimate lives in the organization, not on someone’s laptop.',
  },
  {
    icon: History,
    title: 'Edits you can trace',
    body: 'Saved estimates record who changed the rates and when, so revisions never get lost.',
  },
  {
    icon: Users,
    title: 'Switch workspaces',
    body: 'Work with more than one firm? Move between organizations and a personal space in one click.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Exports that match',
    body: 'Excel, CSV and PDF exports come from the same saved worksheet everyone sees on screen.',
  },
]

const SECURITY = [
  {
    icon: Lock,
    title: 'Separated by organization',
    body: 'Each request is checked against the workspace in your session. People only ever see their organization’s projects.',
  },
  {
    icon: KeyRound,
    title: 'Modern sign-in',
    body: 'Accounts, sessions and invitations run on Clerk, with email verification and social sign-in.',
  },
  {
    icon: ShieldCheck,
    title: 'Roles enforced on the server',
    body: 'Viewers cannot change data, even through the API. Permissions are checked on every write, not just hidden in the UI.',
  },
]

const FAQ = [
  {
    q: 'What drawings can we upload?',
    a: 'PDF (including scans), PNG and JPG images, DXF, DWG and IFC. Vector formats give the most precise quantities; scans are read with vision models.',
  },
  {
    q: 'How accurate are the quantities?',
    a: 'Every analysis shows a confidence level and where each room came from. Quantities can be checked against the drawing and corrected before the estimate is saved.',
  },
  {
    q: 'Can we use our own rates?',
    a: 'Yes. Rates start from DSR-style defaults and can be edited line by line; the subtotal, GST and total recalculate as you type.',
  },
  {
    q: 'Who owns the data?',
    a: 'Your organization does. Projects stay inside the workspace they were created in, and only its members can open them.',
  },
  {
    q: 'Can someone belong to more than one organization?',
    a: 'Yes. A person can be a member of several organizations and switch between them, with a separate role in each.',
  },
]

function Faq() {
  const [open, setOpen] = useState<number | null>(0)
  return (
    <ul className="divide-y divide-ink/10 border-y border-ink/10">
      {FAQ.map((item, i) => {
        const isOpen = open === i
        return (
          <li key={item.q}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-6 py-5 text-left"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : i)}
            >
              <span className="font-display text-lg">{item.q}</span>
              {isOpen ? <Minus className="h-4 w-4 shrink-0 text-ink/60" /> : <Plus className="h-4 w-4 shrink-0 text-ink/60" />}
            </button>
            {isOpen && <p className="max-w-3xl pb-6 text-[15px] leading-relaxed text-ink/70">{item.a}</p>}
          </li>
        )
      })}
    </ul>
  )
}

function SectionHead({ kicker, title, dim }: { kicker: string; title: string; dim: string }) {
  return (
    <motion.div {...reveal}>
      <p className="studio-kicker">→ {kicker}</p>
      <h2 className="mt-4 max-w-3xl font-display text-[clamp(28px,3.6vw,48px)] uppercase leading-tight">
        {title} <span className="text-ink/45">{dim}</span>
      </h2>
    </motion.div>
  )
}

export default function Teams() {
  return (
    <div className="pb-24">
      {/* Hero */}
      <section className="relative mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 md:pt-20">
        <motion.div {...reveal}>
          <p className="studio-kicker">✦ ArchVision for teams ✦</p>
          <h1 className="mt-5 max-w-4xl font-display text-[clamp(38px,6vw,84px)] uppercase leading-[1.02]">
            One estimating workspace <span className="text-ink/45">for the whole firm.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink/70">
            Bring architects, estimators and clients into one organization. Shared projects, real roles, and one estimate
            everybody trusts.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link to="/team" className="studio-btn studio-btn--primary">
              Create your workspace <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/#product" className="studio-btn studio-btn--ghost">
              See the product
            </Link>
          </div>
        </motion.div>

        {/* Workspace preview */}
        <motion.div {...reveal} className="studio-panel mt-16 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/10 px-5 py-3">
            <div className="flex items-center gap-3">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-ink font-display text-xs text-paper">K</span>
              <span className="text-sm font-medium">Kulkarni Associates</span>
              <span className="studio-kicker !text-[10px]">Organization</span>
            </div>
            <span className="studio-kicker !text-[10px]">3 projects · 6 members</span>
          </div>
          <div className="grid md:grid-cols-[1fr_280px]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="text-left">
                    {['Project', 'Drawings', 'Estimate', 'Updated'].map((h) => (
                      <th key={h} className="studio-kicker px-5 py-3 font-normal">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/10">
                  {[
                    ['Riverside Villas, Block B', '4', '₹2.4 Cr', 'Ananya · 2h ago'],
                    ['Sector 21 Clinic', '2', '₹86.2 L', 'Rahul · yesterday'],
                    ['Duplex A, Baner', '1', '₹69.5 L', 'Meera · 3 days ago'],
                  ].map((row) => (
                    <tr key={row[0]}>
                      {row.map((cell, i) => (
                        <td
                          key={i}
                          className={`px-5 py-3.5 ${i === 0 ? 'font-medium' : 'text-ink/70'} ${i === 2 ? 'tabular-nums' : ''}`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-ink/10 p-5 md:border-l md:border-t-0">
              <p className="studio-kicker">Members</p>
              <ul className="mt-3 space-y-3 text-sm">
                {[
                  ['Meera K.', 'Admin'],
                  ['Ananya P.', 'Estimator'],
                  ['Rahul S.', 'Estimator'],
                  ['Client (Riverside)', 'Viewer'],
                ].map(([name, role]) => (
                  <li key={name} className="flex items-center justify-between">
                    <span>{name}</span>
                    <span className="rounded-full border border-ink/15 px-2.5 py-0.5 text-xs text-ink/70">{role}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </motion.div>
        <p className="mt-3 text-xs text-ink/45">Example workspace for illustration.</p>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <SectionHead kicker="How a firm uses it" title="From invite to estimate" dim="in three steps." />
        <ol className="mt-12 grid gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <motion.li key={s.title} {...reveal} className="studio-panel p-6">
              <div className="flex items-center justify-between">
                <s.icon className="h-5 w-5 text-accent" strokeWidth={1.5} />
                <span className="font-display text-sm text-ink/40">0{i + 1}</span>
              </div>
              <h3 className="mt-8 font-display text-xl">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink/70">{s.body}</p>
            </motion.li>
          ))}
        </ol>
      </section>

      {/* Roles */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="grid gap-12 md:grid-cols-[1fr_1.5fr]">
          <motion.div {...reveal}>
            <p className="studio-kicker">→ Roles and permissions</p>
            <h2 className="mt-4 font-display text-[clamp(28px,3.6vw,48px)] uppercase leading-tight">
              The right access <span className="text-ink/45">for every person.</span>
            </h2>
            <p className="mt-5 text-[15px] leading-relaxed text-ink/70">
              Three roles cover how firms actually work. Give clients and consultants read-only access without worrying
              about a stray edit to your rates.
            </p>
          </motion.div>
          <motion.div {...reveal} className="studio-panel overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr>
                  <th className="px-5 py-4 text-left font-normal">
                    <span className="studio-kicker">Permission</span>
                  </th>
                  {ROLES.map((r) => (
                    <th key={r} className="px-4 py-4 text-center font-display text-sm font-normal uppercase tracking-[0.14em]">
                      {r}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/10">
                {PERMISSIONS.map((p) => (
                  <tr key={p.label}>
                    <td className="px-5 py-3.5 text-ink/80">{p.label}</td>
                    {p.values.map((v, i) => (
                      <td key={i} className="px-4 py-3.5">
                        {v ? (
                          <Check className="mx-auto h-4 w-4 text-accent" aria-label="Yes" />
                        ) : (
                          <Minus className="mx-auto h-4 w-4 text-ink/25" aria-label="No" />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <SectionHead kicker="Built for collaboration" title="Everything the team needs" dim="in one place." />
        <div className="mt-12 grid gap-px overflow-hidden rounded-[18px] border border-ink/10 bg-ink/10 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="bg-paper-2/80 p-7 backdrop-blur">
              <f.icon className="h-5 w-5 text-accent" strokeWidth={1.5} />
              <h3 className="mt-6 font-display text-xl">{f.title}</h3>
              <p className="mt-2 max-w-md text-[15px] leading-relaxed text-ink/70">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Security */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <SectionHead kicker="Security and control" title="Your projects stay" dim="inside your firm." />
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {SECURITY.map((s) => (
            <motion.div key={s.title} {...reveal} className="studio-panel p-6">
              <s.icon className="h-5 w-5 text-accent" strokeWidth={1.5} />
              <h3 className="mt-6 font-display text-lg">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink/70">{s.body}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1fr_2fr]">
          <motion.div {...reveal}>
            <p className="studio-kicker">→ Questions</p>
            <h2 className="mt-4 font-display text-[clamp(28px,3.6vw,48px)] uppercase leading-tight">Asked often.</h2>
          </motion.div>
          <motion.div {...reveal}>
            <Faq />
          </motion.div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
        <motion.div {...reveal} className="studio-panel px-6 py-16 text-center sm:px-12">
          <p className="studio-kicker">✦ Get started ✦</p>
          <h2 className="mx-auto mt-5 max-w-3xl font-display text-[clamp(30px,4.4vw,60px)] uppercase leading-[1.05]">
            Bring your team <span className="text-ink/45">into one workspace.</span>
          </h2>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Link to="/team" className="studio-btn studio-btn--primary">
              Create your workspace <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/contact" className="studio-btn studio-btn--ghost">
              Talk to us
            </Link>
          </div>
        </motion.div>
      </section>
    </div>
  )
}
