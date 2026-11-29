import Container from '@/components/Container'

const updated = 'September 17, 2026'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <h2 className="font-display text-xl tracking-tight">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-ink/70">{children}</div>
    </div>
  )
}

export default function Terms() {
  return (
    <div className="pb-16">
      <Container className="pt-10 md:pt-14">
        <div className="max-w-3xl space-y-10">
          <div className="space-y-3">
            <div className="text-xs tracking-[0.22em] text-ink/55">TERMS OF SERVICE</div>
            <h1 className="font-display text-[clamp(34px,4.6vw,64px)] uppercase leading-[1.02]">
              The ground rules for
              <span className="block text-ink/80">using ArchVision Studio.</span>
            </h1>
            <p className="text-sm text-ink/55">Last updated {updated}</p>
          </div>

          <Section title="Using the service">
            <p>
              By creating an account and using ArchVision Studio, you agree to use the service
              for lawful purposes and to only upload files you have the right to analyze. You're
              responsible for the accuracy of files you provide and for reviewing generated
              outputs before relying on them.
            </p>
          </Section>

          <Section title="Accounts">
            <p>
              You're responsible for keeping your account credentials secure and for all activity
              under your account. Notify us promptly if you suspect unauthorized access.
            </p>
          </Section>

          <Section title="Generated outputs">
            <p>
              Room measurements, quantities, and cost estimates are generated automatically from
              your uploaded drawings using OCR and AI-assisted extraction. Outputs are provided
              as a starting point for review and are not a substitute for professional
              verification, licensed estimation, or engineering sign-off before use in
              procurement, construction, or contracts.
            </p>
          </Section>

          <Section title="Your content">
            <p>
              You retain ownership of the blueprints and files you upload. You grant us a limited
              license to process, store, and display that content solely to provide the service
              to you, including generating results, exports, and any public share links you
              create.
            </p>
          </Section>

          <Section title="Availability">
            <p>
              We aim to keep the service reliable but don't guarantee uninterrupted availability.
              Features tied to third-party processing (OCR, AI vision) may be temporarily
              degraded if those providers are rate-limited or unavailable.
            </p>
          </Section>

          <Section title="Limitation of liability">
            <p>
              The service is provided "as is." To the extent permitted by law, we are not liable
              for decisions made based on generated outputs, including cost estimates or
              quantities, without independent verification.
            </p>
          </Section>

          <Section title="Changes">
            <p>
              We may update these terms as the product evolves. Continued use of the service
              after changes take effect constitutes acceptance of the updated terms.
            </p>
          </Section>

          <Section title="Contact">
            <p>
              Questions about these terms can be sent to us from the{' '}
              <a href="/contact" className="text-ink underline underline-offset-4 hover:text-accent">
                Contact
              </a>{' '}
              page.
            </p>
          </Section>
        </div>
      </Container>
    </div>
  )
}
