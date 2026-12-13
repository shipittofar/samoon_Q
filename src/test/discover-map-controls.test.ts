/**
 * Discover phone map view — floating control sizes come from Platform
 * Configuration (maps.discover_*), clamped to safe limits.
 */
import { describe, it, expect, vi } from 'vitest'

async function fresh() {
  vi.resetModules()
  const config = await import('@/config')
  const { readDiscoverControlSizes } = await import('@/lib/maps/config')
  return { ...config, readDiscoverControlSizes }
}

const actor = { id: 'test-admin', name: 'Test Admin' }

describe('discover map control sizes', () => {
  it('fields are registered in the maps module with defaults', async () => {
    const { platformConfigurationRegistry, readDiscoverControlSizes } = await fresh()
    for (const id of ['maps.discover_button_size', 'maps.discover_icon_size', 'maps.discover_search_height']) {
      expect(platformConfigurationRegistry.getField(id)).toBeDefined()
    }
    expect(readDiscoverControlSizes()).toEqual({ buttonSize: 40, iconSize: 18, searchHeight: 44 })
  })

  it('follows values saved in Platform Configuration', async () => {
    const { configurationService, readDiscoverControlSizes } = await fresh()
    configurationService.updateField({ fieldId: 'maps.discover_button_size', value: 52, level: 'platform', scope: {}, actor })
    configurationService.updateField({ fieldId: 'maps.discover_icon_size', value: 24, level: 'platform', scope: {}, actor })
    configurationService.updateField({ fieldId: 'maps.discover_search_height', value: 50, level: 'platform', scope: {}, actor })
    expect(readDiscoverControlSizes()).toEqual({ buttonSize: 52, iconSize: 24, searchHeight: 50 })
  })
})
