/** The periods the console analytics pages offer, in months, as rolling days up to now. */
export const ANALYTICS_MONTHS = [1, 3, 6, 9, 12] as const
export type AnalyticsMonths = (typeof ANALYTICS_MONTHS)[number]

const DAYS: Record<AnalyticsMonths, number> = { 1: 30, 3: 90, 6: 180, 9: 270, 12: 365 }

export function analyticsPeriodDays(months: AnalyticsMonths): number {
  return DAYS[months]
}

/** Query params for a period. One month is the backend's own default, so it sends none. */
export function analyticsPeriodParams(months: AnalyticsMonths): { dateFrom?: string } {
  if (months === 1) return {}
  return { dateFrom: new Date(Date.now() - DAYS[months] * 86_400_000).toISOString() }
}
