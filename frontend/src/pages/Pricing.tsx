import { Check } from 'lucide-react'
import Container from '@/components/Container'
import { cn } from '@/lib/utils'

type Plan = {
  name: string
  tagline: string
  price: string
  period?: string
  cta: string
  href: string
  highlighted?: boolean
  features: string[]
}

const plans: Plan[] = [
  {
    name: 'Starter',
    tagline: 'For individual estimators trying out AI takeoffs.',
    price: '$0',
    period: 'forever',
    cta: 'Start free',
    href: '/sign-up',
    features: [
      'Up to 10 projects',
      'PDF, image, and DXF uploads',
      'Room detection + BOQ export',
      '1 seat',
    ],
  },
  {
    name: 'Team',
    tagline: 'For studios and contractors running multiple jobs at once.',
    price: '$49',
    period: '/ user / month',
    cta: 'Start free',
    href: '/sign-up',
    highlighted: true,
    features: [
      'Unlimited projects',
      'Everything in Starter',
      'Floor comparison + cost benchmarking',
      'Team management & shared workspaces',
      'Public share links',
      'Priority processing',
    ],
  },
  {
    name: 'Enterprise',
    tagline: 'For firms with custom workflows, data residency, or scale needs.',
    price: 'Custom',
    cta: 'Talk to sales',
    href: '/contact',
    features: [
      'Everything in Team',
      'Enterprise analytics dashboard',
      'SSO & custom roles',
      'Dedicated storage limits',
      'Onboarding & support SLA',
    ],
  },
]

export default function Pricing() {
  return (
    <div className="pb-16">
      <Container className="pt-10 md:pt-14">
        <div className="mx-auto max-w-2xl space-y-4 text-center">
          <div className="text-xs tracking-[0.22em] text-ink/55">PRICING</div>
          <h1 className="font-display text-[clamp(34px,4.6vw,64px)] uppercase leading-[1.02]">
            Simple pricing,
            <span className="block text-ink/80">built to scale with your projects.</span>
          </h1>
          <p className="text-sm leading-relaxed text-ink/70">
            Start free with a single seat. Upgrade when your team and project volume grow.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3 md:items-start">
          {plans.map((plan) => (
            <div
              key={plan.name}
              className={cn(
                'flex h-full flex-col gap-6 rounded-3xl border p-7 shadow-soft',
                plan.highlighted
                  ? 'border-accent/30 bg-paper-2/80 shadow-[0_0_40px_hsl(var(--accent)/0.12)]'
                  : 'border-ink/10 bg-paper/60'
              )}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-display text-xl tracking-tight">{plan.name}</div>
                  {plan.highlighted && (
                    <span className="rounded-full bg-accent/15 px-3 py-1 text-xs font-medium text-accent">
                      Most popular
                    </span>
                  )}
                </div>
                <p className="text-sm leading-relaxed text-ink/65">{plan.tagline}</p>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-4xl tracking-tight">{plan.price}</span>
                {plan.period && <span className="text-sm text-ink/55">{plan.period}</span>}
              </div>

              <a
                href={plan.href}
                className={cn(
                  'inline-flex w-full items-center justify-center rounded-full px-5 py-3 text-sm font-medium transition',
                  plan.highlighted
                    ? 'bg-ink text-paper hover:bg-accent'
                    : 'border border-ink/15 bg-paper/60 text-ink hover:bg-paper'
                )}
              >
                {plan.cta}
              </a>

              <ul className="space-y-3 text-sm text-ink/75">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <p className="mt-10 text-center text-sm text-ink/55">
          Have questions about plans or volume pricing?{' '}
          <a href="/contact" className="text-ink underline underline-offset-4 hover:text-accent">
            Get in touch
          </a>
          .
        </p>
      </Container>
    </div>
  )
}
