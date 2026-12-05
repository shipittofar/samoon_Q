/**
 * Terms of service and privacy policy (/terms, /privacy). The texts live in
 * the `legal` namespace of the locale files; support contact details come from
 * NEXT_PUBLIC_SUPPORT_EMAIL and NEXT_PUBLIC_SUPPORT_PHONE when set.
 */
import { getTranslations } from 'next-intl/server'
import { Header } from '@/components/layout/Header'
import { Footer } from '@/components/layout/Footer'

export type LegalDoc = 'terms' | 'privacy'

/** Sections and paragraphs are keyed s1, s2… and p1, p2… (message files take no arrays). */
interface LegalSection {
  title: string
  body: Record<string, string>
}

export async function LegalPage({ doc }: { doc: LegalDoc }) {
  const t = await getTranslations('legal')
  const sections = Object.values(t.raw(`${doc}.sections`) as Record<string, LegalSection>)
  const email = process.env.NEXT_PUBLIC_SUPPORT_EMAIL
  const phone = process.env.NEXT_PUBLIC_SUPPORT_PHONE

  return (
    <>
      <Header />
      <main className="min-h-screen bg-[var(--bg)]">
        <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6" aria-labelledby="legal-title">
          <h1 id="legal-title" className="text-3xl font-bold text-[var(--fg)]">{t(`${doc}.title`)}</h1>
          <p className="mt-2 text-sm text-[var(--fg-subtle)]">{t('updated', { date: t('date') })}</p>
          <p className="mt-6 leading-8 text-[var(--fg-muted)]">{t(`${doc}.intro`)}</p>
          {sections.map((section) => (
            <section key={section.title} className="mt-8">
              <h2 className="text-lg font-semibold text-[var(--fg)]">{section.title}</h2>
              {Object.values(section.body).map((paragraph) => (
                <p key={paragraph} className="mt-3 leading-8 text-[var(--fg-muted)]">{paragraph}</p>
              ))}
            </section>
          ))}
          {(email || phone) && (
            <section className="mt-10 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5" data-testid="legal-contact">
              <h2 className="text-lg font-semibold text-[var(--fg)]">{t('contactTitle')}</h2>
              <ul className="mt-3 space-y-1 text-[var(--fg-muted)]">
                {email && <li>{t('contactEmail')}: <a className="text-[var(--accent-text)] hover:underline" href={`mailto:${email}`} dir="ltr">{email}</a></li>}
                {phone && <li>{t('contactPhone')}: <a className="text-[var(--accent-text)] hover:underline" href={`tel:${phone}`} dir="ltr">{phone}</a></li>}
              </ul>
            </section>
          )}
        </article>
      </main>
      <Footer />
    </>
  )
}
