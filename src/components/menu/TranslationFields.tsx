'use client'

/** A name (and description) in the other menu languages: scan review and the category form. */
import { useTranslations } from 'next-intl'
import { MENU_LANGUAGES } from '@/lib/menu-language'
import type { TextTranslations } from '@/types/category'

const inputClass =
  'mt-0.5 w-full rounded-lg border border-[var(--border-input)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-border)]'

export function TranslationFields({
  value, onChange, withDescription = false, hint,
}: {
  value: TextTranslations
  onChange: (v: TextTranslations) => void
  withDescription?: boolean
  hint?: string
}) {
  const t = useTranslations('menuScan')
  const tr = useTranslations('menuScan.translations')
  const set = (code: string, patch: { name?: string; description?: string }) => {
    const entry = { ...value[code], ...patch }
    const next = { ...value }
    if (entry.name?.trim() || (withDescription && entry.description?.trim())) next[code] = entry
    else delete next[code]
    onChange(next)
  }
  return (
    <fieldset>
      <legend className="text-sm text-[var(--fg-muted)]">{t('itemTranslations')}</legend>
      {hint && <p className="text-xs text-[var(--fg-muted)]">{hint}</p>}
      <div className={withDescription ? 'mt-1 space-y-3' : 'mt-1 grid gap-2 sm:grid-cols-3'}>
        {MENU_LANGUAGES.map((code) => (
          <div key={code}>
            <label className="text-xs text-[var(--fg-muted)]">
              {tr(`languages.${code}`)}
              <input
                className={inputClass}
                dir={code === 'en' ? 'ltr' : 'rtl'}
                value={value[code]?.name ?? ''}
                placeholder={withDescription ? tr('namePlaceholder', { language: tr(`languages.${code}`) }) : undefined}
                onChange={(e) => set(code, { name: e.target.value })}
              />
            </label>
            {withDescription && (
              <input
                className={inputClass}
                dir={code === 'en' ? 'ltr' : 'rtl'}
                value={value[code]?.description ?? ''}
                placeholder={tr('descriptionPlaceholder')}
                aria-label={tr('descriptionLabel', { name: tr(`languages.${code}`) })}
                onChange={(e) => set(code, { description: e.target.value })}
              />
            )}
          </div>
        ))}
      </div>
    </fieldset>
  )
}
