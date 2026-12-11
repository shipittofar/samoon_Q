/**
 * Storage Module — P9.0 / Phase C+G
 *
 * Only the frontend media origin lives here. The storage connection (bucket,
 * endpoint, public base URL) and the upload rules (sizes, file types, picture
 * quality) are real server settings, edited at /console/platform/storage.
 */
import { defineField } from '../field'
import { platformConfigurationRegistry } from '../registry'
import type { ConfigModuleDefinition } from '../types'

const PERMISSIONS = { view: 'settings.view', edit: 'settings.manage' }

export const STORAGE_MODULE: ConfigModuleDefinition = {
  id: 'storage',
  name: 'Storage',
  description: 'Media origin used by the site. Storage connection and upload limits: Console → Platform → Upload & storage.',
  category: 'infrastructure',
  group: 'Infrastructure',
  version: '1.0.0',
  icon: 'HardDrive',
  permissions: PERMISSIONS,
  sections: [
    {
      id: 'storage.provider',
      title: 'Media origin',
      fields: [
        defineField({
          id: 'storage.cdn_base_url',
          title: 'CDN Base URL',
          category: 'infrastructure',
          type: 'string',
          default: 'https://cdn.samoon.app',
          permissions: PERMISSIONS,
          inheritance: { level: 'platform', canOverride: false, mode: 'locked', fallback: 'inherit' },
        }),
      ],
    },
  ],
}

platformConfigurationRegistry.register(STORAGE_MODULE)
