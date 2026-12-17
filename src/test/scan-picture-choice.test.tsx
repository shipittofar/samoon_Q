/**
 * Reviewing a menu scan: choose between the pictures offered for an item, and
 * accept in one go only those that show that very item.
 */
import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NextIntlClientProvider } from 'next-intl'
import en from '@/i18n/locales/en.json'

const { get, patch } = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }))
vi.mock('@/services/axios.instance', () => ({ default: { get, patch, post: vi.fn() } }))
vi.mock('next/navigation', async (orig) => ({ ...(await orig<object>()), useParams: () => ({ id: 's1' }) }))
vi.mock('@/hooks', () => ({ useSelectedBranch: () => ({ id: 'b1' }), useIsBranchReady: () => true }))

import MenuScanReviewPage from '@/app/console/menu/scan/[id]/page'

const item = (key: string, name: string, options: object[]) => ({
  key, name, include: true, category: 'c1', description: '', price: '10', price_text: '10', sizes: [], page: 1, unclear: false,
  match: null, action: 'create', action_by_user: false, warnings: [],
  picture: { ...options[0], accept: false }, picture_options: options,
})
const library = (asset: string, name: string, reason: string) => ({ source: 'library', asset, name, reason })

const scan = {
  id: 's1', branchId: 'b1', status: 'ready', source: 'text', sourceText: 'menu', pagesCount: 1, draftVersion: 1,
  pages: [], pictures: { p1: 'https://cdn.test/1', p2: 'https://cdn.test/2' },
  draft: {
    currency: 'USD', notices: [], notes: [],
    categories: [{ key: 'c1', name: 'Pizza', description: '', match: null }],
    items: [
      item('i1', 'Pepperoni', [library('p1', 'Pepperoni', 'name'), library('p2', 'Mixed pizza', 'category')]),
      item('i2', 'Special', [library('p2', 'Mixed pizza', 'category')]),
    ],
  },
}

describe('pictures in a scan review', () => {
  it('accepts exact matches together, the rest one by one', async () => {
    get.mockResolvedValue({ data: scan })
    patch.mockImplementation(async (_url: string, body: { draft: unknown }) => ({ data: { ...scan, draft: body.draft, draftVersion: 2 } }))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <NextIntlClientProvider locale="en" messages={en}>
          <MenuScanReviewPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    )
    const rows = async () =>
      [await screen.findByDisplayValue('Pepperoni'), screen.getByDisplayValue('Special')].map((i) => i.closest('li') as HTMLElement)
    const accepted = (row: HTMLElement) => (within(row).getByLabelText(/Add$/) as HTMLInputElement).checked

    let [first, second] = await rows()
    await userEvent.click(screen.getByRole('button', { name: 'Accept 1 exact match' }))
    ;[first, second] = await rows()
    expect([accepted(first), accepted(second)]).toEqual([true, false])
    expect(within(second).getByText('Mixed pizza · This category')).toBeInTheDocument()

    // Picking another one takes it.
    await userEvent.click(within(first).getByText('1 other picture to choose'))
    await userEvent.click(within(first).getByRole('button', { name: 'Mixed pizza – This category' }))
    await userEvent.click(screen.getByRole('button', { name: en.menuScan.save }))
    await waitFor(() => expect(patch).toHaveBeenCalled())
    const sent = patch.mock.calls[0][1].draft.items
    expect(sent[0].picture).toMatchObject({ asset: 'p2', accept: true })
    expect(sent[1].picture.accept).toBe(false)
  })
})
