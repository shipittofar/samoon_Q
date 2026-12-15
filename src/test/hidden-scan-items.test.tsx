/** Items a scan added hidden: say so, and show them all with one button. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NextIntlClientProvider } from 'next-intl'
import en from '@/i18n/locales/en.json'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/hooks', () => ({ usePermission: () => true }))
vi.mock('@/services/menu-scan.service', async (original) => {
  const actual = await original<typeof import('@/services/menu-scan.service')>()
  return { ...actual, menuScanService: { hiddenCount: vi.fn(), showHidden: vi.fn() } }
})

import { HiddenScanItems } from '@/components/menu/HiddenScanItems'
import { menuScanService } from '@/services/menu-scan.service'

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['categories', 't1', 'b1', 'en'], [])
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en as never}>
        <HiddenScanItems branchId="b1" scanId="s1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
  return client
}

describe('hidden scan items', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows them all and refreshes the branch menu', async () => {
    vi.mocked(menuScanService.hiddenCount).mockResolvedValueOnce(12).mockResolvedValue(0)
    vi.mocked(menuScanService.showHidden).mockResolvedValue(12)
    const client = open()
    expect(await screen.findByText(/12 items added with AI are hidden/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: en.menuScan.showHidden }))
    expect(await screen.findByText(/12 items are now on the branch menu/)).toBeInTheDocument()
    expect(menuScanService.showHidden).toHaveBeenCalledWith('b1', 's1')
    expect(client.getQueryState(['categories', 't1', 'b1', 'en'])?.isInvalidated).toBe(true)
  })

  it('renders nothing when no item is hidden', async () => {
    vi.mocked(menuScanService.hiddenCount).mockResolvedValue(0)
    open()
    await waitFor(() => expect(menuScanService.hiddenCount).toHaveBeenCalled())
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('keeps the button when showing fails', async () => {
    vi.mocked(menuScanService.hiddenCount).mockResolvedValue(3)
    vi.mocked(menuScanService.showHidden).mockRejectedValue(new Error('Network Error'))
    open()
    fireEvent.click(await screen.findByRole('button', { name: en.menuScan.showHidden }))
    expect(await screen.findByText('Network Error')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.menuScan.showHidden })).toBeEnabled()
  })
})
