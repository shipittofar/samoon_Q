'use client'

/**
 * The site footer, drawn from a SiteFooterConfig (src/lib/site-footer.ts).
 *
 * Desktop: two halves side by side. The "live" half (greeting for this hour,
 * the current occasion, today's numbers, signature with a steaming cup) sits
 * on the reading side (right in Persian/Arabic); the receipt with all the
 * links sits on the other. Phones: live part first, then the receipt.
 *
 * Also used as the live preview in the console footer editor.
 */
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Coffee, Moon, Sun, Sunrise, Sunset, ArrowUpLeft, ArrowUpRight, Mail, Phone, MapPin, ChevronDown, ChevronUp } from 'lucide-react'
import {
  OCCASION_STYLE,
  activeOccasion,
  activeSlot,
  pickText,
  type FooterDisplayMode,
  type SiteFooterConfig,
  type SiteFooterStats,
  type SlotIcon,
  type SocialNetwork,
} from '@/lib/site-footer'
import styles from './SiteFooter.module.css'

const SLOT_ICON: Record<SlotIcon, typeof Sun> = { sunrise: Sunrise, sun: Sun, coffee: Coffee, sunset: Sunset, moon: Moon }

/** Sky behind the live half, by time of day. */
const SLOT_SKY: Record<SlotIcon, string> = {
  sunrise: 'linear-gradient(160deg, rgba(251,191,36,.18), rgba(249,115,22,.06) 55%, transparent)',
  sun: 'linear-gradient(160deg, rgba(249,115,22,.20), rgba(234,179,8,.06) 55%, transparent)',
  coffee: 'linear-gradient(160deg, rgba(180,83,9,.22), rgba(120,53,15,.08) 55%, transparent)',
  sunset: 'linear-gradient(160deg, rgba(219,39,119,.18), rgba(124,58,237,.10) 55%, transparent)',
  moon: 'linear-gradient(160deg, rgba(30,64,175,.24), rgba(15,23,42,.10) 55%, transparent)',
}

function isExternal(href: string) {
  return /^(https?:|mailto:|tel:)/i.test(href)
}

