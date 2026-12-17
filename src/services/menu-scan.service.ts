/**
 * AI menu scans (backend menu.services.menu_import): photos of a printed menu
 * are read by an AI provider into a draft; people review and edit it, then
 * apply it to the branch menu. Also the business's service credit that pays
 * for scans, and the superuser's AI providers, scan settings and history.
 */
import { isDirectUploadError } from '@/lib/upload-errors'
import api from './axios.instance'
import type { TextTranslations } from '@/types/category'
import type { PictureReason } from './menu-pictures.service'
import type { TopUp, TopUpInstructions, TopUpOptions, TopUpRedirect } from './wallet.service'

export type ScanStatus = 'queued' | 'reading' | 'ready' | 'applied' | 'failed' | 'discarded'
/** Where a scan's menu came from. */
export type ScanSource = 'photos' | 'pdf' | 'text' | 'excel' | 'link' | 'voice'
export const SCAN_SOURCES: ScanSource[] = ['photos', 'pdf', 'excel', 'text', 'link', 'voice']

/** A dish picture offered for an item: cut from the menu photo, or from the platform's library. */
export interface DraftPicture {
  source: 'photo' | 'library'
  asset: string
  /** What a ready-made picture shows, and why it is offered. */
  name?: string
  reason?: PictureReason
  accept: boolean
}
export type ScanAction = 'create' | 'update_price' | 'skip'

export type { TextTranslations }

export interface DraftCategory {
  key: string
  name: string
  description: string
  translations?: TextTranslations
  match: { id: string; name: string } | null
}

/** A tag the scan may put on items: the branch's own ("t12") or a standard one ("vegan"). */
export interface DraftTagOption {
  key: string
  name: string
  icon: string
  standard: boolean
}

/** A menu item in a scanned section that is not in the photos. */
export interface DraftMissing {
  id: string
  name: string
  price: string | null
  category: string
  hide: boolean
}

export interface DraftSize {
  name: string
  price: string | null
  price_text?: string
}

export interface DraftItem {
  key: string
  include: boolean
  category: string
  name: string
  description: string
  price: string | null
  price_text: string
  sizes: DraftSize[]
  page: number
  unclear: boolean
  translations?: TextTranslations
  tags?: string[]
  /** What it is made of, as printed on the menu. */
  ingredients?: string[]
  picture?: DraftPicture | null
  /** The pictures to choose from, best first. */
  picture_options?: Omit<DraftPicture, 'accept'>[]
  match: { id: string; name: string; price: string | null; category: string; image?: boolean } | null
  action: ScanAction
  action_by_user: boolean
  warnings: string[]
}

export interface ScanDraft {
  currency: string
  notices: string[]
  /** The AI's remarks in each language; plain text in older scans. */
  notes: (string | Record<string, string>)[]
  categories: DraftCategory[]
  items: DraftItem[]
  tag_options?: DraftTagOption[]
  missing?: DraftMissing[]
}

export interface ScanSummary {
  items?: number
  categories?: number
  create?: number
  update_price?: number
  skip?: number
  warnings?: number
  missing?: number
  hide?: number
  pictures?: number
}

export interface MenuScan {
  id: string
  branchId: string
  status: ScanStatus
  source?: ScanSource
  pagesCount: number
  audioSeconds?: number | null
  sourceUrl?: string
  summary: ScanSummary
  errorCode: string
  errorMessage: string
  draftVersion: number
  prepaid: boolean
  freePages: number
  paidPages: number
  pricePerPage: string | null
  currency: string
  charged: boolean
  refunded: boolean
  applyResult: {
    created?: number
    updated?: number
    skipped?: number
    new_categories?: number
    size_groups?: number
    hidden?: number
    new_tags?: number
    pictures?: number
    visible?: boolean
  }
  canRetry: boolean
  createdBy: { id: string; name: string } | null
  appliedBy: { id: string; name: string } | null
  createdAt: string | null
  closedAt: string | null
  draft?: ScanDraft
  pages?: { page: number; id: string; url: string | null }[]
  /** Short-lived links of the offered pictures, by asset id. */
  pictures?: Record<string, string | null>
  /** What the AI read, for text, Excel, link and voice scans. */
  sourceText?: string
  // Platform view only
  tenant?: { id: string; name: string }
  branch?: { id: string; name: string; countryCode: string }
  provider?: string
  model?: string
  usage?: { input_tokens?: number; output_tokens?: number }
  attempts?: { name: string; ok: boolean; code?: string; message?: string; seconds: number }[]
  readSeconds?: number | null
  rawResult?: unknown
}

