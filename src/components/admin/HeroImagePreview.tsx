'use client'

import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Loader2, Trash2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/Button'
import { cn } from '@/utils'
import { resolveMediaUrl } from '@/utils/media-url'
import { PLATFORM_HERO_OVERLAY } from '@/components/home/PlatformHeroOverlay'
import { HERO_FRAMES, checkHeroImage, type HeroFrame } from '@/lib/hero-image-guide'
import { acceptAttributeForPurpose, validateUploadFile } from '@/lib/upload-validation'
import { DirectUploadError, toUploadError } from '@/lib/upload-errors'
import { persistableMediaUrl } from '@/lib/image-asset-write'
import { uploadService } from '@/services/upload.service'
import { createUploadIdempotencyKey, type UploadPurpose } from '@/types/upload'
import type { HeroBackgroundImage, HeroObjectPosition } from '@/types/website-builder'

/** Plain (ungrouped) digits in the page language: ۲۳۴۰, not ۲٬۳۴۰. */
export function useSizeNumber(): (n: number) => string {
  const locale = useLocale()
  return (n) => new Intl.NumberFormat(locale, { useGrouping: false }).format(n)
}

/** One screen, drawn at its real size and scaled down, so crop and text match the page. */
function ScreenPreview({
  frame,
  src,
  position,
  scale,
}: {
  frame: HeroFrame
  src: string
  position: HeroObjectPosition
  scale: number
}) {
  const t = useTranslations('console')
  const tHome = useTranslations('home')
  const num = useSizeNumber()
  const [natural, setNatural] = useState<{ src: string; width: number; height: number } | null>(null)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const { screen } = HERO_FRAMES[frame]
  const size = natural?.src === src ? natural : null
  const check = size ? checkHeroImage(size.width, size.height, frame) : null

  return (
    <figure className="min-w-0 space-y-2" data-testid={`hero-preview-${frame}`}>
      <figcaption className="text-xs font-medium text-[var(--fg)]">
        {t(frame === 'mobile' ? 'heroPreviewMobile' : 'heroPreviewDesktop')}
      </figcaption>
      <div
        className={cn(
          'relative overflow-hidden border-[var(--border-strong,var(--border))] bg-zinc-900',
          frame === 'mobile' ? 'rounded-2xl border-4' : 'rounded-lg border-2',
        )}
        style={{ width: screen.width * scale, height: screen.height * scale, boxSizing: 'content-box' }}
      >
        <div
          className="absolute top-0"
          style={{
            width: screen.width,
            height: screen.height,
            // Physical on purpose: it is scaled from its top left corner.
            left: 0,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          {/* The full file on purpose: its real size is what the check reads. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            style={{ objectPosition: position }}
            onLoad={(e) =>
              setNatural({ src, width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })
            }
            onError={() => setFailedSrc(src)}
          />
          {PLATFORM_HERO_OVERLAY}
          <div
            aria-hidden="true"
            className={cn(
              'absolute inset-x-0 font-bold leading-[1.1] text-white',
              frame === 'mobile' ? 'top-36 px-4 text-5xl' : 'top-44 px-20 text-7xl',
            )}
          >
            {tHome('heroHeadingLine1')}
            <span className="block text-orange-400">{tHome('heroHeadingHighlight')}</span>
            {tHome('heroHeadingLine2')}
          </div>
        </div>
      </div>
      <div className="space-y-1 text-xs" aria-live="polite">
        {failedSrc === src && <p className="text-[var(--danger-text)]">{t('heroPreviewFailed')}</p>}
        {size && check && (
          <>
            <p className="text-[var(--fg-muted)]">
              {t('heroImageActualSize', { width: num(size.width), height: num(size.height) })}
            </p>
            <p
              className={cn(
                'font-medium',
                check.quality === 'good' && 'text-[var(--success-text)]',
                check.quality === 'fair' && 'text-[var(--warning-text)]',
                check.quality === 'poor' && 'text-[var(--danger-text)]',
              )}
            >
              {t(`heroImageQuality.${check.quality}`)}
            </p>
            {check.hiddenSide && check.hiddenPercent >= 10 && (
              <p className="text-[var(--fg-muted)]">
                {t(check.hiddenSide === 'sides' ? 'heroImageHiddenSides' : 'heroImageHiddenTopBottom', {
                  percent: num(check.hiddenPercent),
                })}
              </p>
            )}
          </>
        )}
      </div>
    </figure>
  )
}

export interface HeroImagePreviewProps {
  image: HeroBackgroundImage
  purpose: UploadPurpose
  entityType?: string
  entityId?: string
  onChange: (patch: Partial<HeroBackgroundImage>) => void
}

/** Phone + desktop preview of one homepage picture, with its separate phone picture. */
export function HeroImagePreview({ image, purpose, entityType, entityId, onChange }: HeroImagePreviewProps) {
  const t = useTranslations('console')
  const inputRef = useRef<HTMLInputElement>(null)
  const controllerRef = useRef<AbortController | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const [percent, setPercent] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const uploading = percent !== null

  useEffect(() => () => controllerRef.current?.abort(), [])

  const upload = async (file: File | undefined) => {
    if (!file || controllerRef.current) return
    const validation = validateUploadFile(file, purpose)
    if (!validation.valid) {
      setError(t(validation.errorKey === 'fileTooLarge' ? 'heroBackgroundTooLarge' : 'heroBackgroundUnsupportedType'))
      return
    }
    const controller = new AbortController()
    controllerRef.current = controller
    setError(null)
    setPercent(0)
    try {
      const asset = await uploadService.uploadFile({
        file,
        purpose,
        entityType,
        entityId,
        idempotencyKey: createUploadIdempotencyKey(),
        signal: controller.signal,
        onSession: (session) => {
          if (!controller.signal.aborted) setPercent(session.progress.percent)
        },
      })
      if (controller.signal.aborted) return
      const src = persistableMediaUrl(asset.url)
      if (!src || !asset.assetId) {
        setError(t('uploadErrorProcessing'))
        return
      }
      onChangeRef.current({ mobileSrc: src, mobileAssetId: asset.assetId })
    } catch (err) {
      if (controller.signal.aborted) return
      const mapped = err instanceof DirectUploadError ? err.uploadError : toUploadError(err)
      setError(t(mapped.messageKey))
    } finally {
      controllerRef.current = null
      if (!controller.signal.aborted) setPercent(null)
    }
  }

  const desktopPosition = image.objectPosition ?? 'center'

  return (
    <div className="space-y-3 border-t border-[var(--border)] pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          leftIcon={uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
        >
          {uploading
            ? t('uploadPhaseUploading', { percent })
            : t(image.mobileSrc ? 'heroMobileImageChange' : 'heroMobileImageAdd')}
        </Button>
        {image.mobileSrc && !uploading && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onChange({ mobileSrc: undefined, mobileAssetId: undefined })}
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
          >
            {t('heroMobileImageRemove')}
          </Button>
        )}
        <input
          ref={inputRef}
          type="file"
          data-testid="hero-mobile-input"
          aria-label={t('heroMobileImageAdd')}
          accept={acceptAttributeForPurpose(purpose)}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            void upload(file)
          }}
        />
      </div>
      {!image.mobileSrc && <p className="text-xs text-[var(--fg-muted)]">{t('heroMobileImageMissing')}</p>}
      {error && (
        <p className="text-xs text-[var(--danger-text)]" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-start gap-6">
        <div className="w-44">
          <ScreenPreview
            frame="mobile"
            src={resolveMediaUrl(image.mobileSrc || image.src)}
            position={image.objectPositionMobile ?? desktopPosition}
            scale={0.42}
          />
        </div>
        <div className="w-64">
          <ScreenPreview frame="desktop" src={resolveMediaUrl(image.src)} position={desktopPosition} scale={0.17} />
        </div>
      </div>
    </div>
  )
}
