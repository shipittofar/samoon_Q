'use client'

/**
 * Platform superuser: the site footer (GET/PUT/DELETE /platform/footer/).
 * Left: the editor, tab by tab, with one "editing language" for every text.
 * Below: a live preview that can be set to any hour or date, so the
 * time-of-day greeting and the occasions can be checked before they go live.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { ArrowDown, ArrowUp, Monitor, Plus, RotateCcw, Save, Smartphone, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui'
import { ErrorBox, PageHeader, selectClass } from '@/components/superadmin/shared'
import { apiErrorMessage } from '@/services/superadmin.service'
import { SITE_FOOTER_QUERY_KEY, siteFooterService, useSiteFooter } from '@/services/site-footer.service'
import { SiteFooterView } from '@/components/layout/footer/SiteFooterView'
import {
  DEFAULT_SITE_FOOTER, FOOTER_DISPLAY_MODES, FOOTER_LANGS, FOOTER_LIMITS, OCCASION_THEMES, SLOT_ICONS, SOCIAL_NETWORKS,
  emptyText, withDefaults, zonedClock, zonedMoment,
  type FooterDisplayMode, type FooterLang, type FooterText, type Occasion, type ReceiptLine, type ReceiptSection, type SiteFooterConfig, type TimeSlot,
} from '@/lib/site-footer'
import { cn } from '@/utils'
import { DateField } from '@/components/ui/DateField'

const TABS = ['receipt', 'timeOfDay', 'occasions', 'details', 'contact'] as const
type Tab = (typeof TABS)[number]

const newId = () => Math.random().toString(36).slice(2, 8)
const inputClass =
  'h-10 w-full rounded-xl border border-[var(--border-input)] bg-[var(--card)] px-3 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)]'

function move<T>(list: T[], index: number, by: -1 | 1): T[] {
  const to = index + by
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  ;[next[index], next[to]] = [next[to], next[index]]
  return next
}

// ── small fields ──────────────────────────────────────────────────────────────

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-[var(--fg-muted)]">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-[var(--fg-subtle)]">{hint}</span>}
    </label>
  )
}

/** One text in the editing language; dots show which languages are filled. */
function TextField({
  label, value, lang, max, onChange, multiline,
}: {
  label: string
  value: FooterText
  lang: FooterLang
  max: number
  onChange: (v: FooterText) => void
  multiline?: boolean
}) {
  const t = useTranslations('footerEditor')
  const dir = lang === 'en' ? 'ltr' : 'rtl'
  const common = {
    value: value[lang] ?? '',
    maxLength: max,
    dir,
    lang,
    'aria-label': `${label} (${t(`langs.${lang}`)})`,
    onChange: (e: { target: { value: string } }) => onChange({ ...value, [lang]: e.target.value }),
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--fg-muted)]">{label}</span>
        <span className="flex items-center gap-1" aria-hidden="true">
          {FOOTER_LANGS.map((l) => (
            <span
              key={l}
              title={t(`langs.${l}`)}
              className={cn('h-1.5 w-1.5 rounded-full', value[l]?.trim() ? 'bg-[var(--success)]' : 'bg-[var(--border-strong)]')}
            />
          ))}
        </span>
      </div>
      {multiline ? (
        <textarea {...common} rows={2} className={cn(inputClass, 'h-auto py-2')} />
      ) : (
        <input {...common} className={inputClass} />
      )}
    </div>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-[40px] items-center gap-2.5 text-sm text-[var(--fg)]">
      <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function RowTools({ index, count, onMove, onRemove }: { index: number; count: number; onMove: (by: -1 | 1) => void; onRemove: () => void }) {
  const t = useTranslations('footerEditor')
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t('moveUp')} disabled={index === 0} onClick={() => onMove(-1)}>
        <ArrowUp className="h-4 w-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t('moveDown')} disabled={index === count - 1} onClick={() => onMove(1)}>
        <ArrowDown className="h-4 w-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t('remove')} onClick={onRemove}>
        <Trash2 className="h-4 w-4 text-[var(--danger)]" />
      </Button>
    </div>
  )
}

function AddButton({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <Button type="button" variant="secondary" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} disabled={disabled} onClick={onClick}>
      {label}
    </Button>
  )
}

