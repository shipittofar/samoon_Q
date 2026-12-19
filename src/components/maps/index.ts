'use client'

import dynamic from 'next/dynamic'
import { createElement } from 'react'

export type { MapViewProps, MapMarker, MapAreaCircle, MapAreaPolygon, MapRoute } from './MapView'

const loadMapView = () => import('./MapView')

/** Fetch the map code ahead of time (e.g. when the browser is idle) so opening a map is instant. */
export function preloadMapView(): void {
  void loadMapView()
}

/**
 * Client-only MapView (Leaflet needs `window`). Use this everywhere instead
 * of importing ./MapView directly.
 */
export const MapViewLazy = dynamic(loadMapView, {
  ssr: false,
  loading: () =>
    createElement('div', {
      className: 'h-full min-h-[16rem] w-full animate-pulse rounded-xl border border-[var(--border)] bg-[var(--card-hover)]',
      'aria-busy': true,
    }),
})
