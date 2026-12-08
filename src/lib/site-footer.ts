/**
 * The site footer: what it shows and the built-in default.
 *
 * A platform superuser edits it in the console (/console/platform/footer);
 * GET /platform/footer/ returns the saved footer, or null until one is saved,
 * and then the site shows DEFAULT_SITE_FOOTER below. The backend checks the
 * same shape (platform_settings/services/site_footer.py).
 *
 * Desktop: two halves. One "live" half changes with the hour and the calendar
 * (greeting, occasion, today's numbers, signature with a steaming cup); the
 * other is a paper receipt holding the links, contact and badges. Phones get
 * the live part first, then the receipt.
 */

export type FooterLang = 'fa' | 'en' | 'ar'
export type FooterText = Record<FooterLang, string>

export interface ReceiptLine {
  id: string
  label: FooterText
  href: string
  /** Short value on the right of the dotted line ("free", "x1"). */
  note: FooterText
  enabled: boolean
}

export interface ReceiptSection {
  id: string
  title: FooterText
  lines: ReceiptLine[]
}

export type SlotIcon = 'sunrise' | 'sun' | 'coffee' | 'sunset' | 'moon'

export interface TimeSlot {
  id: string
  /** "HH:MM" in the footer's time zone; a slot may run past midnight (23:00–05:00). */
  from: string
  to: string
  icon: SlotIcon
  title: FooterText
  subtitle: FooterText
  ctaLabel: FooterText
  ctaHref: string
}

export type OccasionTheme = 'yalda' | 'nowruz' | 'ramadan' | 'custom'

export interface Occasion {
  id: string
  theme: OccasionTheme
  /** "YYYY-MM-DD", both days included, in the footer's time zone. */
  from: string
  to: string
  name: FooterText
  message: FooterText
  emoji: string
  /** "#rrggbb" or "" for the theme's own colour. */
  accent: string
  enabled: boolean
}

/** open: the whole footer. compact: a short strip of links. collapsed: one thin bar. Both small ones open on a click. */
export type FooterDisplayMode = 'open' | 'compact' | 'collapsed'
export const FOOTER_DISPLAY_MODES: FooterDisplayMode[] = ['open', 'compact', 'collapsed']

export type SocialNetwork =
  | 'instagram' | 'telegram' | 'bale' | 'eitaa' | 'rubika' | 'whatsapp' | 'x' | 'linkedin' | 'youtube' | 'aparat'

export interface SiteFooterConfig {
  version: 1
  receipt: {
    title: FooterText
    subtitle: FooterText
    sections: ReceiptSection[]
    totalLabel: FooterText
    totalValue: FooterText
    thanks: FooterText
    barcodeHref: string
  }
  timeOfDay: { enabled: boolean; timeZone: string; slots: TimeSlot[] }
  occasions: { enabled: boolean; items: Occasion[] }
  details: {
    steamingCup: boolean
    trayBackToTop: boolean
    /** Today's orders / active businesses, only when at least liveStatsMinimum. */
    liveStats: boolean
    liveStatsMinimum: number
    signature: FooterText
  }
  /** How much of the footer shows: the homepage and every other page each pick one. */
  display: { home: FooterDisplayMode; otherPages: FooterDisplayMode }
  contact: { email: string; phone: string; address: FooterText }
  socials: Array<{ network: SocialNetwork; url: string }>
  trust: Array<{ id: string; name: FooterText; image: string; href: string }>
}

export interface SiteFooterStats {
  ordersToday: number
  activeBusinesses: number
}

export const FOOTER_LANGS: FooterLang[] = ['fa', 'en', 'ar']
export const SLOT_ICONS: SlotIcon[] = ['sunrise', 'sun', 'coffee', 'sunset', 'moon']
export const OCCASION_THEMES: OccasionTheme[] = ['yalda', 'nowruz', 'ramadan', 'custom']
export const SOCIAL_NETWORKS: SocialNetwork[] = [
  'instagram', 'telegram', 'bale', 'eitaa', 'rubika', 'whatsapp', 'x', 'linkedin', 'youtube', 'aparat',
]
export const FOOTER_LIMITS = { sections: 4, lines: 8, slots: 6, occasions: 24, socials: 10, trust: 4 } as const

