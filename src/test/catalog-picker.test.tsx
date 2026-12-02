/**
 * Owner "Suggestions": pick ready-made entries from the platform catalog.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'

const suggestions = vi.fn()
const importSelection = vi.fn()

vi.mock('@/services/catalog.service', async (orig) => ({
  ...(await orig<typeof import('@/services/catalog.service')>()),
  catalogService: { suggestions: (...a: unknown[]) => suggestions(...a), importSelection: (...a: unknown[]) => importSelection(...a) },
}))
vi.mock('@/hooks', () => ({
  useConsoleTenantId: () => 'tenant-1',
  useAdminBranches: () => ({ data: [{ id: 'b1', name: 'Main' }, { id: 'b2', name: 'Second' }] }),
}))

import { CatalogPickerButton } from '@/components/menu/CatalogPickerButton'

function renderPicker(onAdded = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={en}>
        <CatalogPickerButton kind="items" branchId="b1" onAdded={onAdded} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
  return onAdded
}

const ROWS = [
  { id: 'latte', name: 'Latte', description: '', already_added: false, category: 'Hot drinks', suggested_price: '120000.00', tags: ['Vegan'], extra_groups: ['Milk'] },
  { id: 'mocha', name: 'Mocha', description: '', already_added: true, category: 'Hot drinks', suggested_price: '130000.00', tags: [], extra_groups: [] },
]

describe('CatalogPickerButton', () => {
  beforeEach(() => {
    suggestions.mockReset().mockResolvedValue(ROWS)
    importSelection.mockReset().mockResolvedValue({
      branches: 2,
      created: { categories: 1, items: 1, tags: 1, 'extra-groups': 1 },
      skipped: { categories: 0, items: 0, tags: 0, 'extra-groups': 0 },
    })
  })

  it('lists suggestions in the console language; added ones cannot be picked again', async () => {
    renderPicker()
    await userEvent.click(screen.getByTestId('catalog-picker-items'))
    expect(await screen.findByText('Latte')).toBeInTheDocument()
    expect(suggestions).toHaveBeenCalledWith('b1', 'items', { language: 'en' })
    expect(screen.getByRole('checkbox', { name: 'Mocha' })).toBeDisabled()
    expect(screen.getByText('Vegan · Milk')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add 0' })).toBeDisabled()
  })

  it('adds the picked items with the owner price, to all branches when asked', async () => {
    const onAdded = renderPicker()
    await userEvent.click(screen.getByTestId('catalog-picker-items'))
    const picker = await screen.findByTestId('catalog-picker')
    const price = within(picker).getByLabelText('Price of Latte')
    expect(price).toHaveValue(120000)
    await userEvent.clear(price)
    await userEvent.type(price, '135000') // typing a price also picks the row
    expect(screen.getByRole('checkbox', { name: 'Latte' })).toBeChecked()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Also add to all branches (2)' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add 1' }))
    await waitFor(() =>
      expect(importSelection).toHaveBeenCalledWith('b1', {
        kind: 'items', ids: ['latte'], branch_ids: ['b2'], language: 'en', prices: { latte: '135000' },
      }),
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Added — Categories: 1 · Items: 1 · Tags: 1 · Option groups: 1 · in 2 branches')
    expect(onAdded).toHaveBeenCalled()
  })

  it('has the same texts in every console language', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]))
    for (const section of ['catalog', 'catalogPicker'] as const) {
      const base = keys(en.superadmin[section]).sort()
      expect(keys(fa.superadmin[section]).sort()).toEqual(base)
      expect(keys(ar.superadmin[section]).sort()).toEqual(base)
    }
  })
})
