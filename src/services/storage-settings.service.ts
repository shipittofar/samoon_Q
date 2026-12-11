/**
 * Upload and object-storage settings (platform superusers only):
 * GET/PUT/DELETE /platform/storage/ and POST /platform/storage/test/.
 *
 * The storage keys never pass through here: they stay in the server .env and
 * the API only says whether each one is set.
 */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'

export interface StorageConnection {
  endpointUrl: string
  bucketName: string
  region: string
  publicBaseUrl: string
}

export interface PurposeRules {
  maxMb?: number
  types?: string[]
  maxDimension?: number
}

export interface StorageSettings {
  connection?: Partial<StorageConnection>
  purposes?: Record<string, PurposeRules>
  images?: { webpQuality?: number }
  reviews?: { maxPhotos?: number }
}

export interface PurposeDefaults {
  maxMb: number
  types: string[]
  maxDimension: number
  image: boolean
  public: boolean
}

export interface StorageAdminView {
  settings: StorageSettings
  updatedAt: string | null
  connection: StorageConnection
  envConnection: StorageConnection
  keys: { accessKeySet: boolean; secretKeySet: boolean }
  uploadsDirect: boolean
  defaults: { purposes: Record<string, PurposeDefaults>; webpQuality: number; reviewMaxPhotos: number }
  limits: { maxMb: number; dimension: [number, number]; quality: [number, number]; reviewPhotos: number }
}

export interface ConnectionTestResult {
  ok: boolean
  code: string
  message: string
}

export const STORAGE_SETTINGS_QUERY_KEY = ['platform', 'storage-settings'] as const

export const storageSettingsService = {
  async get(): Promise<StorageAdminView> {
    const { data } = await api.get<StorageAdminView>(ENDPOINTS.STORAGE_SETTINGS)
    return data
  },
  async save(settings: StorageSettings, opts: { reason?: string; force?: boolean } = {}): Promise<StorageAdminView> {
    const { data } = await api.put<StorageAdminView>(ENDPOINTS.STORAGE_SETTINGS, {
      settings,
      reason: opts.reason ?? '',
      force: opts.force === true,
    })
    return data
  },
  async reset(): Promise<StorageAdminView> {
    const { data } = await api.delete<StorageAdminView>(ENDPOINTS.STORAGE_SETTINGS)
    return data
  },
  async testConnection(connection?: Partial<StorageConnection>): Promise<ConnectionTestResult> {
    const { data } = await api.post<ConnectionTestResult>(ENDPOINTS.STORAGE_CONNECTION_TEST, connection ? { connection } : {})
    return data
  },
}