// ── tabs ──────────────────────────────────────────────────────────────────────

type EditorProps = { draft: SiteFooterConfig; lang: FooterLang; update: (fn: (d: SiteFooterConfig) => SiteFooterConfig) => void }

function ReceiptEditor({ draft, lang, update }: EditorProps) {
  const t = useTranslations('footerEditor')
  const r = draft.receipt
  const setReceipt = (patch: Partial<SiteFooterConfig['receipt']>) => update((d) => ({ ...d, receipt: { ...d.receipt, ...patch } }))
  const setSections = (sections: ReceiptSection[]) => setReceipt({ sections })
  const setSection = (i: number, patch: Partial<ReceiptSection>) => setSections(r.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)))
  const setLine = (i: number, k: number, patch: Partial<ReceiptLine>) =>
    setSection(i, { lines: r.sections[i].lines.map((l, j) => (j === k ? { ...l, ...patch } : l)) })

  return (
    <div className="space-y-5">
      <p className="text-sm text-[var(--fg-muted)]">{t('receipt.intro')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={t('receipt.title')} value={r.title} lang={lang} max={40} onChange={(title) => setReceipt({ title })} />
        <TextField label={t('receipt.subtitle')} value={r.subtitle} lang={lang} max={80} onChange={(subtitle) => setReceipt({ subtitle })} />
      </div>

      {r.sections.map((sec, i) => (
        <div key={sec.id} className="space-y-3 rounded-2xl border border-[var(--border)] p-3 sm:p-4">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField label={t('receipt.sectionTitle', { n: i + 1 })} value={sec.title} lang={lang} max={40} onChange={(title) => setSection(i, { title })} />
            </div>
            <RowTools index={i} count={r.sections.length} onMove={(by) => setSections(move(r.sections, i, by))} onRemove={() => setSections(r.sections.filter((_, j) => j !== i))} />
          </div>
          <div className="space-y-2">
            {sec.lines.map((ln, k) => (
              <div key={ln.id} className={cn('grid gap-2 rounded-xl bg-[var(--bg-secondary)] p-2.5 sm:grid-cols-[1fr_1fr_7rem_auto]', !ln.enabled && 'opacity-60')}>
                <TextField label={t('receipt.lineLabel')} value={ln.label} lang={lang} max={60} onChange={(label) => setLine(i, k, { label })} />
                <Field label={t('link')}>
                  <input className={inputClass} dir="ltr" value={ln.href} placeholder="/discover" onChange={(e) => setLine(i, k, { href: e.target.value })} />
                </Field>
                <TextField label={t('receipt.note')} value={ln.note} lang={lang} max={24} onChange={(note) => setLine(i, k, { note })} />
                <div className="flex items-end justify-between gap-1 sm:flex-col sm:items-end">
                  <Toggle label={t('shown')} checked={ln.enabled} onChange={(enabled) => setLine(i, k, { enabled })} />
                  <RowTools
                    index={k}
                    count={sec.lines.length}
                    onMove={(by) => setSection(i, { lines: move(sec.lines, k, by) })}
                    onRemove={() => setSection(i, { lines: sec.lines.filter((_, j) => j !== k) })}
                  />
                </div>
              </div>
            ))}
          </div>
          <AddButton
            label={t('receipt.addLine')}
            disabled={sec.lines.length >= FOOTER_LIMITS.lines}
            onClick={() => setSection(i, { lines: [...sec.lines, { id: newId(), label: emptyText(), href: '/', note: emptyText(), enabled: true }] })}
          />
        </div>
      ))}
      <AddButton
        label={t('receipt.addSection')}
        disabled={r.sections.length >= FOOTER_LIMITS.sections}
        onClick={() => setSections([...r.sections, { id: newId(), title: emptyText(), lines: [] }])}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={t('receipt.totalLabel')} value={r.totalLabel} lang={lang} max={30} onChange={(totalLabel) => setReceipt({ totalLabel })} />
        <TextField label={t('receipt.totalValue')} value={r.totalValue} lang={lang} max={60} onChange={(totalValue) => setReceipt({ totalValue })} />
        <TextField label={t('receipt.thanks')} value={r.thanks} lang={lang} max={100} onChange={(thanks) => setReceipt({ thanks })} />
        <Field label={t('receipt.barcodeHref')} hint={t('receipt.barcodeHint')}>
          <input className={inputClass} dir="ltr" value={r.barcodeHref} placeholder="/discover" onChange={(e) => setReceipt({ barcodeHref: e.target.value })} />
        </Field>
      </div>
    </div>
  )
}

