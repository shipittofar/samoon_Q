'use client'

/**
 * Ready-made pictures for a menu item, picked by its name and category while
 * the form is being filled. Picking one only marks it on the form; the
 * business gets its own copy when the item is saved.
 */
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useQuery } from '@tanstack/react-query'
import { Check, Images, Loader2 } from 'lucide-react'
import { Input } from '@/components/ui/Input'
import type { ImageFieldValue } from '@/components/ImageUploader/types'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { menuPicturesService, type SuggestedPicture } from '@/services/menu-pictures.service'
import { cn } from '@/utils'

export function PictureSuggestions({ branchId, name, categoryId, value, onChange }: {
  branchId: string
  name: string
  categoryId: string
  value: ImageFieldValue
  onChange: (value: ImageFieldValue) => void
}) {
  const t = useTranslations('menuPictures')
  const [browsing, setBrowsing] = useState(false)
  const [search, setSearch] = useState('')
  const wanted = useDebouncedValue(name.trim(), 400)
  const needle = useDebouncedValue(search.trim(), 400)
  const params = browsing ? { search: needle } : { name: wanted, category: categoryId }

  const { data, isFetching } = useQuery({
    queryKey: ['menu-pictures', branchId, params],
    queryFn: () => menuPicturesService.suggestions(branchId, params),
    enabled: Boolean(branchId),
    staleTime: 60_000,
    placeholderData: (previous) => previous,
    retry: false,
  })

  // Nothing in the bank for this business: the form stays as it was.
  if (!data || data.total === 0) return null

  const pick = (picture: SuggestedPicture) => {
    const { library, ...rest } = value
    onChange(
      library?.asset === picture.asset
        ? rest
        : { ...rest, file: null, cleared: false, library: { asset: picture.asset, url: picture.image_url, name: picture.name } },
    )
  }

  return (
    <section className="space-y-2 rounded-xl border border-[var(--border)] p-3" aria-label={t('title')}>
      <div className="flex flex-wrap items-center gap-2">
        <Images className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        <p className="text-sm font-medium text-[var(--fg)]">{browsing ? t('all') : t('title')}</p>
        {isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--fg-muted)]" aria-hidden="true" />}
        <button
          type="button"
          className="ms-auto min-h-[36px] text-xs text-[var(--accent-text)] hover:underline"
          onClick={() => setBrowsing((v) => !v)}
        >
          {browsing ? t('backToSuggestions') : t('seeAll')}
        </button>
      </div>
      {browsing && (
        <Input aria-label={t('search')} placeholder={t('search')} value={search} onChange={(e) => setSearch(e.target.value)} />
      )}
      {data.results.length === 0 ? (
        <p className="text-xs text-[var(--fg-muted)]">
          {browsing ? t('nothingFound') : wanted || categoryId ? t('noMatch') : t('start')}
        </p>
      ) : (
        <PictureGrid
          pictures={data.results.map((p) => ({ asset: p.asset, url: p.image_url, name: p.name, reason: p.reason }))}
          selected={value.library?.asset}
          onPick={(asset) => pick(data.results.find((p) => p.asset === asset)!)}
          className={browsing ? 'max-h-72 flex-wrap overflow-y-auto' : 'overflow-x-auto'}
        />
      )}
      <p className="text-xs text-[var(--fg-muted)]">{t('hint')}</p>
    </section>
  )
}

/** Small pictures to choose one from; the reason says why each is offered. */
export function PictureGrid({ pictures, selected, onPick, className }: {
  pictures: { asset: string; url: string | null; name: string; reason?: string }[]
  selected?: string
  onPick: (asset: string) => void
  className?: string
}) {
  const t = useTranslations('menuPictures')
  return (
    <ul className={cn('flex gap-2 p-0.5', className)}>
      {pictures.map((p) => {
        const on = p.asset === selected
        const reason = p.reason && t.has(`reasons.${p.reason}`) ? t(`reasons.${p.reason}`) : ''
        return (
          <li key={p.asset} className="w-20 shrink-0">
            <button
              type="button"
              aria-pressed={on}
              aria-label={[p.name, reason].filter(Boolean).join(' – ')}
              onClick={() => onPick(p.asset)}
              className="block w-full rounded-lg text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <span className={cn('relative block h-20 w-20 overflow-hidden rounded-lg border-2 bg-[var(--bg-secondary)]', on ? 'border-[var(--accent)]' : 'border-transparent')}>
                {p.url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                )}
                {on && (
                  <span className="absolute end-1 top-1 rounded-full bg-[var(--accent)] p-0.5 text-[var(--accent-fg)]">
                    <Check className="h-3 w-3" aria-hidden="true" />
                  </span>
                )}
              </span>
              <span className="mt-1 block truncate text-xs text-[var(--fg)]" dir="auto">{p.name}</span>
              {reason && <span className="block truncate text-[11px] text-[var(--fg-muted)]">{reason}</span>}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
