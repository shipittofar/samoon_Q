// Business-level reviews — distinct from menu-item Review type in src/types/index.ts

export type ReviewStatus = 'published' | 'pending' | 'hidden' | 'spam' | 'deleted' | 'rejected'

export interface OwnerReply {
  id: string
  text: string
  authorName: string
  created_at: string
  updated_at?: string
}

export interface BusinessReview {
  id: string
  tenantId: string
  branchId?: string
  customerId?: string
  customerName: string
  avatar?: string
  rating: number
  title?: string
  comment: string
  /** Optimized URLs of the visible photos. */
  images?: string[]
  /** Photos with ids; the business also gets the ones it hid (hidden: true). */
  photos?: ReviewPhoto[]
  visitDate?: string
  visitType?: 'dine_in' | 'takeaway' | 'delivery'
  created_at: string
  updated_at: string
  ownerReply?: OwnerReply
  helpfulCount: number
  verifiedVisit: boolean
  status: ReviewStatus
  language?: string
  pinned?: boolean
}

export interface ReviewPhoto {
  id: string
  url: string
  thumbnailUrl?: string
  hidden: boolean
}

/** Photos a customer may add to one review. */
export const MAX_REVIEW_PHOTOS = 4

export interface RatingDistribution {
  star: number
  count: number
  percentage: number
}

export interface RatingBreakdownData {
  average: number
  total: number
  distribution: RatingDistribution[]
  recentAverage?: number
  weightedAverage?: number
}

export interface BusinessReviewFilters {
  sort: 'newest' | 'highest' | 'lowest' | 'most_helpful'
  verified: boolean
  withPhotos: boolean
  branchId?: string
  language?: string
  rating?: number
  /** Console only (needs reviews.view): 'all' or one status; the public sees published reviews. */
  status?: 'all' | ReviewStatus
}

export const DEFAULT_REVIEW_FILTERS: BusinessReviewFilters = {
  sort: 'newest',
  verified: false,
  withPhotos: false,
}

export interface BusinessReviewsResponse {
  reviews: BusinessReview[]
  total: number
  breakdown: RatingBreakdownData
}

export interface CreateBusinessReviewPayload {
  tenantId: string
  branchId?: string
  rating: number
  title?: string
  comment: string
  images?: string[]
  /** review_photo upload ids, at most MAX_REVIEW_PHOTOS; replaces the review's photos. */
  photoAssetIds?: string[]
  visitDate?: string
  visitType?: BusinessReview['visitType']
  language?: string
}

/** Where the business is reviewed on other sites (Google Maps, TripAdvisor…). */
export type ExternalReviewPlatform =
  | 'google' | 'tripadvisor' | 'balad' | 'neshan' | 'snappfood' | 'foursquare' | 'yelp' | 'facebook' | 'instagram' | 'other'

export const EXTERNAL_REVIEW_PLATFORMS: ExternalReviewPlatform[] = [
  'google', 'tripadvisor', 'balad', 'neshan', 'snappfood', 'foursquare', 'yelp', 'facebook', 'instagram', 'other',
]

export interface ExternalReviewLink {
  id?: string
  branchId?: string | null
  platform: ExternalReviewPlatform
  /** Shown name (the platform's, or the owner's for 'other'). */
  label: string
  url: string
  /** As listed on that site, entered by the business (optional). */
  rating?: number | null
  reviewCount?: number | null
  updated_at?: string
}

export interface ReviewAnalytics {
  averageRating: number
  totalReviews: number
  reviewsThisMonth: number
  trend: 'up' | 'down' | 'stable'
  trendDelta: number
  replyRate: number
  avgReplyTimeHours: number
  breakdown: RatingDistribution[]
  topKeywords: { word: string; count: number }[]
  monthlyAverages: { month: string; average: number; count: number }[]
}