function TimeOfDayEditor({ draft, lang, update }: EditorProps) {
  const t = useTranslations('footerEditor')
  const tod = draft.timeOfDay
  const setTod = (patch: Partial<SiteFooterConfig['timeOfDay']>) => update((d) => ({ ...d, timeOfDay: { ...d.timeOfDay, ...patch } }))
  const setSlot = (i: number, patch: Partial<TimeSlot>) => setTod({ slots: tod.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)) })
  return (
    <div className="space-y-5">
      <p className="text-sm text-[var(--fg-muted)]">{t('timeOfDay.intro')}</p>
      <div className="grid items-end gap-3 sm:grid-cols-2">
        <Toggle label={t('timeOfDay.enabled')} checked={tod.enabled} onChange={(enabled) => setTod({ enabled })} />
        <Field label={t('timeOfDay.timeZone')} hint={t('timeOfDay.timeZoneHint')}>
          <input className={inputClass} dir="ltr" value={tod.timeZone} onChange={(e) => setTod({ timeZone: e.target.value })} />
        </Field>
      </div>
      {tod.slots.map((slot, i) => (
        <div key={slot.id} className="space-y-3 rounded-2xl border border-[var(--border)] p-3 sm:p-4">
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t('timeOfDay.from')}>
              <input type="time" className={cn(inputClass, 'w-32')} dir="ltr" value={slot.from} onChange={(e) => setSlot(i, { from: e.target.value })} />
            </Field>
            <Field label={t('timeOfDay.to')}>
              <input type="time" className={cn(inputClass, 'w-32')} dir="ltr" value={slot.to} onChange={(e) => setSlot(i, { to: e.target.value })} />
            </Field>
            <Field label={t('timeOfDay.icon')}>
              <select className={selectClass} value={slot.icon} onChange={(e) => setSlot(i, { icon: e.target.value as TimeSlot['icon'] })}>
                {SLOT_ICONS.map((ic) => <option key={ic} value={ic}>{t(`icons.${ic}`)}</option>)}
              </select>
            </Field>
            <div className="ms-auto">
              <RowTools index={i} count={tod.slots.length} onMove={(by) => setTod({ slots: move(tod.slots, i, by) })} onRemove={() => setTod({ slots: tod.slots.filter((_, j) => j !== i) })} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={t('timeOfDay.title')} value={slot.title} lang={lang} max={60} onChange={(title) => setSlot(i, { title })} />
            <TextField label={t('timeOfDay.ctaLabel')} value={slot.ctaLabel} lang={lang} max={40} onChange={(ctaLabel) => setSlot(i, { ctaLabel })} />
            <TextField label={t('timeOfDay.subtitle')} value={slot.subtitle} lang={lang} max={140} multiline onChange={(subtitle) => setSlot(i, { subtitle })} />
            <Field label={t('timeOfDay.ctaHref')}>
              <input className={inputClass} dir="ltr" value={slot.ctaHref} placeholder="/discover" onChange={(e) => setSlot(i, { ctaHref: e.target.value })} />
            </Field>
          </div>
        </div>
      ))}
      <AddButton
        label={t('timeOfDay.add')}
        disabled={tod.slots.length >= FOOTER_LIMITS.slots}
        onClick={() => setTod({ slots: [...tod.slots, { id: newId(), from: '12:00', to: '13:00', icon: 'sun', title: emptyText(), subtitle: emptyText(), ctaLabel: emptyText(), ctaHref: '/discover' }] })}
      />
    </div>
  )
}

