/** The scan dialog: only the sources the platform allows, and each one starts its own kind of scan. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import en from '@/i18n/locales/en.json'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }))
vi.mock('@/hooks', () => ({ usePermission: () => true }))
vi.mock('@/services/upload.service', () => ({ uploadService: { uploadFile: vi.fn() } }))
vi.mock('@/services/menu-scan.service', async (original) => {
  const actual = await original<typeof import('@/services/menu-scan.service')>()
  return {
    ...actual,
    menuScanService: { status: vi.fn(), list: vi.fn(), quote: vi.fn(), create: vi.fn() },
  }
})

import { MenuScanButton } from '@/components/menu/MenuScanButton'
import { menuScanService } from '@/services/menu-scan.service'
import { uploadService } from '@/services/upload.service'

const STATUS = {
  enabled: true, free_left: 2, free_images: 2, failures_today: 0, daily_failures: 5, prepaid_now: false,
  open: 0, max_open: 3, max_pages: 10, max_minutes: 10, sources: ['photos', 'pdf', 'text', 'link'], pictures: true,
  price_per_minute: null, price_per_image: null, currency: 'IRT', credit: '0', countryCode: 'IR', historyVisible: false,
}
const QUOTE = {
  pages: 1, free_pages: 1, paid_pages: 0, prepaid: false, price_per_image: null, amount: '0', currency: 'IRT',
  credit: '0', can_pay: true,
}

function open() {
  render(
    <NextIntlClientProvider locale="en" messages={en as never}>
      <MenuScanButton branchId="b1" tenantId="t1" />
    </NextIntlClientProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: en.menuScan.button }))
}

describe('menu scan dialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(menuScanService.status).mockResolvedValue(STATUS as never)
    vi.mocked(menuScanService.list).mockResolvedValue({ results: [], historyVisible: false })
    vi.mocked(menuScanService.quote).mockResolvedValue(QUOTE as never)
    vi.mocked(menuScanService.create).mockResolvedValue({ id: 'scan-1' } as never)
  })

  it('offers only the sources that are switched on', async () => {
    open()
    await waitFor(() => expect(screen.getAllByRole('tab')).toHaveLength(4))
    expect(screen.queryByRole('tab', { name: en.menuScan.sources.voice })).toBeNull()
    expect(screen.getByRole('tab', { name: en.menuScan.sources.photos })).toHaveAttribute('aria-selected', 'true')
  })

  it('starts a scan from pasted text', async () => {
    open()
    fireEvent.click(await screen.findByRole('tab', { name: en.menuScan.sources.text }))
    const start = screen.getByRole('button', { name: en.menuScan.start })
    expect(start).toBeDisabled()
    fireEvent.change(screen.getByLabelText(en.menuScan.sources.text), { target: { value: 'Burger 250,000\nPizza 300,000' } })
    await waitFor(() => expect(menuScanService.quote).toHaveBeenCalledWith('b1', 1, 'text'))
    await waitFor(() => expect(start).not.toBeDisabled())
    fireEvent.click(start)
    await waitFor(() => expect(push).toHaveBeenCalledWith('/console/menu/scan/scan-1'))
    expect(menuScanService.create).toHaveBeenCalledWith('b1', { source: 'text', text: 'Burger 250,000\nPizza 300,000' })
    expect(uploadService.uploadFile).not.toHaveBeenCalled()
  })

  it('needs the owner to confirm a link is their own page', async () => {
    open()
    fireEvent.click(await screen.findByRole('tab', { name: en.menuScan.sources.link }))
    const start = screen.getByRole('button', { name: en.menuScan.start })
    fireEvent.change(screen.getByLabelText(en.menuScan.linkLabel), { target: { value: 'https://cafe.example/menu' } })
    await waitFor(() => expect(menuScanService.quote).toHaveBeenCalledWith('b1', 1, 'link'))
    expect(start).toBeDisabled()
    fireEvent.click(screen.getByLabelText(en.menuScan.ownPage))
    await waitFor(() => expect(start).not.toBeDisabled())
    fireEvent.click(start)
    await waitFor(() =>
      expect(menuScanService.create).toHaveBeenCalledWith('b1', { source: 'link', url: 'https://cafe.example/menu', ownPage: true }),
    )
  })

  it('uploads a PDF privately and shows the server error', async () => {
    vi.mocked(uploadService.uploadFile).mockResolvedValue({ assetId: 'a9' } as never)
    vi.mocked(menuScanService.create).mockRejectedValue({ response: { status: 400, data: { file: ['x'], code: 'too_many_pages' } } })
    open()
    fireEvent.click(await screen.findByRole('tab', { name: en.menuScan.sources.pdf }))
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['%PDF-1.7'], 'menu.pdf', { type: 'application/pdf' })] } })
    const start = screen.getByRole('button', { name: en.menuScan.start })
    await waitFor(() => expect(start).not.toBeDisabled())
    fireEvent.click(start)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(en.menuScan.errors.too_many_pages))
    expect(uploadService.uploadFile).toHaveBeenCalledWith(expect.objectContaining({ purpose: 'menu_source', tenantId: 't1', branchId: 'b1' }))
    expect(menuScanService.create).toHaveBeenCalledWith('b1', { source: 'pdf', file: 'a9' })
  })
})