function SmartLink({ href, className, children, ariaLabel, style }: { href: string; className?: string; children: React.ReactNode; ariaLabel?: string; style?: React.CSSProperties }) {
  if (isExternal(href)) {
    const web = /^https?:/i.test(href)
    return (
      <a href={href} className={className} style={style} aria-label={ariaLabel} {...(web ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
        {children}
      </a>
    )
  }
  return <Link href={href} className={className} style={style} aria-label={ariaLabel}>{children}</Link>
}

// ── small touches ─────────────────────────────────────────────────────────────

export function SteamingCup({ always = false }: { always?: boolean }) {
  return (
    <span className={styles.cupWrap} data-always={always ? 'true' : 'false'} aria-hidden="true">
      <svg width="30" height="32" viewBox="0 0 30 32" fill="none" className="inline-block align-middle">
        <g className={styles.steam} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".8">
          <path d="M9 11c-2-2.5 2-4 0-6.5" />
          <path d="M14 11c-2-2.5 2-4 0-6.5" />
          <path d="M19 11c-2-2.5 2-4 0-6.5" />
        </g>
        <path d="M5 14h18v6a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8v-6Z" fill="currentColor" opacity=".9" />
        <path d="M23 16h1.5a3.5 3.5 0 0 1 0 7H22" stroke="currentColor" strokeWidth="1.8" />
        <path d="M3 30h22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  )
}

export function TrayBackToTop({ label }: { label: string }) {
  const [lifting, setLifting] = useState(false)
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-lifting={lifting ? 'true' : 'false'}
      onClick={() => {
        setLifting(true)
        window.setTimeout(() => setLifting(false), 700)
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
      }}
      className={`${styles.tray} group flex h-14 w-14 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--accent-text)] shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]`}
    >
      {/* A waiter's tray with a cloche */}
      <svg width="30" height="26" viewBox="0 0 30 26" fill="none" aria-hidden="true">
        <path d="M15 4v2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="15" cy="3" r="1.6" fill="currentColor" />
        <path d="M5 17a10 10 0 0 1 20 0" fill="currentColor" opacity=".85" />
        <path d="M2 19.5h26" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M11 23.5l4-3 4 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )
}

/** Deterministic bars from a string: looks like a barcode, is a link. */
function Barcode({ value }: { value: string }) {
  const bars = useMemo(() => {
    let seed = 0
    for (const ch of value || 'samoon') seed = (seed * 31 + ch.charCodeAt(0)) >>> 0
    const out: number[] = []
    for (let i = 0; i < 42; i++) {
      seed = (seed * 1103515245 + 12345) >>> 0
      out.push(1 + (seed % 3))
    }
    return out
  }, [value])
  let x = 0
  return (
    <svg viewBox="0 0 160 40" className="h-10 w-44" aria-hidden="true" preserveAspectRatio="none">
      {bars.map((w, i) => {
        const rect = i % 2 === 0 ? <rect key={i} x={x} y="0" width={w} height="40" fill="currentColor" /> : null
        x += w + 0.9
        return rect
      })}
    </svg>
  )
}

const SOCIAL_SHORT: Record<SocialNetwork, string> = {
  instagram: 'IG', telegram: 'TG', bale: 'BL', eitaa: 'ET', rubika: 'RB', whatsapp: 'WA', x: 'X', linkedin: 'in', youtube: 'YT', aparat: 'AP',
}

// ── halves ────────────────────────────────────────────────────────────────────

function LiveHalf({ config, stats, now }: { config: SiteFooterConfig; stats: SiteFooterStats | null; now: Date | null }) {
  const t = useTranslations('siteFooter')
  const locale = useLocale()
  const rtl = locale.startsWith('fa') || locale.startsWith('ar')
  const slot = now ? activeSlot(config, now) : null
  const occasion = now ? activeOccasion(config, now) : null
  const theme = occasion ? OCCASION_STYLE[occasion.theme] : null
  const accent = occasion?.accent || theme?.accent || 'var(--accent)'
  const Icon = slot ? SLOT_ICON[slot.icon] : null
  const Arrow = rtl ? ArrowUpLeft : ArrowUpRight
  const min = config.details.liveStatsMinimum
  const showOrders = config.details.liveStats && stats && stats.ordersToday >= Math.max(1, min)
  const showBusinesses = config.details.liveStats && stats && stats.activeBusinesses >= Math.max(1, min)
  const signature = pickText(config.details.signature, locale)

  return (
    <section
      aria-label={t('liveAria')}
      data-testid="footer-live"
      data-slot={slot?.id ?? ''}
      data-occasion={occasion?.id ?? ''}
      className="relative flex flex-col justify-between gap-8 overflow-hidden rounded-3xl border border-[var(--border)] p-6 sm:p-8 lg:min-h-[420px]"
      style={{ background: [theme?.glow, slot ? SLOT_SKY[slot.icon] : null].filter(Boolean).join(', ') || undefined, ['--footer-accent' as string]: accent }}
    >
      <div className="space-y-6">
        {occasion && (
          <div className="flex items-start gap-4 rounded-2xl border border-[var(--border)] bg-[var(--card)]/70 p-4 backdrop-blur" data-testid="footer-occasion">
            {occasion.emoji && <span className={`${styles.float} text-4xl leading-none`} aria-hidden="true">{occasion.emoji}</span>}
            <div className="min-w-0">
              <p className="text-sm font-bold" style={{ color: accent }}>{pickText(occasion.name, locale)}</p>
              <p className="mt-1 text-sm text-[var(--fg-muted)]">{pickText(occasion.message, locale)}</p>
            </div>
          </div>
        )}

        {/* Greeting for this hour. Drawn after mount: it depends on the visitor's clock. */}
        <div className="min-h-[148px]">
          {slot && Icon && (
            <div className="space-y-4">
              <p className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[var(--fg-subtle)]">
                <span className="flex h-8 w-8 items-center justify-center rounded-full" style={{ background: 'color-mix(in srgb, var(--footer-accent) 18%, transparent)', color: 'var(--footer-accent)' }}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                {t('liveLabel')}
              </p>
              <h2 className="font-[var(--font-display)] text-3xl font-bold leading-tight text-[var(--fg)] sm:text-4xl">{pickText(slot.title, locale)}</h2>
              {pickText(slot.subtitle, locale) && <p className="max-w-md text-[var(--fg-muted)]">{pickText(slot.subtitle, locale)}</p>}
              {slot.ctaHref && pickText(slot.ctaLabel, locale) && (
                <SmartLink
                  href={slot.ctaHref}
                  style={{ background: 'var(--footer-accent)', outlineColor: 'var(--footer-accent)' }}
                  className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {pickText(slot.ctaLabel, locale)}
                  <Arrow className="h-4 w-4" aria-hidden="true" />
                </SmartLink>
              )}
            </div>
          )}
        </div>

        {(showOrders || showBusinesses) && (
          <ul className="flex flex-wrap gap-2 text-sm" data-testid="footer-stats">
            {showOrders && (
              <li className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--card)]/60 px-3 py-1.5 text-[var(--fg-muted)]">
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--success)] opacity-60 motion-reduce:animate-none" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--success)]" />
                </span>
                {t('ordersToday', { count: stats!.ordersToday })}
              </li>
            )}
            {showBusinesses && (
              <li className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--card)]/60 px-3 py-1.5 text-[var(--fg-muted)]">
                {t('activeBusinesses', { count: stats!.activeBusinesses })}
              </li>
            )}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 text-sm text-[var(--fg-muted)]">
        {signature && (
          <p className="inline-flex items-center gap-2" tabIndex={config.details.steamingCup ? 0 : undefined}>
            {config.details.steamingCup && <span style={{ color: 'var(--footer-accent)' }}><SteamingCup /></span>}
            <span>{signature}</span>
          </p>
        )}
        {now && <p className="text-xs text-[var(--fg-subtle)]">{t('copyright', { year: localYear(now, locale) })}</p>}
      </div>
    </section>
  )
}

