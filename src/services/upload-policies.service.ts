/**
 * The upload rules in use (GET /platform/upload-policies/, public): size and
 * file types per upload purpose and the review photo limit, as platform
 * superusers set them. Loaded once a minute at most; a failed read keeps the
 * built-in rules (the server checks every upload again anyway).
 */
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { setServerUploadPolicies, type ServerUploadPolicy } from '@/lib/upload-validation'
import { setServerMediaBaseUrl } from '@/utils/media-url'
import { MAX_REVIEW_PHOTOS } from '@/types/business-review'

export interface UploadPoliciesResponse {
  purposes: Record<string, ServerUploadPolicy & { maxDimension?: number }>
  reviewMaxPhotos: number
  /** Where stored files are served from (the console's storage connection). */
  mediaBaseUrl?: string
}

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const FRESH_MS = 60_000

export const UPLOAD_POLICIES_QUERY_KEY = ['upload-policies'] as const

let last: { at: number; value: UploadPoliciesResponse | null } | null = null
let pending: Promise<UploadPoliciesResponse | null> | null = null

/** Read the rules (cached for a minute) and apply them to upload checks. */
export function loadUploadPolicies(force = false): Promise<UploadPoliciesResponse | null> {
  if (USE_MOCK) return Promise.resolve(null)
  if (!force && last && Date.now() - last.at < FRESH_MS) return Promise.resolve(last.value)
  if (pending) return pending
  pending = api
    .get<UploadPoliciesResponse>(ENDPOINTS.UPLOAD_POLICIES)
    .then(({ data }) => {
      setServerUploadPolicies(data?.purposes)
      setServerMediaBaseUrl(data?.mediaBaseUrl)
      last = { at: Date.now(), value: data ?? null }
      return last.value
    })
    .catch(() => {
      // Keep whatever rules we have; try again on the next upload.
      return last?.value ?? null
    })
    .finally(() => {
      pending = null
    })
  return pending
}

/** Forget the cached rules (after a superuser saves new ones; tests). */
export function resetUploadPoliciesCache(): void {
  last = null
  pending = null
}

/** The rules for components (re-renders file pickers when they arrive). */
export function useUploadPolicies() {
  return useQuery({
    queryKey: UPLOAD_POLICIES_QUERY_KEY,
    queryFn: () => loadUploadPolicies(),
    staleTime: FRESH_MS,
  })
}

/** Loads the rules once and re-renders when they arrive (no query client needed). */
export function useUploadPoliciesLoaded(): boolean {
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    let live = true
    void loadUploadPolicies().then(() => {
      if (live) setLoaded(true)
    })
    return () => {
      live = false
    }
  }, [])
  return loaded
}

/** How many photos a customer may attach to one review. */
export function useReviewMaxPhotos(): number {
  const { data } = useUploadPolicies()
  return typeof data?.reviewMaxPhotos === 'number' ? data.reviewMaxPhotos : MAX_REVIEW_PHOTOS
}
