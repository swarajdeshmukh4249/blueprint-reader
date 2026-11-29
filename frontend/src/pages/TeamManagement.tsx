import { CreateOrganization, OrganizationProfile, useOrganization } from '@clerk/clerk-react'
import { Building2, Eye, Ruler, ShieldCheck } from 'lucide-react'
import Container from '@/components/Container'
import { roleLabel, useCurrentOrganization } from '@/hooks/useCurrentOrganization'
import { useDocumentTheme } from '@/hooks/useDocumentTheme'

/** Clerk's widgets, in the app's palette for the current theme. */
function useClerkAppearance() {
  const isDark = useDocumentTheme()
  return {
    variables: isDark
      ? { colorBackground: '#0b1418', colorText: '#e4eef0', colorTextSecondary: '#9fb1b6', colorPrimary: '#7ff3ff', colorInputBackground: '#0f1b20', colorInputText: '#e4eef0', colorNeutral: '#e4eef0', colorTextOnPrimaryBackground: '#04080a' }
      : { colorBackground: '#ffffff', colorText: '#0d1a1f', colorTextSecondary: '#5b6b70', colorPrimary: '#0b6a84', colorNeutral: '#0d1a1f' },
    elements: { card: 'shadow-none', rootBox: 'w-full' },
  }
}

const ROLE_GUIDE = [
  {
    icon: ShieldCheck,
    name: 'Admin',
    clerkRole: 'admin',
    detail: 'Invites and removes people, changes roles, manages company domains, plus everything an Estimator can do.',
  },
  {
    icon: Ruler,
    name: 'Estimator',
    clerkRole: 'member (default)',
    detail: 'Creates projects, uploads and analyzes drawings, edits quantities and rates, exports BOQs.',
  },
  {
    icon: Eye,
    name: 'Viewer',
    clerkRole: 'viewer',
    detail: 'Read-only access to projects, results and exports. Ideal for clients and management.',
  },
]

function RoleGuide() {
  return (
    <section className="rounded-2xl border border-ink/10 bg-paper/70 p-6 backdrop-blur-md">
      <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink/60">Roles</h2>
      <ul className="mt-4 grid gap-4 md:grid-cols-3">
        {ROLE_GUIDE.map(({ icon: Icon, name, clerkRole, detail }) => (
          <li key={name} className="rounded-xl border border-ink/10 bg-paper/60 p-4">
            <div className="flex items-center gap-2 font-medium text-ink">
              <Icon className="h-4 w-4 text-accent" aria-hidden />
              {name}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink/70">{detail}</p>
            <p className="mt-3 text-xs text-ink/50">Clerk role: {clerkRole}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function TeamManagement() {
  const { organization: clerkOrg, isLoaded } = useOrganization()
  const { organization: current } = useCurrentOrganization()
  const appearance = useClerkAppearance()

  return (
    <Container className="space-y-8 py-10">
      <header className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs tracking-[0.22em] text-ink/55">ORGANIZATION</p>
          <h1 className="font-display text-[clamp(30px,3.6vw,48px)] uppercase leading-tight">
            {clerkOrg ? clerkOrg.name : 'Team'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-ink/70">
            {clerkOrg
              ? 'Invite colleagues, set their role, and manage your company domain. Projects created while this organization is selected are shared with every member.'
              : 'You are in your personal workspace. Create a company organization to share projects with your team.'}
          </p>
        </div>
        {clerkOrg && current && !current.is_personal && (
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-ink/15 bg-paper/60 px-3 py-1.5 text-sm text-ink/80">
            <Building2 className="h-4 w-4" aria-hidden />
            Your role: <strong className="font-semibold text-ink">{roleLabel(current.role)}</strong>
          </span>
        )}
      </header>

      {!isLoaded ? (
        <div className="flex min-h-[30vh] items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-ink/15 border-t-accent" />
        </div>
      ) : clerkOrg ? (
        <div className="overflow-x-auto rounded-2xl">
          {/* Members, invitations, roles and verified domains, managed by Clerk.
              Admin-only actions are hidden automatically for other roles. */}
          <OrganizationProfile routing="hash" appearance={appearance} />
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-start">
          <section className="rounded-2xl border border-ink/10 bg-paper/70 p-6 backdrop-blur-md">
            <h2 className="font-display text-2xl tracking-tight">Set up your company</h2>
            <ol className="mt-4 space-y-3 text-sm text-ink/75">
              <li><strong className="text-ink">1. Create the organization</strong>, using your company name.</li>
              <li><strong className="text-ink">2. Invite colleagues</strong> by email, or let anyone with your company email domain join automatically.</li>
              <li><strong className="text-ink">3. Switch to it</strong> from the workspace menu in the top bar. Projects you create there are shared with the team.</li>
            </ol>
            <p className="mt-4 text-xs text-ink/55">
              Projects in your personal workspace stay private to you.
            </p>
          </section>
          <CreateOrganization routing="hash" afterCreateOrganizationUrl="/team" appearance={appearance} />
        </div>
      )}

      <RoleGuide />
    </Container>
  )
}