/** This year in the page's calendar (Persian calendar for fa/ar). */
function localYear(now: Date, locale: string): string {
  const lang = locale.slice(0, 2)
  const loc = lang === 'fa' ? 'fa-IR-u-ca-persian' : lang === 'ar' ? 'ar-u-ca-persian' : 'en-GB'
  try {
    return new Intl.DateTimeFormat(loc, { year: 'numeric' }).format(now).replace(/[^\d۰-۹٠-٩]/g, '')
  } catch {
    return String(now.getFullYear())
  }
}

function receiptStamp(now: Date | null, locale: string, timeZone: string): string {
  if (!now) return ''
  const lang = locale.slice(0, 2)
  const loc = lang === 'fa' ? 'fa-IR-u-ca-persian' : lang === 'ar' ? 'ar-u-ca-persian-nu-arab' : 'en-GB'
  try {
    return new Intl.DateTimeFormat(loc, { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)
  } catch {
    return now.toISOString().slice(0, 16).replace('T', ' ')
  }
}

function ReceiptHalf({ config, now }: { config: SiteFooterConfig; now: Date | null }) {
  const t = useTranslations('siteFooter')
  const locale = useLocale()
  const r = config.receipt
  const { contact, socials, trust } = config
  const address = pickText(contact.address, locale)
  const sections = r.sections
    .map((s) => ({ ...s, lines: s.lines.filter((l) => l.enabled && pickText(l.label, locale)) }))
    .filter((s) => s.lines.length > 0)

  return (
    <div className="flex items-start justify-center px-2 py-4 lg:px-6">
      <nav aria-label={t('receiptAria')} data-testid="footer-receipt" className={`${styles.paper} ${styles.grain} w-full max-w-md px-6 pb-7 pt-8 sm:px-8`}>
        <header className="text-center">
          <p className="font-[var(--font-display)] text-2xl font-black tracking-wide">{pickText(r.title, locale)}</p>
          {pickText(r.subtitle, locale) && <p className="mt-1 text-xs" style={{ color: 'var(--ink-soft)' }}>{pickText(r.subtitle, locale)}</p>}
          {now && (
            <p className="mt-3 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
              {t('receiptNo')}: <span dir="ltr">{receiptStamp(now, locale, config.timeOfDay.timeZone)}</span>
            </p>
          )}
        </header>

        {sections.map((section) => (
          <div key={section.id} className={`${styles.dashed} mt-5 pt-4`}>
            {pickText(section.title, locale) && (
              <p className="mb-2 text-[11px] font-bold uppercase tracking-widest" style={{ color: 'var(--ink-soft)' }}>{pickText(section.title, locale)}</p>
            )}
            <ul className="space-y-2">
              {section.lines.map((l) => (
                <li key={l.id}>
                  <SmartLink href={l.href} className={`${styles.lineLink} flex items-baseline gap-2 text-sm`}>
                    <span className="shrink-0 font-medium">{pickText(l.label, locale)}</span>
                    <span className={styles.leader} aria-hidden="true" />
                    {pickText(l.note, locale) && <span className="shrink-0 text-xs" style={{ color: 'var(--ink-soft)' }}>{pickText(l.note, locale)}</span>}
                  </SmartLink>
                </li>
              ))}
            </ul>
          </div>
        ))}

        {(pickText(r.totalLabel, locale) || pickText(r.totalValue, locale)) && (
          <div className="mt-5 flex items-baseline gap-2 border-t-2 pt-3 text-base font-black" style={{ borderColor: 'var(--ink)' }}>
            <span>{pickText(r.totalLabel, locale)}</span>
            <span className={styles.leader} aria-hidden="true" />
            <span>{pickText(r.totalValue, locale)}</span>
          </div>
        )}

        {(contact.email || contact.phone || address) && (
          <ul className={`${styles.dashed} mt-5 space-y-1.5 pt-4 text-xs`} aria-label={t('contactTitle')} style={{ color: 'var(--ink-soft)' }}>
            {contact.email && (
              <li className="flex items-center gap-2"><Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <a href={`mailto:${contact.email}`} className={styles.lineLink} dir="ltr">{contact.email}</a></li>
            )}
            {contact.phone && (
              <li className="flex items-center gap-2"><Phone className="h-3.5 w-3.5" aria-hidden="true" />
                <a href={`tel:${contact.phone.replace(/[^0-9+]/g, '')}`} className={styles.lineLink} dir="ltr">{contact.phone}</a></li>
            )}
            {address && <li className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{address}</li>}
          </ul>
        )}

        {socials.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5" aria-label={t('followUs')} role="group">
            {socials.map((s) => (
              <a
                key={s.network + s.url}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t(`socials.${s.network}`)}
                title={t(`socials.${s.network}`)}
                className="flex h-8 min-w-8 items-center justify-center rounded-full border px-2 text-[11px] font-bold transition-colors hover:bg-[#2b2418] hover:text-[#fbf6ec]"
                style={{ borderColor: 'rgba(43,36,24,.3)' }}
              >
                {SOCIAL_SHORT[s.network]}
              </a>
            ))}
          </div>
        )}

        {trust.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {trust.map((b) => {
              // eslint-disable-next-line @next/next/no-img-element -- badge pictures come from the issuer's own site
              const img = <img src={b.image} alt={pickText(b.name, locale)} className="h-16 w-auto" loading="lazy" referrerPolicy="origin" />
              return b.href ? <a key={b.id} href={b.href} target="_blank" rel="noopener noreferrer">{img}</a> : <span key={b.id}>{img}</span>
            })}
          </div>
        )}

        <div className={`${styles.dashed} mt-5 flex flex-col items-center gap-2 pt-4 text-center`}>
          <SmartLink href={r.barcodeHref || '/'} ariaLabel={t('barcodeAria')} className={`${styles.lineLink} inline-flex`}>
            <Barcode value={r.barcodeHref || '/'} />
          </SmartLink>
          {pickText(r.thanks, locale) && <p className="text-xs" style={{ color: 'var(--ink-soft)' }}>{pickText(r.thanks, locale)}</p>}
        </div>
      </nav>
    </div>
  )
}

