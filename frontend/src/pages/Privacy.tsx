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

export default function Privacy() {
  return (
    <div className="pb-16">
      <Container className="pt-10 md:pt-14">
        <div className="max-w-3xl space-y-10">
          <div className="space-y-3">
            <div className="text-xs tracking-[0.22em] text-ink/55">PRIVACY POLICY</div>
            <h1 className="font-display text-[clamp(34px,4.6vw,64px)] uppercase leading-[1.02]">
              Your drawings and data,
              <span className="block text-ink/80">handled with care.</span>
            </h1>
            <p className="text-sm text-ink/55">Last updated {updated}</p>
          </div>

          <Section title="What we collect">
            <p>
              We collect the account information you provide when you sign up (name, email),
              the files you upload for analysis (blueprints, images, DXF/IFC files), and the
              structured results generated from them (room lists, measurements, cost estimates).
              We also collect basic usage data, such as pages visited and actions taken, to keep
              the product reliable.
            </p>
          </Section>

          <Section title="How we use it">
            <p>
              Uploaded files are processed to extract geometry, text, and quantities, and to
              generate the results, exports, and 3D views shown in your dashboard. We use your
              account information to authenticate you, secure your projects, and communicate
              important service updates. We do not sell your data.
            </p>
          </Section>

          <Section title="Where your data is stored">
            <p>
              Files and generated results are stored with our infrastructure providers
              (including Supabase for storage and Clerk for authentication), encrypted in
              transit. Access to your projects is restricted to your account unless you
              explicitly create a public share link.
            </p>
          </Section>

          <Section title="Sharing">
            <p>
              We do not share your blueprints or account data with third parties except: the
              infrastructure providers necessary to run the service, when required by law, or
              when you explicitly generate a public share link for a project.
            </p>
          </Section>

          <Section title="Your controls">
            <p>
              You can delete uploaded files, projects, and your account at any time from
              Settings. Deleting a project removes its files and generated results from active
              storage. You can revoke any public share link you've created.
            </p>
          </Section>

          <Section title="Contact">
            <p>
              Questions about this policy or your data can be sent to us from the{' '}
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
