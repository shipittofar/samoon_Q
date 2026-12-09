/**
 * AI menu scans (backend menu.services.menu_import): photos of a printed menu
 * are read by an AI provider into a draft; people review and edit it, then
 * apply it to the branch menu. Also the business's service credit that pays
 * for scans, and the superuser's AI providers, scan settings and history.
 */
import api from './axios.instance'
import type { TopUp, TopUpInstructions, TopUpOptions, TopUpRedirect } from './wallet.service'

export type ScanStatus = 'queued' | 'reading' | 'ready' | 'applied' | 'failed' | 'discarded'
export type ScanAction = 'create' | 'update_price' | 'skip'

/** Other languages of a name/description: { en: { name, description } }. */
export type TextTranslations = Record<string, { name?: string; description?: string }>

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
  match: { id: string; name: string; price: string | null; category: string } | null
  action: ScanAction
  action_by_user: boolean
  warnings: string[]
}

export interface ScanDraft {
  currency: string
  notices: string[]
  notes: string[]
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
}

export interface MenuScan {
  id: string
  branchId: string
  status: ScanStatus
  pagesCount: number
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
    visible?: boolean
  }
  canRetry: boolean
  createdBy: { id: string; name: string } | null
  appliedBy: { id: string; name: string } | null
  createdAt: string | null
  closedAt: string | null
  draft?: ScanDraft
  pages?: { page: number; id: string; url: string | null }[]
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
  price_per_image: string | null
  currency: string
  credit: string
  countryCode: string
  historyVisible: boolean
}

export interface ScanQuote {
  pages: number
  free_pages: number
  paid_pages: number
  prepaid: boolean
  price_per_image: string | null
  amount: string
  currency: string
  credit: string
  can_pay: boolean
}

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
  async quote(branchId: string, pages: number): Promise<ScanQuote> {
    const { data } = await api.get<ScanQuote>(`${base(branchId)}/quote/`, { params: { pages } })
    return data
  },
  async list(branchId: string): Promise<{ results: MenuScan[]; historyVisible: boolean }> {
    const { data } = await api.get<{ results: MenuScan[]; historyVisible: boolean }>(`${base(branchId)}/`)
    return data
  },
  async create(branchId: string, pages: string[]): Promise<MenuScan> {
    const { data } = await api.post<MenuScan>(`${base(branchId)}/`, { pages })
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

export interface AIProvider {
  id: string
  name: string
  kind: 'anthropic' | 'openai_compatible'
  model: string
  baseUrl: string
  hasApiKey: boolean
  apiKeyHint: string
  countries: string[]
  priority: number
  isActive: boolean
  options: Record<string, unknown>
  timeoutSeconds: number
  costPerImage: string | null
  costCurrency: string
  createdAt: string | null
  updatedAt: string | null
}

export type AIProviderInput = Partial<Omit<AIProvider, 'id' | 'hasApiKey' | 'apiKeyHint' | 'createdAt' | 'updatedAt'>> & {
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
export function scanError(err: unknown): { code: string; detail: string; problems?: DraftProblem[]; status?: number } {
  const res = (err as { response?: { status?: number; data?: Record<string, unknown> } })?.response
  const data = res?.data ?? {}
  const pick = (v: unknown) => (Array.isArray(v) ? String(v[0] ?? '') : v == null ? '' : String(v))
  return {
    code: pick(data.code),
    detail: pick(data.detail) || pick(data.pages) || pick(data.draft),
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
