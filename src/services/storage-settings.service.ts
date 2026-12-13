/**
 * Upload and object-storage settings (platform superusers only):
 * GET/PUT/DELETE /platform/storage/, POST /platform/storage/test/ and
 * GET/POST /platform/storage/cors/ (whether the website may upload to the bucket).
 *
 * The storage keys are write-only: saveKeys sends them once (stored encrypted
 * on the server); no answer ever contains a key, only whether keys are set,
 * where from, and the access key's last four characters.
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
  keys: StorageKeysStatus
  /** The website addresses the bucket's CORS must allow (from the server settings). */
  siteOrigins?: string[]
  uploadsDirect: boolean
  /** After a save that changed the bucket or keys: the bucket CORS set-up. */
  corsSetup?: CorsSetupResult
  defaults: { purposes: Record<string, PurposeDefaults>; webpQuality: number; reviewMaxPhotos: number }
  limits: { maxMb: number; dimension: [number, number]; quality: [number, number]; reviewPhotos: number }
}

export interface StorageKeysStatus {
  accessKeySet: boolean
  secretKeySet: boolean
  /** 'panel' = entered here, 'env' = server .env, null = none. */
  source: 'panel' | 'env' | null
  accessKeyHint: string
  panelKeysSaved: boolean
  /** Saved here but the server cannot read them (its encryption key changed). */
  panelKeysUnreadable: boolean
  updatedAt: string | null
}

export interface CorsStatus {
  /** ok: the website may upload; missing: no rules; incomplete: some address left out; unknown: unreadable. */
  state: 'ok' | 'missing' | 'incomplete' | 'unknown'
  missingOrigins: string[]
  origins: string[]
}

export interface CorsSetupResult {
  ok: boolean
  /** ok | already | keys_missing | bucket_missing | AccessDenied | unreachable | unknown | error … */
  code: string
  message: string
  cors?: CorsStatus
}

export interface ConnectionTestResult {
  ok: boolean
  code: string
  message: string
  cors?: CorsStatus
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
  /** Save both keys (tested against the bucket in use unless force). */
  async saveKeys(accessKey: string, secretKey: string, opts: { force?: boolean } = {}): Promise<StorageAdminView> {
    const { data } = await api.put<StorageAdminView>(ENDPOINTS.STORAGE_KEYS, { accessKey, secretKey, force: opts.force === true })
    return data
  },
  /** Remove the keys saved here; the server .env keys are used again. */
  async clearKeys(): Promise<StorageAdminView> {
    const { data } = await api.delete<StorageAdminView>(ENDPOINTS.STORAGE_KEYS)
    return data
  },
  async corsStatus(): Promise<CorsStatus> {
    const { data } = await api.get<CorsStatus>(ENDPOINTS.STORAGE_CORS)
    return data
  },
  /** Set the bucket CORS so the website can upload (other rules are kept). */
  async applyCors(): Promise<CorsSetupResult> {
    const { data } = await api.post<CorsSetupResult>(ENDPOINTS.STORAGE_CORS)
    return data
  },
  async testConnection(connection?: Partial<StorageConnection>): Promise<ConnectionTestResult> {
    const { data } = await api.post<ConnectionTestResult>(ENDPOINTS.STORAGE_CONNECTION_TEST, connection ? { connection } : {})
    return data
  },
}
