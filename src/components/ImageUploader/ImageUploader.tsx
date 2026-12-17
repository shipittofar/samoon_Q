'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Image from 'next/image'
import { ImagePlus, Trash2, Upload, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/Button'
import { cn } from '@/utils'
import { acceptAttributeForPurpose } from '@/lib/upload-validation'
import { useUploadPoliciesLoaded } from '@/services/upload-policies.service'
import { validateImageFileForPurpose } from './validation'
import type { ImageUploaderProps } from './types'

export function ImageUploader({
  value,
  onChange,
  label,
  error: externalError,
  disabled = false,
  id,
  hint,
  uploadLabel,
  changeLabel,
  removeLabel,
  previewLabel,
  className,
  purpose = 'menu_item',
  variant = 'default',
  tileClassName = 'aspect-video',
  session,
  onRetry,
  onCancelUpload,
}: ImageUploaderProps) {
  const t = useTranslations('console')
  useUploadPoliciesLoaded()
  const generatedId = useId()
  const inputId = id ?? generatedId
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const [blobPreview, setBlobPreview] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)

  const displayUrl = value.file
    ? blobPreview
    : value.library
      ? value.library.url
      : value.cleared
        ? null
        : value.existingUrl || null

  useEffect(() => {
    if (!value.file) {
      setBlobPreview(null)
      return
    }
    const url = URL.createObjectURL(value.file)
    setBlobPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [value.file])

  const sessionError = session?.error ? t(session.error.messageKey) : null
  const error = externalError ?? localError ?? sessionError

  const takeFile = (file: File | undefined) => {
    if (!file) return

    const result = validateImageFileForPurpose(file, purpose)
    if (!result.valid) {
      const message =
        result.errorKey === 'unsupportedFileType'
          ? t('menuImageUnsupportedType')
          : result.errorKey === 'invalidExtension'
            ? t('menuImageInvalidExtension')
            : t('menuImageTooLarge')
      setLocalError(message)
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    setLocalError(null)
    // Valid replacement invalidates any in-flight upload before the parent stores the new File.
    onCancelUpload?.()
    onChange({ existingUrl: value.existingUrl, file, cleared: false })
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => takeFile(e.target.files?.[0])

  const handleRemove = () => {
    setLocalError(null)
    onCancelUpload?.()
    onChange({ file: null, existingUrl: value.existingUrl, cleared: true })
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handlePick = () => {
    if (!disabled) fileInputRef.current?.click()
  }

  const filename = value.file?.name ?? value.library?.name ?? (displayUrl && !value.cleared ? displayUrl.split('/').pop() : null)
  const uploading = session?.status === 'LOCAL' || session?.status === 'UPLOADING' || session?.status === 'INITIATING'
  const processing = session?.status === 'PROCESSING' || session?.status === 'UPLOADED'
  const failed = session?.status === 'FAILED' || session?.status === 'EXPIRED'
  const percent = session?.progress.percent ?? 0
  const phaseLabel = processing
    ? t('uploadPhaseProcessing')
    : uploading
      ? t('uploadPhaseUploading', { percent })
      : null

  if (variant === 'tile') {
    const name = label ?? uploadLabel ?? t('uploadImage')
    return (
      <div className={cn('min-w-0 space-y-1.5', className)}>
        {label && <p className="text-sm font-medium text-[var(--fg)]">{label}</p>}
        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          accept={acceptAttributeForPurpose(purpose)}
          className="sr-only"
          tabIndex={-1}
          disabled={disabled}
          onChange={handleFileChange}
          aria-label={name}
        />
        <div
          className={cn(
            'relative w-full overflow-hidden rounded-xl border bg-[var(--card-hover)] transition-colors',
            displayUrl ? 'border-[var(--border)]' : 'border-dashed border-[var(--border-strong)]',
            dragging && 'border-[var(--accent)] bg-[var(--accent-subtle)]',
            tileClassName,
          )}
          onDragOver={(e) => {
            e.preventDefault()
            if (!disabled) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            if (!disabled) takeFile(e.dataTransfer.files?.[0])
          }}
        >
          {displayUrl ? (
            <>
              <Image
                src={displayUrl}
                alt={name}
                fill
                className="object-cover"
                sizes="(max-width: 768px) 100vw, 480px"
                unoptimized={displayUrl.startsWith('blob:')}
              />
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-gradient-to-t from-black/60 to-transparent p-2 pt-6">
                <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={handlePick} aria-label={`${changeLabel ?? t('changeImage')}: ${name}`}>
                  {changeLabel ?? t('changeImage')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon-sm"
                  disabled={disabled}
                  onClick={handleRemove}
                  aria-label={`${removeLabel ?? t('removeImage')}: ${name}`}
                  className="text-[var(--danger-text)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={handlePick}
              aria-label={`${uploadLabel ?? t('uploadImage')}: ${name}`}
              className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-xl p-2 text-xs text-[var(--fg-muted)] hover:bg-[var(--accent-subtle)] hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
            >
              <ImagePlus className="h-5 w-5" aria-hidden="true" />
              {uploadLabel ?? t('uploadImage')}
            </button>
          )}
        </div>
        {error ? (
          <p className="text-xs text-[var(--danger-text)]" role="alert">{error}</p>
        ) : hint ? (
          <p className="text-xs text-[var(--fg-muted)]">{hint}</p>
        ) : null}
      </div>
    )
  }

  return (
    <div className={cn('space-y-2', className)}>
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-[var(--fg)]">
          {label}
        </label>
      )}

      <input
        ref={fileInputRef}
        id={inputId}
        type="file"
        accept={acceptAttributeForPurpose(purpose)}
        className="sr-only"
        disabled={disabled}
        onChange={handleFileChange}
        aria-label={uploadLabel ?? t('uploadImage')}
      />

      {!displayUrl ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled}
          onClick={handlePick}
          leftIcon={<Upload className="h-3.5 w-3.5"/>}
        >
          {uploadLabel ?? t('uploadImage')}
        </Button>
      ) : (
        <div className="space-y-2">
          <p className="text-xs font-medium text-[var(--fg-muted)]">{previewLabel ?? t('imagePreview')}</p>
          <div className="relative h-36 w-full max-w-xs overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card-hover)]">
            <Image
              src={displayUrl}
              alt={filename ?? 'preview'}
              fill
              className="object-cover"
              sizes="(max-width: 768px) 100vw, 320px"
              unoptimized={displayUrl.startsWith('blob:')}
            />
            {(uploading || processing) && (
              <div
                className="absolute inset-x-0 bottom-0 bg-black/50 px-2 py-1 text-[10px] text-white"
                role="status"
                aria-live="polite"
                aria-busy="true"
              >
                {phaseLabel}
                <div className="mt-1 h-1 rounded bg-white/30">
                  <div
                    className="h-1 rounded bg-white"
                    style={{ width: `${processing ? 100 : percent}%` }}
                  />
                </div>
              </div>
            )}
          </div>
          {filename && (
            <p className="text-xs text-[var(--fg-muted)] truncate max-w-xs" title={filename}>
              {filename}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={handlePick}
            >
              {changeLabel ?? t('changeImage')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={handleRemove}
              leftIcon={<X className="h-3.5 w-3.5"/>}
              className="text-[var(--danger-text)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-subtle)]"
            >
              {removeLabel ?? t('removeImage')}
            </Button>
            {failed && onRetry && (
              <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={onRetry}>
                {t('uploadRetry')}
              </Button>
            )}
            {(uploading || processing) && onCancelUpload && (
              <Button type="button" variant="ghost" size="sm" onClick={onCancelUpload}>
                {t('uploadCancel')}
              </Button>
            )}
          </div>
        </div>
      )}

      {error && (
        <p className="text-xs text-[var(--danger-text)]" role="alert">
          {error}
        </p>
      )}
      {!displayUrl && !error && (
        <p className="text-xs text-[var(--fg-muted)]">{hint ?? t('menuImageFormatHint')}</p>
      )}
    </div>
  )
}