export interface ScanStatusInfo {
  enabled: boolean
  free_left: number
  free_images: number
  failures_today: number
  daily_failures: number
  prepaid_now: boolean
  open: number
  max_open: number
  max_pages: number
  max_minutes?: number
  sources?: ScanSource[]
  pictures?: boolean
  price_per_minute?: string | null
  price_per_image: string | null
  currency: string
  credit: string
  countryCode: string
  historyVisible: boolean
}

export interface ScanQuote {
  pages: number
  source?: ScanSource
  free_pages: number
  paid_pages: number
  prepaid: boolean
  price_per_image: string | null
  amount: string
  currency: string
  credit: string
  can_pay: boolean
}

export type ScanStart =
  | { source: 'photos'; pages: string[] }
  | { source: 'pdf' | 'excel'; file: string }
  | { source: 'voice'; file: string; seconds: number }
  | { source: 'text'; text: string }
  | { source: 'link'; url: string; ownPage: boolean }

export interface DraftProblem {
  key: string
  name: string
  codes: string[]
}

/** Terminal states: nothing more will happen to the scan by itself. */
export const SCAN_CLOSED: ScanStatus[] = ['applied', 'failed', 'discarded']

const base = (branchId: string) => `/menu/branches/${branchId}/imports`

export const menuScanService = {
  async status(branchId: string): Promise<ScanStatusInfo> {
    const { data } = await api.get<ScanStatusInfo>(`${base(branchId)}/status/`)
    return data
  },
  async quote(branchId: string, pages: number, source: ScanSource = 'photos'): Promise<ScanQuote> {
    const { data } = await api.get<ScanQuote>(`${base(branchId)}/quote/`, { params: { pages, source } })
    return data
  },
  async list(branchId: string): Promise<{ results: MenuScan[]; historyVisible: boolean }> {
    const { data } = await api.get<{ results: MenuScan[]; historyVisible: boolean }>(`${base(branchId)}/`)
    return data
  },
  /** Photos (upload ids) or any other source. */
  async create(branchId: string, start: string[] | ScanStart): Promise<MenuScan> {
    const body = Array.isArray(start) ? { source: 'photos', pages: start } : start
    const { data } = await api.post<MenuScan>(`${base(branchId)}/`, body)
    return data
  },
  async get(branchId: string, id: string): Promise<MenuScan> {
    const { data } = await api.get<MenuScan>(`${base(branchId)}/${id}/`)
    return data
  },
  async save(branchId: string, id: string, draft: ScanDraft, version: number): Promise<MenuScan> {
    const { data } = await api.patch<MenuScan>(`${base(branchId)}/${id}/`, { draft, version })
    return data
  },
  async apply(branchId: string, id: string, version: number, visible: boolean): Promise<MenuScan> {
    const { data } = await api.post<MenuScan>(`${base(branchId)}/${id}/apply/`, { version, visible })
    return data
  },
  /** Items scans added that customers do not see yet (of one scan, or of the whole branch). */
  async hiddenCount(branchId: string, scanId?: string): Promise<number> {
    const { data } = await api.get<{ count: number }>(`${base(branchId)}/hidden/`, { params: scanId ? { import: scanId } : {} })
    return data.count
  },
  async showHidden(branchId: string, scanId?: string): Promise<number> {
    const { data } = await api.post<{ shown: number }>(`${base(branchId)}/hidden/`, scanId ? { import: scanId } : {})
    return data.shown
  },
  async discard(branchId: string, id: string): Promise<MenuScan> {
    const { data } = await api.post<MenuScan>(`${base(branchId)}/${id}/discard/`)
    return data
  },
  async retry(branchId: string, id: string): Promise<MenuScan> {
    const { data } = await api.post<MenuScan>(`${base(branchId)}/${id}/retry/`)
    return data
  },
}

// ── Service credit (owner and staff with billing.manage) ───────────────────

export interface CreditBalance {
  currency: string
  credit: string
  /** Income the business can move into credit (settlement "available"). */
  available: string
}

export interface CreditEntry {
  id: string
  kind: string
  amount: string
  balanceAfter: string
  currency: string
  description: string
  createdAt: string
}

export interface CreditOverview {
  balances: CreditBalance[]
  entries: CreditEntry[]
  topupOptions: TopUpOptions
}