function OccasionsEditor({ draft, lang, update }: EditorProps) {
  const t = useTranslations('footerEditor')
  const occ = draft.occasions
  const setOcc = (patch: Partial<SiteFooterConfig['occasions']>) => update((d) => ({ ...d, occasions: { ...d.occasions, ...patch } }))
  const setItem = (i: number, patch: Partial<Occasion>) => setOcc({ items: occ.items.map((o, j) => (j === i ? { ...o, ...patch } : o)) })
  return (
    <div className="space-y-5">
      <p className="text-sm text-[var(--fg-muted)]">{t('occasions.intro')}</p>
      <Toggle label={t('occasions.enabled')} checked={occ.enabled} onChange={(enabled) => setOcc({ enabled })} />
      {occ.items.map((o, i) => (
        <div key={o.id} className={cn('space-y-3 rounded-2xl border border-[var(--border)] p-3 sm:p-4', !o.enabled && 'opacity-60')}>
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t('occasions.theme')}>
              <select className={selectClass} value={o.theme} onChange={(e) => setItem(i, { theme: e.target.value as Occasion['theme'] })}>
                {OCCASION_THEMES.map((th) => <option key={th} value={th}>{t(`themes.${th}`)}</option>)}
              </select>
            </Field>
            <Field label={t('occasions.from')}>
              <DateField value={o.from} onChange={(v) => setItem(i, { from: v })} required className="w-44" aria-label={t('occasions.from')} />
            </Field>
            <Field label={t('occasions.to')}>
              <DateField value={o.to} onChange={(v) => setItem(i, { to: v })} min={o.from || undefined} required className="w-44" aria-label={t('occasions.to')} />
            </Field>
            <Field label={t('occasions.emoji')}>
              <input className={cn(inputClass, 'w-16 text-center')} maxLength={8} value={o.emoji} onChange={(e) => setItem(i, { emoji: e.target.value })} />
            </Field>
            <Field label={t('occasions.accent')}>
              <span className="flex items-center gap-1.5">
                <input
                  type="color"
                  className="h-10 w-12 cursor-pointer rounded-lg border border-[var(--border-input)] bg-transparent"
                  value={o.accent || '#f97316'}
                  aria-label={t('occasions.accent')}
                  onChange={(e) => setItem(i, { accent: e.target.value })}
                />
                {o.accent && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setItem(i, { accent: '' })}>{t('occasions.themeColour')}</Button>
                )}
              </span>
            </Field>
            <div className="ms-auto flex items-end gap-1">
              <Toggle label={t('shown')} checked={o.enabled} onChange={(enabled) => setItem(i, { enabled })} />
              <RowTools index={i} count={occ.items.length} onMove={(by) => setOcc({ items: move(occ.items, i, by) })} onRemove={() => setOcc({ items: occ.items.filter((_, j) => j !== i) })} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={t('occasions.name')} value={o.name} lang={lang} max={40} onChange={(name) => setItem(i, { name })} />
            <TextField label={t('occasions.message')} value={o.message} lang={lang} max={140} multiline onChange={(message) => setItem(i, { message })} />
          </div>
        </div>
      ))}
      <AddButton
        label={t('occasions.add')}
        disabled={occ.items.length >= FOOTER_LIMITS.occasions}
        onClick={() => {
          const today = zonedClock(new Date(), draft.timeOfDay.timeZone).date
          setOcc({ items: [...occ.items, { id: newId(), theme: 'custom', from: today, to: today, name: emptyText(), message: emptyText(), emoji: '🎉', accent: '', enabled: true }] })
        }}
      />
    </div>
  )
}

