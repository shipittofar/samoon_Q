/** Category translations in the form, and the endpoints that save categories. */
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import en from '@/i18n/locales/en.json'

// The test setup runs services on mock data; these tests are about the real requests.
vi.hoisted(() => { process.env.NEXT_PUBLIC_USE_MOCK = 'false' })
vi.mock('@/services/axios.instance', () => ({
  default: { get: vi.fn(), patch: vi.fn(), delete: vi.fn(), post: vi.fn() },
}))

import api from '@/services/axios.instance'
import { TranslationFields } from '@/components/menu/TranslationFields'
import { menuService } from '@/services/menu.service'
import { categoryFormToWriteRequest, categoryToFormInput, type Category } from '@/types'
import type { TextTranslations } from '@/types/category'

describe('TranslationFields', () => {
  it('edits name and description, and drops an emptied language', () => {
    const onChange = vi.fn()
    function Host() {
      const [value, setValue] = useState<TextTranslations>({ ar: { name: 'بيتزا' } })
      return <TranslationFields withDescription value={value} onChange={(v) => { setValue(v); onChange(v) }} />
    }
    render(<NextIntlClientProvider locale="en" messages={en as never}><Host /></NextIntlClientProvider>)
    const names = en.menuScan.translations.languages
    fireEvent.change(screen.getByLabelText(names.en), { target: { value: 'Pizza' } })
    expect(onChange).toHaveBeenLastCalledWith({ ar: { name: 'بيتزا' }, en: { name: 'Pizza' } })
    fireEvent.change(screen.getByLabelText(names.ar), { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith({ en: { name: 'Pizza' } })
  })
})

describe('saving categories', () => {
  beforeEach(() => vi.clearAllMocks())
  const category = (id: string, sort_order: number) =>
    ({ id, branch_id: 'b1', name: id, slug: id, sort_order, is_active: true, created_at: '', translations: { en: { name: id } } }) as Category

  it('keeps translations through the form', () => {
    const request = categoryFormToWriteRequest(categoryToFormInput(category('a', 1)))
    expect(request.translations).toEqual({ en: { name: 'a' } })
  })

  it('updates and deletes the category itself, not the list', async () => {
    vi.mocked(api.patch).mockResolvedValue({ data: category('a', 1) })
    vi.mocked(api.delete).mockResolvedValue({})
    await menuService.updateCategory('b1', 'a', { name: 'A' })
    expect(vi.mocked(api.patch).mock.calls[0].slice(0, 2)).toEqual(['/menu/update-categories/b1/categories/a/', { name: 'A' }])
    await menuService.deleteCategory('b1', 'a')
    expect(api.delete).toHaveBeenCalledWith('/menu/delete-categories/b1/categories/a/')
  })

  it('reorders by saving only the ones that moved', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [category('a', 1), category('b', 2), category('c', 3)] })
    vi.mocked(api.patch).mockImplementation(async (_url, body) => ({ data: { ...category('x', 0), ...(body as object) } }))
    await menuService.reorderCategories('b1', ['b', 'a', 'c'])
    expect(vi.mocked(api.patch).mock.calls.map(([url, body]) => [url, body])).toEqual([
      ['/menu/update-categories/b1/categories/b/', { sort_order: 1 }],
      ['/menu/update-categories/b1/categories/a/', { sort_order: 2 }],
    ])
  })
})