/** Ticks once a minute so the greeting and the occasion follow the clock. */
export function useFooterClock(fixed?: Date | null): Date | null {
  const [now, setNow] = useState<Date | null>(fixed ?? null)
  useEffect(() => {
    if (fixed) {
      setNow(fixed)
      return
    }
    setNow(new Date())
    const id = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(id)
  }, [fixed])
  return now
}

// ── small footers (compact strip / collapsed bar) ─────────────────────────────

const COMPACT_LINKS = 8

function SmallFooter({ config, mode, now, onOpen }: { config: SiteFooterConfig; mode: Exclude<FooterDisplayMode, 'open'>; now: Date | null; onOpen: () => void }) {
  const t = useTranslations('siteFooter')
  const locale = useLocale()
  const title = pickText(config.receipt.title, locale)
  const links = config.receipt.sections
    .flatMap((s) => s.lines)
    .filter((l) => l.enabled && pickText(l.label, locale))
    .slice(0, COMPACT_LINKS)

  const openButton = (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={false}
      data-testid="footer-expand"
      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--border)] px-3 text-xs font-medium text-[var(--fg-muted)] transition-colors hover:bg-[var(--card)] hover:text-[var(--fg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
    >
      <ChevronUp className="h-4 w-4" aria-hidden="true" />
      {mode === 'compact' ? t('showMore') : t('openFooter')}
    </button>
  )

  if (mode === 'collapsed') {
    return (
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <p className="text-xs text-[var(--fg-subtle)]">
          {now ? t('copyright', { year: localYear(now, locale) }) : title}
        </p>
        {openButton}
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {title && <p className="font-[var(--font-display)] text-lg font-black tracking-wide text-[var(--fg)]">{title}</p>}
        {openButton}
      </div>
      {links.length > 0 && (
        <nav aria-label={t('receiptAria')}>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {links.map((l) => (
              <li key={l.id}>
                <SmartLink href={l.href} className="text-[var(--fg-muted)] underline-offset-4 hover:text-[var(--fg)] hover:underline">
                  {pickText(l.label, locale)}
                </SmartLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
        {config.socials.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('followUs')}>
            {config.socials.map((s) => (
              <a
                key={s.network + s.url}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t(`socials.${s.network}`)}
                title={t(`socials.${s.network}`)}
                className="flex h-8 min-w-8 items-center justify-center rounded-full border border-[var(--border)] px-2 text-[11px] font-bold text-[var(--fg-muted)] hover:text-[var(--fg)]"
              >
                {SOCIAL_SHORT[s.network]}
              </a>
            ))}
          </div>
        ) : <span />}
        {now && <p className="text-xs text-[var(--fg-subtle)]">{t('copyright', { year: localYear(now, locale) })}</p>}
      </div>
    </div>
  )
}

const GRID = { auto: 'grid-cols-1 lg:grid-cols-2', split: 'grid-cols-2', stacked: 'grid-cols-1' } as const

export function SiteFooterView({
  config,
  stats,
  now: fixedNow,
  preview = false,
  layout = 'auto',
  mode = 'open',
}: {
  config: SiteFooterConfig
  stats: SiteFooterStats | null
  /** Fixed moment (editor preview of another hour or date). */
  now?: Date | null
  preview?: boolean
  /** auto: two halves from the lg breakpoint; split/stacked force one look (editor preview). */
  layout?: 'auto' | 'split' | 'stacked'
  /** open: everything; compact / collapsed: a small footer that opens on a click. */
  mode?: FooterDisplayMode
}) {
  const t = useTranslations('siteFooter')
  const now = useFooterClock(fixedNow)
  // Opened for this mode only, so switching modes in the editor starts closed again.
  const [openedFor, setOpenedFor] = useState<FooterDisplayMode | null>(null)
  const small = mode !== 'open' && openedFor !== mode
  const Tag = preview ? 'div' : 'footer'
  if (mode !== 'open' && small) {
    return (
      <Tag
        className={`relative border-t border-[var(--border)] bg-[var(--bg-secondary)] ${mode === 'compact' ? 'mt-12' : 'mt-8'}`}
        data-testid="site-footer"
        data-mode={mode}
      >
        <SmallFooter config={config} mode={mode} now={now} onOpen={() => setOpenedFor(mode)} />
      </Tag>
    )
  }
  return (
    <Tag className="relative mt-16 border-t border-[var(--border)] bg-[var(--bg-secondary)]" data-testid="site-footer" data-mode={mode === 'open' ? 'open' : 'expanded'}>
      {mode !== 'open' && (
        <div className="mx-auto flex max-w-7xl justify-end px-4 pt-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setOpenedFor(null)}
            aria-expanded={true}
            data-testid="footer-collapse"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--border)] px-3 text-xs font-medium text-[var(--fg-muted)] transition-colors hover:bg-[var(--card)] hover:text-[var(--fg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
          >
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
            {t('showLess')}
          </button>
        </div>
      )}
      {config.details.trayBackToTop && !preview && mode === 'open' && (
        <div className="absolute inset-x-0 -top-7 flex justify-center">
          <TrayBackToTop label={t('backToTop')} />
        </div>
      )}
      <div className={`mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:gap-10 lg:px-8 lg:py-16 ${GRID[layout]}`} data-layout={layout}>
        <LiveHalf config={config} stats={stats} now={now} />
        <ReceiptHalf config={config} now={now} />
      </div>
    </Tag>
  )
}