function DetailsEditor({ draft, lang, update }: EditorProps) {
  const t = useTranslations('footerEditor')
  const det = draft.details
  const setDet = (patch: Partial<SiteFooterConfig['details']>) => update((d) => ({ ...d, details: { ...d.details, ...patch } }))
  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--fg-muted)]">{t('details.intro')}</p>
      <div className="grid gap-1 sm:grid-cols-2">
        <Toggle label={t('details.steamingCup')} checked={det.steamingCup} onChange={(steamingCup) => setDet({ steamingCup })} />
        <Toggle label={t('details.trayBackToTop')} checked={det.trayBackToTop} onChange={(trayBackToTop) => setDet({ trayBackToTop })} />
        <Toggle label={t('details.liveStats')} checked={det.liveStats} onChange={(liveStats) => setDet({ liveStats })} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('details.liveStatsMinimum')} hint={t('details.liveStatsHint')}>
          <input
            type="number"
            min={1}
            max={100000}
            className={inputClass}
            dir="ltr"
            value={det.liveStatsMinimum}
            onChange={(e) => setDet({ liveStatsMinimum: Math.max(1, Number(e.target.value) || 1) })}
          />
        </Field>
        <TextField label={t('details.signature')} value={det.signature} lang={lang} max={80} onChange={(signature) => setDet({ signature })} />
      </div>
      <div className="space-y-2 border-t border-[var(--border)] pt-4">
        <p className="text-sm font-semibold text-[var(--fg)]">{t('display.title')}</p>
        <p className="text-xs text-[var(--fg-subtle)]">{t('display.intro')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {(['home', 'otherPages'] as const).map((page) => (
            <Field key={page} label={t(`display.${page}`)}>
              <select
                className={selectClass}
                data-testid={`footer-display-${page}`}
                value={draft.display[page]}
                onChange={(e) => update((d) => ({ ...d, display: { ...d.display, [page]: e.target.value as FooterDisplayMode } }))}
              >
                {FOOTER_DISPLAY_MODES.map((m) => <option key={m} value={m}>{t(`display.modes.${m}`)}</option>)}
              </select>
            </Field>
          ))}
        </div>
      </div>
    </div>
  )
}

