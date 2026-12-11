'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Camera, Loader2, X, AlertCircle } from 'lucide-react'
import { cn } from '@/utils'
import { StarRatingInput } from '@/components/ui/StarRatingInput'
import { useCreateBusinessReview } from '@/hooks'
import { uploadService } from '@/services/upload.service'
import { acceptAttributeForPurpose, validateUploadFile } from '@/lib/upload-validation'
import { type BusinessReview } from '@/types/business-review'
import { useReviewMaxPhotos } from '@/services/upload-policies.service'

const PURPOSE = 'review_photo' as const
const VISIT_TYPES: NonNullable<BusinessReview['visitType']>[] = ['dine_in', 'takeaway', 'delivery']
const VISIT_TYPE_KEYS = { dine_in: 'dineIn', takeaway: 'takeaway', delivery: 'delivery' } as const

interface PendingPhoto {
  key: string
  previewUrl: string
  status: 'uploading' | 'ready' | 'error'
  assetId?: string
}

interface WriteReviewFormProps {
  tenantId: string
  branchId?: string
  onDone: () => void
  onCancel: () => void
}

/** A customer's review of the business: stars, words, how they visited, up to four photos.
 * Photos upload as soon as they are picked; the review is posted with their upload ids. */
export function WriteReviewForm({ tenantId, branchId, onDone, onCancel }: WriteReviewFormProps) {
  const t = useTranslations('reviewsSection')
  const tCard = useTranslations('reviewCard')
  const create = useCreateBusinessReview(tenantId)
  const fileInput = useRef<HTMLInputElement>(null)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [visitType, setVisitType] = useState<BusinessReview['visitType'] | ''>('')
  const [photos, setPhotos] = useState<PendingPhoto[]>([])
  const maxPhotos = useReviewMaxPhotos()
  const [error, setError] = useState<string | null>(null)

  // Free the local previews when the form goes away.
  const previews = useRef<string[]>([])
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), [])

  const uploading = photos.some((p) => p.status === 'uploading')

  function updatePhoto(key: string, patch: Partial<PendingPhoto>) {
    setPhotos((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)))
  }

  function addFiles(files: FileList | null) {
    if (!files?.length) return
    setError(null)
    const room = maxPhotos - photos.length
    const picked = Array.from(files)
    if (picked.length > room) setError(t('tooManyPhotos', { max: maxPhotos }))
    for (const file of picked.slice(0, Math.max(room, 0))) {
      const check = validateUploadFile(file, PURPOSE)
      if (!check.valid) {
        setError(t(check.errorKey ?? 'unsupportedFileType'))
        continue
      }
      const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`
      const previewUrl = URL.createObjectURL(file)
      previews.current.push(previewUrl)
      setPhotos((prev) => [...prev, { key, previewUrl, status: 'uploading' }])
      uploadService
        .uploadFile({ file, purpose: PURPOSE })
        .then((asset) => updatePhoto(key, { status: 'ready', assetId: asset.assetId }))
        .catch(() => {
          updatePhoto(key, { status: 'error' })
          setError(t('uploadFailed'))
        })
    }
    if (fileInput.current) fileInput.current.value = ''
  }

  function removePhoto(key: string) {
    setPhotos((prev) => prev.filter((p) => p.key !== key))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (rating < 1) {
      setError(t('ratingRequired'))
      return
    }
    setError(null)
    const photoAssetIds = photos.filter((p) => p.status === 'ready' && p.assetId).map((p) => p.assetId!)
    try {
      await create.mutateAsync({
        tenantId,
        branchId,
        rating,
        comment: comment.trim(),
        visitType: visitType || undefined,
        // Left out when none were added, so editing a review keeps the photos it has.
        ...(photoAssetIds.length ? { photoAssetIds } : {}),
      })
      onDone()
    } catch (err) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      setError(detail || t('submitFailed'))
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mb-8 p-4 sm:p-5 rounded-2xl border border-[var(--border)] bg-[var(--card)] space-y-4"
      aria-labelledby="write-review-title"
      noValidate
    >
      <h3 id="write-review-title" className="text-base font-semibold text-[var(--fg)]">{t('formTitle')}</h3>

      <div className="space-y-1">
        <span className="block text-sm font-medium text-[var(--fg)]">{t('yourRating')}</span>
        <StarRatingInput
          value={rating}
          onChange={(v) => { setRating(v); setError(null) }}
          label={t('yourRating')}
          getStarLabel={(count) => t('starLabel', { count })}
          className="text-2xl"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="review-comment" className="block text-sm font-medium text-[var(--fg)]">{t('commentLabel')}</label>
        <textarea
          id="review-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder={t('commentPlaceholder')}
          rows={4}
          maxLength={2000}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="review-visit-type" className="block text-sm font-medium text-[var(--fg)]">{t('visitTypeLabel')}</label>
        <select
          id="review-visit-type"
          value={visitType}
          onChange={(e) => setVisitType(e.target.value as BusinessReview['visitType'] | '')}
          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        >
          <option value="">{t('visitTypeNone')}</option>
          {VISIT_TYPES.map((v) => (
            <option key={v} value={v}>{tCard(`visitTypes.${VISIT_TYPE_KEYS[v]}`)}</option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap gap-2" role="list">
          {photos.map((p, i) => (
            <div key={p.key} role="listitem" className="relative w-20 h-20">
              <img
                src={p.previewUrl}
                alt={t('photoPreviewAlt', { index: i + 1 })}
                className={cn(
                  'w-20 h-20 rounded-xl object-cover border',
                  p.status === 'error' ? 'border-[var(--danger)] opacity-60' : 'border-[var(--border)]',
                )}
              />
              {p.status === 'uploading' && (
                <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/40" aria-label={t('uploading')}>
                  <Loader2 className="w-5 h-5 animate-spin text-white" aria-hidden="true" />
                </span>
              )}
              <button
                type="button"
                onClick={() => removePhoto(p.key)}
                aria-label={t('removePhoto', { index: i + 1 })}
                className="absolute -top-2 -end-2 w-6 h-6 rounded-full bg-[var(--fg)] text-[var(--bg)] flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
          {photos.length < maxPhotos && (
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="w-20 h-20 rounded-xl border border-dashed border-[var(--border-strong)] text-[var(--fg-muted)] flex flex-col items-center justify-center gap-1 text-xs hover:bg-[var(--card-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            >
              <Camera className="w-5 h-5" aria-hidden="true" />
              {t('addPhotos')}
            </button>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept={acceptAttributeForPurpose(PURPOSE)}
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => addFiles(e.target.files)}
          data-testid="review-photo-input"
        />
        <p className="text-xs text-[var(--fg-muted)]">{t('photosHint', { max: maxPhotos })}</p>
      </div>

      {error && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-[var(--danger-text)]">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      <div className="flex gap-2 justify-end">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-xl border border-[var(--border)] text-sm text-[var(--fg-muted)] hover:bg-[var(--card-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        >
          {t('cancel')}
        </button>
        <button
          type="submit"
          disabled={uploading || create.isPending}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-medium disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        >
          {create.isPending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {create.isPending ? t('submitting') : uploading ? t('uploading') : t('submit')}
        </button>
      </div>
    </form>
  )
}
