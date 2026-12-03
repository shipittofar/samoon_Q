/**
 * Owner "Ready-made menus": choose → pick items and prices → review and add.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'

const forBranch = vi.fn()
const apply = vi.fn()

vi.mock('@/services/superadmin.service', async (orig) => ({
  ...(await orig<typeof import('@/services/superadmin.service')>()),
  menuTemplateService: { forBranch: (...a: unknown[]) => forBranch(...a), apply: (...a: unknown[]) => apply(...a) },
}))
vi.mock('@/hooks', () => ({
  useConsoleTenantId: () => 'tenant-1',
  useAdminBranches: () => ({ data: [{ id: 'b1', name: 'Main' }, { id: 'b2', name: 'Second' }] }),
}))

import { MenuTemplatesButton } from '@/components/superadmin/MenuTemplatesButton'

const MENU = {
  id: 'tpl-1',
  name: 'Simple cafe',
  description: 'Coffee and cake',
  business_type: 'cafe',
  item_count: 3,
  new_item_count: 2,
  categories: [
    {
      id: 'hot',
      name: 'Hot drinks',
      items: [
        { id: 'latte', name: 'Latte', description: '', already_added: false, suggested_price: '120000.00', tags: ['Vegan'], extra_groups: [] },
        { id: 'mocha', name: 'Mocha', description: '', already_added: true, suggested_price: '130000.00', tags: [], extra_groups: [] },
      ],
    },
    { id: 'sweet', name: 'Desserts', items: [{ id: 'cake', name: 'Cake', description: '', already_added: false, suggested_price: '90000.00' }] },
  ],
}

function renderButton(onApplied = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={en}>
        <MenuTemplatesButton branchId="b1" onApplied={onApplied} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
  return onApplied
}

describe('MenuTemplatesButton (step by step)', () => {
  beforeEach(() => {
    forBranch.mockReset().mockResolvedValue([MENU])
    apply.mockReset().mockResolvedValue({
      branches: 2,
      created: { categories: 1, items: 1, tags: 0, 'extra-groups': 0 },
      skipped: { categories: 0, items: 0, tags: 0, 'extra-groups': 0 },
    })
  })

  it('walks through the three steps and adds only what was picked, at the owner price', async () => {
    const onApplied = renderButton()
    await userEvent.click(screen.getByTestId('menu-templates-button'))
    expect(await screen.findByText('Simple cafe')).toBeInTheDocument()
    expect(forBranch).toHaveBeenCalledWith('b1', 'en')
    expect(screen.getByText(/2 new/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Choose' }))

    // Step 2: new items are pre-ticked; the one the branch has is marked and locked.
    expect(screen.getByRole('checkbox', { name: 'Latte' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Mocha' })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Cake' }))
    const price = screen.getByLabelText('Price of Latte')
    await userEvent.clear(price)
    await userEvent.type(price, '125000')
    await userEvent.click(screen.getByRole('button', { name: 'Continue (1)' }))

    // Step 3: summary, all branches, add.
    expect(screen.getByText('1 item in 1 section will be added to 1 branch.')).toBeInTheDocument()
    expect(screen.getByText(/Latte — 125,000/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Also add to all branches (2)' }))
    expect(screen.getByText('1 item in 1 section will be added to 2 branches.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add to my menu' }))
    await waitFor(() =>
      expect(apply).toHaveBeenCalledWith('b1', 'tpl-1', {
        item_ids: ['latte'], prices: { latte: '125000' }, branch_ids: ['b2'], language: 'en',
      }),
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Added — Categories: 1 · Items: 1 · in 2 branches')
    expect(onApplied).toHaveBeenCalled()
  })

  it('a whole section can be ticked at once and Back keeps the choices', async () => {
    renderButton()
    await userEvent.click(screen.getByTestId('menu-templates-button'))
    await userEvent.click(await screen.findByRole('button', { name: 'Choose' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'All of "Hot drinks"' }))
    expect(screen.getByRole('checkbox', { name: 'Latte' })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Continue (1)' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Continue (1)' }))
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('checkbox', { name: 'Cake' })).toBeChecked()
  })

  it('has the same texts in every console language', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]))
    for (const section of ['templates', 'ownerTemplates'] as const) {
      const base = keys(en.superadmin[section]).sort()
      expect(keys(fa.superadmin[section]).sort()).toEqual(base)
      expect(keys(ar.superadmin[section]).sort()).toEqual(base)
    }
  })
})
