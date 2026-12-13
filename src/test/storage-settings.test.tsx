/**
 * Upload & storage settings: the server's upload rules replace the built-in
 * ones, and the superuser page shows key status only, saves what changed,
 * and lets a refused connection be saved on purpose.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import { getUploadPolicy, setServerUploadPolicies, validateUploadFile } from '@/lib/upload-validation'
import type { StorageAdminView } from '@/services/storage-settings.service'

const { service } = vi.hoisted(() => ({
  service: {
    get: vi.fn(), save: vi.fn(), reset: vi.fn(), testConnection: vi.fn(), saveKeys: vi.fn(), clearKeys: vi.fn(),
    corsStatus: vi.fn(), applyCors: vi.fn(),
  },
}))
vi.mock('@/services/storage-settings.service', () => ({
  STORAGE_SETTINGS_QUERY_KEY: ['platform', 'storage-settings'],
  storageSettingsService: service,
}))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ usePathname: () => '/console/platform/storage', useRouter: () => ({ push: vi.fn() }) }))

import PlatformStoragePage from '@/app/console/platform/storage/page'

const VIEW: StorageAdminView = {
  settings: {},
  updatedAt: null,
  connection: { endpointUrl: 'https://samoon.s3.ir-thr-at1.arvanstorage.ir', bucketName: 'samoon', region: 'default', publicBaseUrl: '' },
  envConnection: { endpointUrl: 'https://samoon.s3.ir-thr-at1.arvanstorage.ir', bucketName: 'samoon', region: 'default', publicBaseUrl: '' },
  keys: {
    accessKeySet: true, secretKeySet: false, source: 'env', accessKeyHint: '',
    panelKeysSaved: false, panelKeysUnreadable: false, updatedAt: null,
  },
  siteOrigins: ['https://kadover.ir'],
  uploadsDirect: true,
  defaults: {
    purposes: {
      menu_item: { maxMb: 10, types: ['image/gif', 'image/jpeg', 'image/png', 'image/webp'], maxDimension: 1600, image: true, public: true },
      menu_source: { maxMb: 25, types: ['application/pdf'], maxDimension: 0, image: false, public: false },
    },
    webpQuality: 80,
    reviewMaxPhotos: 4,
  },
  limits: { maxMb: 100, dimension: [400, 4000], quality: [40, 100], reviewPhotos: 10 },
}

function wrap(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Tehran">
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
}

const file = (name: string, type: string, size: number) => new File([new Uint8Array(size)], name, { type })

describe('server upload rules', () => {
  afterEach(() => setServerUploadPolicies({}))

  it('replace the built-in rules for the purposes the server sends', () => {
    expect(validateUploadFile(file('a.webp', 'image/webp', 10), 'menu_item').valid).toBe(false)
    setServerUploadPolicies({
      menu_item: { maxBytes: 2 * 1024 * 1024, allowedMimeTypes: ['image/webp'], allowedExtensions: ['webp'] },
      not_a_purpose: { maxBytes: 1, allowedMimeTypes: [], allowedExtensions: [] },
    })
    expect(getUploadPolicy('menu_item').allowedExtensions).toEqual(['.webp'])
    expect(validateUploadFile(file('a.webp', 'image/webp', 10), 'menu_item').valid).toBe(true)
    expect(validateUploadFile(file('a.jpg', 'image/jpeg', 10), 'menu_item').valid).toBe(false)
    expect(validateUploadFile(file('a.webp', 'image/webp', 3 * 1024 * 1024), 'menu_item').errorKey).toBe('fileTooLarge')
    // Others keep the built-in rules.
    expect(getUploadPolicy('tenant_logo').maxBytes).toBe(5 * 1024 * 1024)
  })
})

describe('storage settings page', { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks()
    service.get.mockResolvedValue(VIEW)
  })

  it('shows whether each key is set; key fields start empty and are password fields', async () => {
    wrap(<PlatformStoragePage />)
    expect(await screen.findByText('Access key: set')).toBeTruthy()
    expect(screen.getByText('Secret key: not set')).toBeTruthy()
    expect(screen.getByText('In use: server .env')).toBeTruthy()
    const fields = document.querySelectorAll<HTMLInputElement>('input[type="password"]')
    expect(fields).toHaveLength(2)
    fields.forEach((f) => expect(f.value).toBe(''))
    expect(screen.getByRole('button', { name: 'Save keys' }).hasAttribute('disabled')).toBe(true)
    expect(screen.queryByRole('button', { name: 'Remove keys entered here' })).toBeNull()
  })

  it('saves both keys, clears the fields, and shows only the hint', async () => {
    service.saveKeys.mockResolvedValue({
      ...VIEW,
      keys: { ...VIEW.keys, secretKeySet: true, source: 'panel', accessKeyHint: '1234', panelKeysSaved: true },
    })
    wrap(<PlatformStoragePage />)
    fireEvent.change(await screen.findByLabelText('Access key'), { target: { value: 'NEWACCESS1234' } })
    fireEvent.change(screen.getByLabelText('Secret key'), { target: { value: 'new-secret-value' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save keys' }))
    await waitFor(() => expect(service.saveKeys).toHaveBeenCalledWith('NEWACCESS1234', 'new-secret-value', { force: false }))
    expect(await screen.findByText('In use: entered here (access key ••••1234)')).toBeTruthy()
    expect((screen.getByLabelText('Access key') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Secret key') as HTMLInputElement).value).toBe('')
    expect(document.body.textContent).not.toContain('new-secret-value')
    expect(screen.getByRole('button', { name: 'Remove keys entered here' })).toBeTruthy()
  })

  it('offers to save keys that failed the test on purpose', async () => {
    service.saveKeys
      .mockRejectedValueOnce({ response: { data: { keys: ['bad key'], code: 'InvalidAccessKeyId' } } })
      .mockResolvedValueOnce(VIEW)
    wrap(<PlatformStoragePage />)
    fireEvent.change(await screen.findByLabelText('Access key'), { target: { value: 'NEWACCESS1234' } })
    fireEvent.change(screen.getByLabelText('Secret key'), { target: { value: 'new-secret-value' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save keys' }))
    expect(await screen.findByText('The keys were not saved: The access key is not valid.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save anyway' }))
    await waitFor(() => expect(service.saveKeys).toHaveBeenLastCalledWith('NEWACCESS1234', 'new-secret-value', { force: true }))
  })

  it('saves only what changed', async () => {
    service.save.mockResolvedValue({ ...VIEW, updatedAt: '2026-12-12T10:00:00Z' })
    wrap(<PlatformStoragePage />)
    fireEvent.change(await screen.findByLabelText('Max size (MB) — menu_item'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'GIF' }))
    fireEvent.change(screen.getByLabelText(/^WebP quality/), { target: { value: '70' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(service.save).toHaveBeenCalled())
    expect(service.save.mock.calls[0][0]).toEqual({
      purposes: { menu_item: { maxMb: 3, types: ['image/jpeg', 'image/png', 'image/webp'] } },
      images: { webpQuality: 70 },
    })
    expect(service.save.mock.calls[0][1]).toEqual({ reason: '', force: false })
  })

  it('offers to save a connection that failed its test on purpose', async () => {
    service.save
      .mockRejectedValueOnce({ response: { data: { connection: ['The bucket was not found at this endpoint.'], code: '404' } } })
      .mockResolvedValueOnce(VIEW)
    wrap(<PlatformStoragePage />)
    fireEvent.change(await screen.findByLabelText(/^Bucket name/), { target: { value: 'other-bucket' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save anyway' }))
    await waitFor(() => expect(service.save).toHaveBeenCalledTimes(2))
    expect(service.save.mock.calls[1][0]).toEqual({ connection: { bucketName: 'other-bucket' } })
    expect(service.save.mock.calls[1][1].force).toBe(true)
  })

  it('tests the connection being typed', async () => {
    service.testConnection.mockResolvedValue({ ok: true, code: 'ok', message: '' })
    wrap(<PlatformStoragePage />)
    fireEvent.change(await screen.findByLabelText(/^Bucket name/), { target: { value: 'try-bucket' } })
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }))
    expect(await screen.findByText('Connected: the keys can open this bucket.')).toBeTruthy()
    expect(service.testConnection).toHaveBeenCalledWith({ bucketName: 'try-bucket' })
  })
})

describe('bucket CORS', { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks()
    service.get.mockResolvedValue(VIEW)
  })

  it('shows the website addresses, checks, and sets CORS', async () => {
    service.corsStatus.mockResolvedValue({ state: 'missing', missingOrigins: ['https://kadover.ir'], origins: ['https://kadover.ir'] })
    service.applyCors.mockResolvedValue({
      ok: true, code: 'ok', message: '',
      cors: { state: 'ok', missingOrigins: [], origins: ['https://kadover.ir'] },
    })
    wrap(<PlatformStoragePage />)
    expect(await screen.findByText('https://kadover.ir')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText('No CORS rules')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Set up CORS/ }))
    expect(await screen.findByText('Uploads allowed')).toBeTruthy()
    expect(service.applyCors).toHaveBeenCalledTimes(1)
  })

  it('says why CORS could not be set', async () => {
    service.applyCors.mockResolvedValue({ ok: false, code: 'AccessDenied', message: 'x' })
    wrap(<PlatformStoragePage />)
    fireEvent.click(await screen.findByRole('button', { name: /Set up CORS/ }))
    expect(await screen.findByText(/The keys may not change this bucket's CORS/)).toBeTruthy()
  })

  it('the connection test shows the CORS state', async () => {
    service.testConnection.mockResolvedValue({
      ok: true, code: 'ok', message: '',
      cors: { state: 'incomplete', missingOrigins: ['https://www.kadover.ir'], origins: [] },
    })
    wrap(<PlatformStoragePage />)
    fireEvent.click(await screen.findByRole('button', { name: /Test connection/ }))
    expect(await screen.findByText('Some addresses missing')).toBeTruthy()
    expect(screen.getByText('https://www.kadover.ir')).toBeTruthy()
  })
})

describe('storage settings messages', () => {
  it('exist in every language with the same keys', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]))
    const want = keys((en as Record<string, object>).storageSettings).sort()
    expect(keys((fa as Record<string, object>).storageSettings).sort()).toEqual(want)
    expect(keys((ar as Record<string, object>).storageSettings).sort()).toEqual(want)
  })
})