const tx = (fa: string, en: string, ar: string): FooterText => ({ fa, en, ar })
export const emptyText = (): FooterText => tx('', '', '')

/** The text in this language, else Persian, else English, else Arabic. */
export function pickText(text: FooterText | undefined | null, locale: string): string {
  if (!text) return ''
  const lang = (locale.slice(0, 2) as FooterLang)
  return (text[lang] || text.fa || text.en || text.ar || '').trim()
}

const line = (id: string, label: FooterText, href: string, note: FooterText = emptyText()): ReceiptLine =>
  ({ id, label, href, note, enabled: true })

export const DEFAULT_SITE_FOOTER: SiteFooterConfig = {
  version: 1,
  receipt: {
    title: tx('سامون', 'Samoon', 'سامون'),
    subtitle: tx('سفارش · رزرو · کشف · نظر', 'Order · Book · Discover · Review', 'اطلب · احجز · اكتشف · قيّم'),
    sections: [
      {
        id: 'order',
        title: tx('برای شما', 'For you', 'لك'),
        lines: [
          line('order-online', tx('سفارش آنلاین', 'Order online', 'اطلب أونلاين'), '/menu', tx('۱ عدد', 'x1', '١ عدد')),
          line('book-table', tx('رزرو میز', 'Book a table', 'احجز طاولة'), '/reservation', tx('۱ عدد', 'x1', '١ عدد')),
          line('discover', tx('کشف کسب‌وکارها', 'Discover places', 'اكتشف الأماكن'), '/discover', tx('بی‌نهایت', 'unlimited', 'بلا حدود')),
          line('track', tx('پیگیری سفارش', 'Track an order', 'تتبّع طلبك'), '/dashboard/orders', tx('رایگان', 'free', 'مجاناً')),
        ],
      },
      {
        id: 'business',
        title: tx('برای کسب‌وکارها', 'For businesses', 'للأعمال'),
        lines: [
          line('register', tx('ثبت کسب‌وکار', 'List your business', 'سجّل نشاطك'), '/business/register', tx('رایگان', 'free', 'مجاناً')),
          line('console', tx('ورود به پنل', 'Business console', 'لوحة الأعمال'), '/console'),
        ],
      },
      {
        id: 'samoon',
        title: tx('سامون', 'Samoon', 'سامون'),
        lines: [
          line('terms', tx('قوانین', 'Terms', 'الشروط'), '/terms'),
          line('privacy', tx('حریم خصوصی', 'Privacy', 'الخصوصية'), '/privacy'),
        ],
      },
    ],
    totalLabel: tx('جمع کل', 'Total', 'المجموع'),
    totalValue: tx('یک تجربه‌ی خوب', 'one good time', 'تجربة جميلة'),
    thanks: tx('ممنون که سر زدید. باز هم بیایید!', 'Thanks for stopping by. Come again!', 'شكراً لزيارتك. عُد مجدداً!'),
    barcodeHref: '/',
  },
  timeOfDay: {
    enabled: true,
    timeZone: 'Asia/Tehran',
    slots: [
      {
        id: 'morning', from: '05:00', to: '11:00', icon: 'sunrise',
        title: tx('صبحانه کجا بریم؟', 'Where to for breakfast?', 'أين نفطر؟'),
        subtitle: tx('کافه‌هایی که صبح زود درشان باز است.', 'Cafés that open early.', 'مقاهٍ تفتح باكراً.'),
        ctaLabel: tx('کافه‌ها', 'Cafés', 'المقاهي'), ctaHref: '/discover?category=cafe',
      },
      {
        id: 'noon', from: '11:00', to: '15:00', icon: 'sun',
        title: tx('ناهار امروز چی باشه؟', "What's for lunch?", 'ماذا على الغداء؟'),
        subtitle: tx('رستوران‌های نزدیک؛ سفارش بده یا میز بگیر.', 'Restaurants nearby: order or grab a table.', 'مطاعم قريبة: اطلب أو احجز طاولة.'),
        ctaLabel: tx('رستوران‌ها', 'Restaurants', 'المطاعم'), ctaHref: '/discover?category=restaurant',
      },
      {
        id: 'afternoon', from: '15:00', to: '18:00', icon: 'coffee',
        title: tx('یه عصرونه‌ی دبش؟', 'Afternoon coffee?', 'قهوة العصر؟'),
        subtitle: tx('قهوه و کیک، همین نزدیکی.', 'Coffee and cake, just around the corner.', 'قهوة وكعك، قريبٌ منك.'),
        ctaLabel: tx('کافه‌ها', 'Cafés', 'المقاهي'), ctaHref: '/discover?category=cafe',
      },
      {
        id: 'evening', from: '18:00', to: '23:00', icon: 'sunset',
        title: tx('یه شام دنج؟', 'A cosy dinner?', 'عشاء هادئ؟'),
        subtitle: tx('میزت را از قبل رزرو کن.', 'Book your table ahead.', 'احجز طاولتك مسبقاً.'),
        ctaLabel: tx('رزرو میز', 'Book a table', 'احجز طاولة'), ctaHref: '/reservation',
      },
      {
        id: 'night', from: '23:00', to: '05:00', icon: 'moon',
        title: tx('هنوز بیداری؟', 'Still up?', 'ما زلت مستيقظاً؟'),
        subtitle: tx('جاهایی که تا دیروقت بازند.', 'Places that stay open late.', 'أماكن تبقى مفتوحة حتى وقت متأخر.'),
        ctaLabel: tx('بگرد', 'Explore', 'استكشف'), ctaHref: '/discover',
      },
    ],
  },
  occasions: {
    enabled: true,
    items: [
      {
        id: 'yalda-1405', theme: 'yalda', from: '2026-12-19', to: '2026-12-22', emoji: '🍉', accent: '', enabled: true,
        name: tx('شب یلدا', 'Yalda night', 'ليلة يلدا'),
        message: tx('بلندترین شب سال، کنار عزیزان. یلدا مبارک!', 'The longest night of the year, with the people you love.', 'أطول ليلة في السنة، مع من تحب.'),
      },
      {
        // Estimated dates: check them against the official calendar each year.
        id: 'ramadan-1448', theme: 'ramadan', from: '2027-02-08', to: '2027-03-09', emoji: '🌙', accent: '', enabled: true,
        name: tx('ماه رمضان', 'Ramadan', 'شهر رمضان'),
        message: tx('افطار و سحری از رستوران‌های سامون.', 'Iftar and suhoor from restaurants on Samoon.', 'إفطار وسحور من مطاعم سامون.'),
      },
      {
        id: 'nowruz-1406', theme: 'nowruz', from: '2027-03-18', to: '2027-04-02', emoji: '🌱', accent: '', enabled: true,
        name: tx('نوروز ۱۴۰۶', 'Nowruz 1406', 'نوروز ١٤٠٦'),
        message: tx('سال نو مبارک! سفره‌تان همیشه پر.', 'Happy Persian New Year!', 'نوروز مبارك!'),
      },
    ],
  },
  details: {
    steamingCup: true,
    trayBackToTop: true,
    liveStats: true,
    liveStatsMinimum: 10,
    signature: tx('ساخته‌شده با ☕ در تهران', 'Made with ☕ in Tehran', 'صُنع بـ ☕ في طهران'),
  },
  display: { home: 'open', otherPages: 'compact' },
  contact: { email: '', phone: '', address: emptyText() },
  socials: [],
  trust: [],
}

