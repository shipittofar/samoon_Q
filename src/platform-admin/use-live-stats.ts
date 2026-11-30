'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { getLiveStats, loadLiveStats, subscribeLiveStats, type LiveStatsState } from './live-stats'

/** Loads the live platform numbers on mount and re-renders when they change. */
export function useLiveStats(): LiveStatsState {
  const snapshot = useSyncExternalStore(subscribeLiveStats, getLiveStats, getLiveStats)
  useEffect(() => {
    if (getLiveStats().status === 'idle') void loadLiveStats()
  }, [])
  return snapshot
}