const creditBase = (tenantId: string) => `/settlement/tenants/${tenantId}/credit`

export const creditService = {
  async overview(tenantId: string): Promise<CreditOverview> {
    const { data } = await api.get<CreditOverview>(`${creditBase(tenantId)}/`)
    return data
  },
  async topUp(
    tenantId: string,
    body: { method: 'bank' | 'crypto'; provider: string; amount: string; asset?: string },
  ): Promise<{ topup: TopUp; redirect?: TopUpRedirect; instructions?: TopUpInstructions }> {
    const { data } = await api.post(`${creditBase(tenantId)}/topup/`, body)
    return data
  },
  async transfer(tenantId: string, body: { currency: string; amount: string; requestId: string }) {
    const { data } = await api.post<{ credit: string; currency: string }>(`${creditBase(tenantId)}/transfer/`, body)
    return data
  },
}

// ── Platform superusers ────────────────────────────────────────────────────

export interface ProviderTest {
  ok: boolean
  code?: string
  message?: string
  model?: string
  answer?: Record<string, unknown>
  seconds?: number
}

export interface AIProvider {
  id: string
  name: string
  kind: 'anthropic' | 'openai_compatible' | 'gapgpt'
  model: string
  baseUrl: string
  hasApiKey: boolean
  apiKeyHint: string
  countries: string[]
  priority: number
  isActive: boolean
  options: Record<string, unknown>
  /** Also turns speech into text (OpenAI-compatible with options.transcribe_model). */
  canTranscribe?: boolean
  timeoutSeconds: number
  costPerImage: string | null
  costCurrency: string
  createdAt: string | null
  updatedAt: string | null
}

export type AIProviderInput = Partial<Omit<AIProvider, 'id' | 'hasApiKey' | 'apiKeyHint' | 'canTranscribe' | 'createdAt' | 'updatedAt'>> & {
  /** Write-only: never sent back by the server. */
  apiKey?: string
}

export interface ScanSettings {
  enabled: boolean
  free_images: number
  daily_failures: number
  max_open: number
  max_pages: number
  price_per_image: Record<string, string>
  owners_see_history: boolean
  history_overrides: Record<string, boolean>
  /** Free AI translation runs per branch and language. */
  translate_free_runs: number
  /** Price of a paid translation run, per currency. */
  translate_price: Record<string, string>
  /** Menu sources branches may use. */
  sources?: Record<ScanSource, boolean>
  /** Voice: price per started minute, per currency. */
  price_per_minute?: Record<string, string>
  /** Longest voice recording in one scan, in minutes. */
  max_minutes?: number
  /** Sites never fetched for a link scan. */
  blocked_domains?: string[] | string
  /** Dish pictures cut from photos and suggested from the library. */
  pictures?: boolean
}

export const platformScanService = {
  async providers(): Promise<{ results: AIProvider[]; kinds: { value: string; label: string }[] }> {
    const { data } = await api.get('/ai/admin/providers/')
    return data
  },
  async createProvider(body: AIProviderInput): Promise<AIProvider> {
    const { data } = await api.post<AIProvider>('/ai/admin/providers/', body)
    return data
  },
  async updateProvider(id: string, body: AIProviderInput): Promise<AIProvider> {
    const { data } = await api.patch<AIProvider>(`/ai/admin/providers/${id}/`, body)
    return data
  },
  /** One small real request (a picture + JSON answer), the way menu scans call the provider. */
  async testProvider(id: string): Promise<ProviderTest> {
    const { data } = await api.post<ProviderTest>(`/ai/admin/providers/${id}/test/`, {})
    return data
  },
  async deleteProvider(id: string): Promise<void> {
    await api.delete(`/ai/admin/providers/${id}/`)
  },
  async settings(): Promise<ScanSettings> {
    const { data } = await api.get<ScanSettings>('/menu/admin/scan-settings/')
    return data
  },
  async saveSettings(body: Partial<ScanSettings>): Promise<ScanSettings> {
    const { data } = await api.put<ScanSettings>('/menu/admin/scan-settings/', body)
    return data
  },
  async history(params: Record<string, string | number | undefined>): Promise<{ results: MenuScan[]; count: number; page: number; pageSize: number }> {
    const { data } = await api.get('/menu/admin/imports/', { params })
    return data
  },
  async scan(id: string): Promise<MenuScan> {
    const { data } = await api.get<MenuScan>(`/menu/admin/imports/${id}/`)
    return data
  },
}