// ── time helpers ──────────────────────────────────────────────────────────────

/** Minutes since midnight and "YYYY-MM-DD" for this moment in a time zone. */
export function zonedClock(now: Date, timeZone: string): { minutes: number; date: string } {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now)
  } catch {
    return zonedClock(now, 'UTC')
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  return { minutes: Number(get('hour')) * 60 + Number(get('minute')), date: `${get('year')}-${get('month')}-${get('day')}` }
}

/** The moment that reads as `date` ("YYYY-MM-DD") and `time` ("HH:MM") in a time zone. */
export function zonedMoment(date: string, time: string, timeZone: string): Date {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  const wanted = Date.UTC(y, (mo || 1) - 1, d || 1, h || 0, mi || 0)
  let guess = wanted
  // Two passes settle daylight-saving edges.
  for (let i = 0; i < 2; i++) {
    const z = zonedClock(new Date(guess), timeZone)
    const [zy, zmo, zd] = z.date.split('-').map(Number)
    const seen = Date.UTC(zy, zmo - 1, zd, Math.floor(z.minutes / 60), z.minutes % 60)
    guess += wanted - seen
  }
  return new Date(guess)
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** The slot covering this moment (slots may cross midnight), or null. */
export function activeSlot(config: SiteFooterConfig, now: Date): TimeSlot | null {
  if (!config.timeOfDay.enabled) return null
  const { minutes } = zonedClock(now, config.timeOfDay.timeZone)
  return config.timeOfDay.slots.find((s) => {
    const from = toMinutes(s.from)
    const to = toMinutes(s.to)
    return from <= to ? minutes >= from && minutes < to : minutes >= from || minutes < to
  }) ?? null
}

/** The first enabled occasion whose dates include today, or null. */
export function activeOccasion(config: SiteFooterConfig, now: Date): Occasion | null {
  if (!config.occasions.enabled) return null
  const { date } = zonedClock(now, config.timeOfDay.timeZone)
  return config.occasions.items.find((o) => o.enabled && o.from <= date && date <= o.to) ?? null
}

/** Colours of each occasion theme (custom uses the occasion's accent). */
export const OCCASION_STYLE: Record<OccasionTheme, { accent: string; glow: string }> = {
  yalda: { accent: '#c2410c', glow: 'radial-gradient(circle at 20% 20%, rgba(190,18,60,.35), transparent 60%)' },
  nowruz: { accent: '#16a34a', glow: 'radial-gradient(circle at 20% 20%, rgba(22,163,74,.30), transparent 60%)' },
  ramadan: { accent: '#ca8a04', glow: 'radial-gradient(circle at 20% 20%, rgba(202,138,4,.28), transparent 60%)' },
  custom: { accent: '', glow: 'radial-gradient(circle at 20% 20%, rgba(249,115,22,.22), transparent 60%)' },
}

/** Saved footer filled with defaults for anything missing (older saves stay readable). */
export function withDefaults(saved: Partial<SiteFooterConfig> | null | undefined): SiteFooterConfig {
  if (!saved) return DEFAULT_SITE_FOOTER
  const d = DEFAULT_SITE_FOOTER
  return {
    version: 1,
    receipt: { ...d.receipt, ...(saved.receipt ?? {}) },
    timeOfDay: { ...d.timeOfDay, ...(saved.timeOfDay ?? {}) },
    occasions: { ...d.occasions, ...(saved.occasions ?? {}) },
    details: { ...d.details, ...(saved.details ?? {}) },
    display: { ...d.display, ...(saved.display ?? {}) },
    contact: { ...d.contact, ...(saved.contact ?? {}) },
    socials: saved.socials ?? d.socials,
    trust: saved.trust ?? d.trust,
  }
}

/** The homepage is "/" (with or without a trailing slash or query). */
export function isHomePath(pathname: string | null | undefined): boolean {
  return (pathname ?? '/').split(/[?#]/)[0]!.replace(/\/+$/, '') === ''
}

/** Display mode for this page. */
export function footerModeFor(config: SiteFooterConfig, pathname: string | null | undefined): FooterDisplayMode {
  return isHomePath(pathname) ? config.display.home : config.display.otherPages
}
