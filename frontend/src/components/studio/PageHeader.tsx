import type { ReactNode } from 'react'

type Props = {
  /** Small uppercase label above the title, e.g. the section or workspace. */
  kicker?: string
  title: string
  /** Optional second half of the title, shown dimmed. */
  dim?: string
  description?: ReactNode
  /** Buttons on the right. */
  actions?: ReactNode
  className?: string
}

/** The app's page title row, in the homepage's type: kicker, thin uppercase title, description, actions. */
export default function PageHeader({ kicker, title, dim, description, actions, className = '' }: Props) {
  return (
    <header className={`mb-8 flex flex-wrap items-end justify-between gap-4 ${className}`}>
      <div className="min-w-0">
        {kicker && <p className="studio-kicker">{kicker}</p>}
        <h1 className="mt-3 font-display text-[clamp(28px,3.2vw,42px)] uppercase leading-tight">
          {title}
          {dim && <span className="text-ink/45"> {dim}</span>}
        </h1>
        {description && <p className="mt-2 max-w-2xl text-ink/60">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