function ContactEditor({ draft, lang, update }: EditorProps) {
  const t = useTranslations('footerEditor')
  const tn = useTranslations('siteFooter')
  const c = draft.contact
  const setContact = (patch: Partial<SiteFooterConfig['contact']>) => update((d) => ({ ...d, contact: { ...d.contact, ...patch } }))
  const setSocials = (socials: SiteFooterConfig['socials']) => update((d) => ({ ...d, socials }))
  const setTrust = (trust: SiteFooterConfig['trust']) => update((d) => ({ ...d, trust }))
  const unused = SOCIAL_NETWORKS.filter((n) => !draft.socials.some((s) => s.network === n))
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('contact.email')}>
          <input type="email" className={inputClass} dir="ltr" value={c.email} onChange={(e) => setContact({ email: e.target.value })} />
        </Field>
        <Field label={t('contact.phone')}>
          <input type="tel" className={inputClass} dir="ltr" value={c.phone} onChange={(e) => setContact({ phone: e.target.value })} />
        </Field>
        <div className="sm:col-span-2">
          <TextField label={t('contact.address')} value={c.address} lang={lang} max={160} onChange={(address) => setContact({ address })} />
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-[var(--fg)]">{t('contact.socials')}</h3>
        <p className="text-xs text-[var(--fg-subtle)]">{t('contact.socialsHint')}</p>
        {draft.socials.map((s, i) => (
          <div key={s.network} className="flex items-center gap-2">
            <span className="w-24 shrink-0 truncate text-sm text-[var(--fg-muted)]">{tn(`socials.${s.network}`)}</span>
            <input
              className={cn(inputClass, 'flex-1')}
              dir="ltr"
              placeholder="https://"
              aria-label={tn(`socials.${s.network}`)}
              value={s.url}
              onChange={(e) => setSocials(draft.socials.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
            />
            <RowTools index={i} count={draft.socials.length} onMove={(by) => setSocials(move(draft.socials, i, by))} onRemove={() => setSocials(draft.socials.filter((_, j) => j !== i))} />
          </div>
        ))}
        {unused.length > 0 && draft.socials.length < FOOTER_LIMITS.socials && (
          <select
            className={selectClass}
            value=""
            aria-label={t('contact.addSocial')}
            onChange={(e) => e.target.value && setSocials([...draft.socials, { network: e.target.value as (typeof SOCIAL_NETWORKS)[number], url: '' }])}
          >
            <option value="">+ {t('contact.addSocial')}</option>
            {unused.map((n) => <option key={n} value={n}>{tn(`socials.${n}`)}</option>)}
          </select>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-[var(--fg)]">{t('contact.trust')}</h3>
        <p className="text-xs text-[var(--fg-subtle)]">{t('contact.trustHint')}</p>
        {draft.trust.map((b, i) => (
          <div key={b.id} className="grid gap-2 rounded-xl bg-[var(--bg-secondary)] p-2.5 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <TextField label={t('contact.trustName')} value={b.name} lang={lang} max={60} onChange={(name) => setTrust(draft.trust.map((x, j) => (j === i ? { ...x, name } : x)))} />
            <Field label={t('contact.trustImage')}>
              <input className={inputClass} dir="ltr" placeholder="https://" value={b.image} onChange={(e) => setTrust(draft.trust.map((x, j) => (j === i ? { ...x, image: e.target.value } : x)))} />
            </Field>
            <Field label={t('link')}>
              <input className={inputClass} dir="ltr" placeholder="https://" value={b.href} onChange={(e) => setTrust(draft.trust.map((x, j) => (j === i ? { ...x, href: e.target.value } : x)))} />
            </Field>
            <div className="flex items-end">
              <RowTools index={i} count={draft.trust.length} onMove={(by) => setTrust(move(draft.trust, i, by))} onRemove={() => setTrust(draft.trust.filter((_, j) => j !== i))} />
            </div>
          </div>
        ))}
        <AddButton
          label={t('contact.addTrust')}
          disabled={draft.trust.length >= FOOTER_LIMITS.trust}
          onClick={() => setTrust([...draft.trust, { id: newId(), name: emptyText(), image: '', href: '' }])}
        />
      </div>
    </div>
  )
}

// ── page ──────────────────────────────────────────────────────────────────────

export default function FooterEditorPage() {
  const t = useTranslations('footerEditor')
  const queryClient = useQueryClient()
  const { data, isLoading, isError, refetch } = useSiteFooter()
  const saved = useMemo(() => withDefaults(data?.footer), [data?.footer])
  const [draft, setDraft] = useState<SiteFooterConfig>(saved)
  const [tab, setTab] = useState<Tab>('receipt')
  const [lang, setLang] = useState<FooterLang>('fa')
  const [busy, setBusy] = useState<'save' | 'reset' | null>(null)
  const [device, setDevice] = useState<'split' | 'stacked'>('split')
  const [previewPage, setPreviewPage] = useState<'home' | 'otherPages'>('home')
  const [previewDate, setPreviewDate] = useState('')
  const [previewTime, setPreviewTime] = useState('')

  useEffect(() => setDraft(saved), [saved])
  useEffect(() => {
    const z = zonedClock(new Date(), DEFAULT_SITE_FOOTER.timeOfDay.timeZone)
    setPreviewDate(z.date)
    setPreviewTime(`${String(Math.floor(z.minutes / 60)).padStart(2, '0')}:${String(z.minutes % 60).padStart(2, '0')}`)
  }, [])

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const update = (fn: (d: SiteFooterConfig) => SiteFooterConfig) => setDraft((d) => fn(d))
  const previewNow = previewDate && previewTime ? zonedMoment(previewDate, previewTime, draft.timeOfDay.timeZone) : null

  const store = (res: { footer: SiteFooterConfig | null; stats: unknown }) => {
    queryClient.setQueryData(SITE_FOOTER_QUERY_KEY, res)
    setDraft(withDefaults(res.footer))
  }
  const save = async () => {
    setBusy('save')
    try {
      store(await siteFooterService.save(draft))
      toast.success(t('saved'))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('failed')))
    } finally {
      setBusy(null)
    }
  }
  const reset = async () => {
    if (!window.confirm(t('confirmReset'))) return
    setBusy('reset')
    try {
      store(await siteFooterService.reset())
      toast.success(t('resetDone'))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('failed')))
    } finally {
      setBusy(null)
    }
  }

  const editorProps: EditorProps = { draft, lang, update }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <>
            <Button variant="secondary" leftIcon={<RotateCcw className="h-4 w-4" />} loading={busy === 'reset'} disabled={!!busy || !data?.footer} onClick={reset}>
              {t('reset')}
            </Button>
            <Button leftIcon={<Save className="h-4 w-4" />} loading={busy === 'save'} disabled={!!busy || !dirty} onClick={save}>
              {t('save')}
            </Button>
          </>
        }
      />
      {isError && <ErrorBox message={t('loadFailed')} onRetry={() => refetch()} />}
      {!data?.footer && !isLoading && <p className="mb-4 rounded-xl bg-[var(--info-subtle,var(--bg-secondary))] p-3 text-sm text-[var(--fg-muted)]">{t('builtIn')}</p>}

      <Card className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-3 py-2 sm:px-4">
          <div role="tablist" aria-label={t('title')} className="-mx-1 flex gap-1 overflow-x-auto">
            {TABS.map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  'min-h-[40px] whitespace-nowrap rounded-xl px-3 text-sm font-medium',
                  tab === k ? 'bg-[var(--accent-subtle)] text-[var(--accent-text)]' : 'text-[var(--fg-muted)] hover:bg-[var(--card-hover)]',
                )}
              >
                {t(`tabs.${k}`)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1" role="group" aria-label={t('editingLanguage')}>
            <span className="me-1 text-xs text-[var(--fg-subtle)]">{t('editingLanguage')}</span>
            {FOOTER_LANGS.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={lang === l}
                onClick={() => setLang(l)}
                className={cn(
                  'h-8 rounded-lg px-2.5 text-xs font-semibold',
                  lang === l ? 'bg-[var(--fg)] text-[var(--bg)]' : 'border border-[var(--border)] text-[var(--fg-muted)]',
                )}
              >
                {t(`langs.${l}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="p-3 sm:p-5" role="tabpanel">
          {tab === 'receipt' && <ReceiptEditor {...editorProps} />}
          {tab === 'timeOfDay' && <TimeOfDayEditor {...editorProps} />}
          {tab === 'occasions' && <OccasionsEditor {...editorProps} />}
          {tab === 'details' && <DetailsEditor {...editorProps} />}
          {tab === 'contact' && <ContactEditor {...editorProps} />}
        </div>
      </Card>

      <section className="mt-8 space-y-3" aria-label={t('preview.title')}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--fg)]">{t('preview.title')}</h2>
            <p className="text-xs text-[var(--fg-subtle)]">{dirty ? t('preview.unsaved') : t('preview.live')}</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t('preview.date')}>
              <DateField value={previewDate} onChange={setPreviewDate} required className="w-44" aria-label={t('preview.date')} />
            </Field>
            <Field label={t('preview.time')}>
              <input type="time" className={cn(inputClass, 'w-28')} dir="ltr" value={previewTime} onChange={(e) => setPreviewTime(e.target.value)} />
            </Field>
            <Field label={t('preview.page')}>
              <select className={cn(selectClass, 'w-40')} value={previewPage} onChange={(e) => setPreviewPage(e.target.value as 'home' | 'otherPages')}>
                <option value="home">{t('display.home')}</option>
                <option value="otherPages">{t('display.otherPages')}</option>
              </select>
            </Field>
            <div className="flex gap-1" role="group" aria-label={t('preview.device')}>
              <Button type="button" variant={device === 'split' ? 'default' : 'secondary'} size="icon" aria-label={t('preview.desktop')} aria-pressed={device === 'split'} onClick={() => setDevice('split')}>
                <Monitor className="h-4 w-4" />
              </Button>
              <Button type="button" variant={device === 'stacked' ? 'default' : 'secondary'} size="icon" aria-label={t('preview.phone')} aria-pressed={device === 'stacked'} onClick={() => setDevice('stacked')}>
                <Smartphone className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5" aria-label={t('preview.jump')}>
          {draft.timeOfDay.slots.map((s) => (
            <button key={s.id} type="button" className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--fg-muted)] hover:bg-[var(--card-hover)]" onClick={() => setPreviewTime(s.from)}>
              {t(`icons.${s.icon}`)} · <span dir="ltr">{s.from}</span>
            </button>
          ))}
          {draft.occasions.items.map((o) => (
            <button key={o.id} type="button" className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--fg-muted)] hover:bg-[var(--card-hover)]" onClick={() => setPreviewDate(o.from)}>
              {o.emoji} {o.name[lang] || o.name.fa || t(`themes.${o.theme}`)}
            </button>
          ))}
        </div>
        <div className={cn('overflow-hidden rounded-3xl border border-dashed border-[var(--border-strong)] pt-2', device === 'stacked' && 'mx-auto max-w-[400px]')}>
          {previewNow && <SiteFooterView config={draft} stats={data?.stats ?? null} now={previewNow} preview layout={device} mode={draft.display[previewPage]} />}
        </div>
      </section>
    </div>
  )
}
