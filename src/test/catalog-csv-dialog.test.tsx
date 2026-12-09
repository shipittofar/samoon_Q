/**
 * Menu library CSV import: check first (nothing written), then import;
 * a file with errors cannot be imported.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'

const upload = vi.fn()
const download = vi.fn()
vi.mock('@/services/catalog.service', async (orig) => ({
  ...(await orig<typeof import('@/services/catalog.service')>()),
  catalogCsvService: { upload: (...a: unknown[]) => upload(...a), download: (...a: unknown[]) => download(...a) },
}))

import { CatalogCsvDialog } from '@/components/superadmin/CatalogCsvDialog'

const OK = {
  kind: 'items',
  summary: { create: 2, update: 0, skip: 1, error: 0, new_categories: 1, new_tags: 0 },
  unknown_columns: ['colour'],
  rows: [
    { line: 2, name: 'Latte', action: 'create', errors: [], notes: ['new category "Hot drinks"'] },
    { line: 3, name: 'Mocha', action: 'create', errors: [], notes: [] },
    { line: 4, name: 'Tea', action: 'skip', errors: [], notes: [] },
  ],
}

function renderDialog(onImported = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <CatalogCsvDialog open onClose={vi.fn()} initialKind="items" onImported={onImported} />
    </NextIntlClientProvider>,
  )
  return onImported
}

const file = () => new File(['category,name\nHot drinks,Latte\n'], 'library.csv', { type: 'text/csv' })

describe('CatalogCsvDialog', () => {
  beforeEach(() => {
    upload.mockReset()
    download.mockReset()
  })

  it('checks the file, shows every row, then imports', async () => {
    upload.mockResolvedValueOnce(OK).mockResolvedValueOnce({ ...OK, result: { created: 2, updated: 0, skipped: 1, new_categories: 1, new_tags: 0 } })
    const onImported = renderDialog()
    expect(screen.getByRole('button', { name: /Import/ })).toBeDisabled()
    await userEvent.upload(screen.getByLabelText('CSV file'), file())
    await userEvent.click(screen.getByRole('button', { name: 'Check file' }))
    expect(upload).toHaveBeenLastCalledWith('items', expect.any(File), { dryRun: true, onExisting: 'skip' })
    expect(await screen.findByText('2 new, 0 to update, 1 already there · 1 categories and 0 tags will be created.')).toBeInTheDocument()
    expect(screen.getByText('These columns were not recognised and are ignored: colour')).toBeInTheDocument()
    expect(screen.getByText('new category "Hot drinks"')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Import 2 rows' }))
    await waitFor(() => expect(upload).toHaveBeenLastCalledWith('items', expect.any(File), { dryRun: false, onExisting: 'skip' }))
    expect(await screen.findByText(/Imported: 2 new, 0 updated, 1 left as they were/)).toBeInTheDocument()
    expect(onImported).toHaveBeenCalled()
  })

  it('a file with errors cannot be imported', async () => {
    upload.mockResolvedValue({
      ...OK,
      summary: { ...OK.summary, error: 1 },
      rows: [...OK.rows, { line: 5, name: 'Bad', action: 'error', errors: ['suggested_price: "abc" is not a number.'], notes: [] }],
    })
    renderDialog()
    await userEvent.upload(screen.getByLabelText('CSV file'), file())
    await userEvent.click(screen.getByRole('button', { name: 'Check file' }))
    expect(await screen.findByText(/1 row has an error/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import 2 rows' })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Only rows with errors' }))
    expect(screen.queryByText('Latte')).toBeNull()
    expect(screen.getByText('suggested_price: "abc" is not a number.')).toBeInTheDocument()
  })

  it('offers the example file and update mode', async () => {
    upload.mockResolvedValue(OK)
    renderDialog()
    await userEvent.click(screen.getByRole('button', { name: 'Example file' }))
    expect(download).toHaveBeenCalledWith('items', { template: true })
    await userEvent.click(screen.getByRole('radio', { name: 'Update them from the file' }))
    await userEvent.upload(screen.getByLabelText('CSV file'), file())
    await userEvent.click(screen.getByRole('button', { name: 'Check file' }))
    expect(upload).toHaveBeenLastCalledWith('items', expect.any(File), { dryRun: true, onExisting: 'update' })
  })

  it('works on a branch menu through the given service, with "Download my menu"', async () => {
    const branch = { upload: vi.fn().mockResolvedValue(OK), download: vi.fn() }
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CatalogCsvDialog open onClose={vi.fn()} initialKind="items" onImported={vi.fn()} service={branch} scope="branch" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText('Import your menu from a CSV file')).toBeInTheDocument()
    expect(screen.getByText("Entries already on this branch's menu:")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Download my menu' }))
    expect(branch.download).toHaveBeenCalledWith('items')
    await userEvent.upload(screen.getByLabelText('CSV file'), file())
    await userEvent.click(screen.getByRole('button', { name: 'Check file' }))
    expect(branch.upload).toHaveBeenLastCalledWith('items', expect.any(File), { dryRun: true, onExisting: 'skip' })
    expect(await screen.findByRole('columnheader', { name: 'Name' })).toBeInTheDocument()
    expect(upload).not.toHaveBeenCalled()
  })

  it('has the same texts in every console language', () => {
    const keys = (o: object) => Object.keys(o).sort()
    expect(keys(fa.superadmin.csv)).toEqual(keys(en.superadmin.csv))
    expect(keys(ar.superadmin.csv)).toEqual(keys(en.superadmin.csv))
  })
})
