import type { UploadPurpose, UploadSession } from '@/types/upload'

/** Value held in forms before / during upload. File stays local — never persisted globally. */
export interface ImageFieldValue {
  /** Newly selected file pending upload on submit (or explicit Upload). */
  file: File | null
  /** Existing CDN URL from the server (edit mode). */
  existingUrl: string
  /** User explicitly removed the existing image. */
  cleared: boolean
  /** A ready-made picture picked instead of a file; copied for the business on save. */
  library?: { asset: string; url: string; name: string }
}

export const EMPTY_IMAGE_FIELD: ImageFieldValue = {
  file: null,
  existingUrl: '',
  cleared: false,
}

export interface ImageUploaderProps {
  value: ImageFieldValue
  onChange: (value: ImageFieldValue) => void
  label?: string
  error?: string | null
  disabled?: boolean
  id?: string
  hint?: string
  uploadLabel?: string
  changeLabel?: string
  removeLabel?: string
  previewLabel?: string
  className?: string
  /** 'tile': a framed box that also takes a dropped file; the picture fills it. */
  variant?: 'default' | 'tile'
  /** Shape of the tile, e.g. 'aspect-video'. */
  tileClassName?: string
  purpose?: UploadPurpose
  session?: UploadSession | null
  onRetry?: () => void
  onCancelUpload?: () => void
}