/** The server's error code and message from an axios error (for scan screens). */
export function scanError(err: unknown): {
  code: string
  detail: string
  problems?: DraftProblem[]
  status?: number
  /** A failed photo or file upload: the console upload message key and the reason. */
  upload?: { messageKey: string; detail: string }
} {
  if (isDirectUploadError(err)) {
    const u = err.uploadError
    return { code: 'upload', detail: u.detail ?? '', status: u.httpStatus, upload: { messageKey: u.messageKey, detail: u.detail ?? '' } }
  }
  const res = (err as { response?: { status?: number; data?: Record<string, unknown> } })?.response
  const data = res?.data && typeof res.data === 'object' ? res.data : {}
  const pick = (v: unknown) => (Array.isArray(v) ? String(v[0] ?? '') : v == null ? '' : String(v))
  const detail = pick(data.detail) || pick(data.pages) || pick(data.draft) || pick(data.file) || pick(data.text)
    || pick(data.url) || pick(data.seconds) || pick(data.own_page) || pick(data.source)
  return {
    code: pick(data.code),
    // Never a bare "did not work": at least the HTTP status or the network error.
    detail: detail || (res?.status ? `HTTP ${res.status}` : err instanceof Error ? err.message : ''),
    problems: Array.isArray(data.problems) ? (data.problems as DraftProblem[]) : undefined,
    status: res?.status,
  }
}

// ── Menu translations ────────────────────────────────────────────────────────

export type TranslationKind = 'category' | 'item' | 'group' | 'option' | 'tag'

export interface TranslationEntry {
  kind: TranslationKind
  id: string
  /** The item's category or the option's group, for context. */
  parent: string
  name: string
  description: string
  translation: { name: string; description: string }
}

export interface TranslationTable {
  language: string
  languages: { code: string; name: string }[]
  branchLanguage: string
  entries: TranslationEntry[]
  total: number
  translated: number
}

export type TranslationRunStatus = 'queued' | 'working' | 'ready' | 'applied' | 'failed' | 'discarded'

export interface TranslationRun {
  id: string
  branchId: string
  language: string
  onlyMissing: boolean
  status: TranslationRunStatus
  entriesCount: number
  free: boolean
  price: string | null
  currency: string
  refunded: boolean
  errorCode: string
  errorMessage: string
  applyResult: { saved?: number }
  createdAt: string | null
  finishedAt: string | null
  draft?: { kind: TranslationKind; id: string; name: string; description: string }[]
}

export interface TranslationQuote {
  language: string
  entries: number
  free: boolean
  freeRuns: number
  price: string | null
  amount: string
  currency: string
  credit: string
  canPay: boolean
  open: { id: string; status: TranslationRunStatus; language: string } | null
}

export interface TranslationSave {
  kind: TranslationKind
  id: string
  name: string
  description: string
}

const trBase = (branchId: string) => `/menu/branches/${branchId}/translations`

export const translationService = {
  async table(branchId: string, language: string): Promise<TranslationTable> {
    const { data } = await api.get<TranslationTable>(`${trBase(branchId)}/`, { params: { language } })
    return data
  },
  async save(branchId: string, language: string, entries: TranslationSave[]): Promise<{ saved: number }> {
    const { data } = await api.put<{ saved: number }>(`${trBase(branchId)}/`, { language, entries })
    return data
  },
  async quote(branchId: string, language: string, onlyMissing: boolean): Promise<TranslationQuote> {
    const { data } = await api.get<TranslationQuote>(`${trBase(branchId)}/runs/quote/`, {
      params: { language, onlyMissing: onlyMissing ? 1 : 0 },
    })
    return data
  },
  async start(branchId: string, language: string, onlyMissing: boolean): Promise<TranslationRun> {
    const { data } = await api.post<TranslationRun>(`${trBase(branchId)}/runs/`, { language, onlyMissing })
    return data
  },
  async run(branchId: string, id: string): Promise<TranslationRun> {
    const { data } = await api.get<TranslationRun>(`${trBase(branchId)}/runs/${id}/`)
    return data
  },
  async apply(branchId: string, id: string, entries: TranslationSave[]): Promise<TranslationRun> {
    const { data } = await api.post<TranslationRun>(`${trBase(branchId)}/runs/${id}/apply/`, { entries })
    return data
  },
  async discard(branchId: string, id: string): Promise<TranslationRun> {
    const { data } = await api.post<TranslationRun>(`${trBase(branchId)}/runs/${id}/discard/`)
    return data
  },
}
