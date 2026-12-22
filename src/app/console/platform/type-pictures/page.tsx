'use client'

/**
 * Placeholder pictures — what a business card shows (Discover, rails, search)
 * when the business has no cover picture: one picture per business type.
 * A type without one shows the built-in drawing of that type.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { useBusinessTypeName } from '@/hooks/useBusinessTypes'
import { useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Loader2, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { Card } from '@/components/ui'
import { ErrorBox, PageHeader } from '@/components/superadmin/shared'
import { TypePlaceholder } from '@/components/marketplace/TypePlaceholder'
import { validateImageFileForPurpose } from '@/components/ImageUploader/validation'
import { acceptAttributeForPurpose } from '@/lib/upload-validation'
import { uploadService } from '@/services/upload.service'
import { apiErrorMessage, type BusinessTypeValue } from '@/services/superadmin.service'
import { typePicturesAdminService, type TypePictureRow } from '@/services/type-pictures.service'
import { TYPE_PICTURES_KEY } from '@/hooks/useTypePictures'

export default function TypePicturesPage() {
  const t = useTranslations('superadmin')
  const typeName = useBusinessTypeName()
  const queryClient = useQueryClient()
  const [rows, setRows] = useState<TypePictureRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busyType, setBusyType] = useState<BusinessTypeValue | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const pickingRef = useRef<BusinessTypeValue | null>(null)

  const load = useCallback(() => {
    setError(null)
    typePicturesAdminService.list().then(setRows).catch(() => setError(t('common.error')))
  }, [t])
  useEffect(load, [load])

  const saved = (next: TypePictureRow[]) => {
    setRows(next)
    void queryClient.invalidateQueries({ queryKey: TYPE_PICTURES_KEY })
  }

  const pick = (type: BusinessTypeValue) => {
    pickingRef.current = type
    fileRef.current?.click()
  }

  const upload = async (file: File) => {
    const type = pickingRef.current
    if (!type) return
    const check = validateImageFileForPurpose(file, 'catalog_image')
    if (!check.valid) {
      toast.error(t('typePictures.badFile'))
      return
    }
    setBusyType(type)
    try {
      const { assetId } = await uploadService.uploadFile({ file, purpose: 'catalog_image' })
      saved(await typePicturesAdminService.set(type, assetId))
      toast.success(t('typePictures.saved'))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('common.error')))
    } finally {
      setBusyType(null)
    }
  }

  const remove = async (type: BusinessTypeValue) => {
    setBusyType(type)
    try {
      saved(await typePicturesAdminService.remove(type))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('common.error')))
    } finally {
      setBusyType(null)
    }
  }

  return (
    <div>
      <PageHeader title={t('typePictures.title')} subtitle={t('typePictures.subtitle')} />
      <input
        ref={fileRef}
        type="file"
        accept={acceptAttributeForPurpose('catalog_image')}
        className="hidden"
        data-testid="type-picture-file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void upload(file)
        }}
      />
      {error && <ErrorBox message={error} onRetry={load} />}
      {!rows && !error && <p className="text-sm text-[var(--fg-muted)]">{t('common.loading')}</p>}
      {rows && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((row) => {
            const busy = busyType === row.business_type
            return (
              <Card key={row.business_type} className="overflow-hidden p-0" data-testid={`type-picture-${row.business_type}`}>
                <div className="relative h-40 bg-[var(--bg-secondary)]">
                  {row.image_url ? (
                    <Image src={row.image_url} alt="" fill sizes="(max-width: 640px) 100vw, 33vw" className="object-cover" />
                  ) : (
                    <TypePlaceholder businessTypes={[row.business_type]} />
                  )}
                  {busy && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                      <Loader2 className="h-6 w-6 animate-spin text-white" aria-hidden="true" />
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--fg)]">{typeName(row.business_type)}</p>
                    <p className="text-xs text-[var(--fg-muted)]">
                      {row.image_url ? t('typePictures.custom') : t('typePictures.builtIn')}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => pick(row.business_type)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-[13px] font-medium text-[var(--fg)] hover:bg-[var(--card-hover)] disabled:opacity-50"
                    >
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      {row.image_url ? t('typePictures.change') : t('typePictures.upload')}
                    </button>
                    {row.image_url && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void remove(row.business_type)}
                        aria-label={t('typePictures.remove')}
                        title={t('typePictures.remove')}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--danger-text)] hover:bg-[var(--danger-subtle)] disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
