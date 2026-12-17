/**
 * Default menu pictures: the superuser's bank, the suggestions on the item
 * form, and the copy that is made when the item is saved.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import React, { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NextIntlClientProvider } from 'next-intl'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'

const { get, post, patch, uploadFile } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), uploadFile: vi.fn() }))
vi.mock('@/services/axios.instance', () => ({ default: { get, post, patch, delete: vi.fn() } }))
// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image', () => ({ default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} /> }))
vi.mock('@/services/upload.service', () => ({ uploadService: { uploadFile } }))

import MenuPicturesPage from '@/app/console/platform/menu-pictures/page'
import { PictureSuggestions } from '@/components/menu/PictureSuggestions'
import { EMPTY_IMAGE_FIELD, type ImageFieldValue } from '@/components/ImageUploader'
import { uploadImageField } from '@/lib/image-asset-write'
import { nameFromFile, splitWords } from '@/services/menu-pictures.service'

const wrap = (node: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={en}>{node}</NextIntlClientProvider>
    </QueryClientProvider>,
  )

const suggested = [
  { asset: 'a1', name: 'Pepperoni pizza', reason: 'name', image_url: 'https://cdn.test/1.webp' },
  { asset: 'a2', name: 'Mixed pizza', reason: 'category', image_url: 'https://cdn.test/2.webp' },
]

beforeEach(() => {
  ;[get, post, patch, uploadFile].forEach((m) => m.mockReset())
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
})

describe('suggestions on the item form', () => {
  let current: ImageFieldValue
  function Form() {
    const [value, setValue] = useState<ImageFieldValue>({ ...EMPTY_IMAGE_FIELD })
    current = value
    return <PictureSuggestions branchId="b1" name="Pepperoni pizza" categoryId="c1" value={value} onChange={setValue} />
  }

  it('asks by name and category, and picking one marks it on the form', async () => {
    get.mockResolvedValue({ data: { results: suggested, total: 2 } })
    wrap(<Form />)
    const first = await screen.findByRole('button', { name: 'Pepperoni pizza – Same name' })
    expect(screen.getByRole('button', { name: 'Mixed pizza – This category' })).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith('/menu/branches/b1/pictures/', { params: { name: 'Pepperoni pizza', category: 'c1' } })
    await userEvent.click(first)
    expect(current.library?.asset).toBe('a1')
    expect(first).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(first)
    expect(current.library).toBeUndefined()
  })

  it('looks through every picture', async () => {
    get.mockResolvedValue({ data: { results: suggested, total: 2 } })
    wrap(<Form />)
    await userEvent.click(await screen.findByRole('button', { name: 'See all' }))
    await waitFor(() => expect(get).toHaveBeenLastCalledWith('/menu/branches/b1/pictures/', { params: { search: '' } }))
    expect(screen.getByLabelText('Search pictures')).toBeInTheDocument()
  })

  it('stays out of the way when the bank is empty', async () => {
    get.mockResolvedValue({ data: { results: [], total: 0 } })
    const { container } = wrap(<Form />)
    await waitFor(() => expect(get).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('copies the picked picture for the branch on save', async () => {
    post.mockResolvedValue({ data: { asset_id: 'copy' } })
    const field = { ...EMPTY_IMAGE_FIELD, library: { asset: 'a1', url: 'u', name: 'n' } }
    await expect(uploadImageField(field, 'menu_item', { branchId: 'b1' })).resolves.toBe('copy')
    expect(post).toHaveBeenCalledWith('/menu/branches/b1/pictures/copy/', { asset: 'a1' }, { signal: undefined })
    expect(uploadFile).not.toHaveBeenCalled()
  })
})

describe('superuser page', () => {
  const file = (name: string) => new File(['x'], name, { type: 'image/png' })

  it('adds several pictures with shared types and categories; only failures stay', async () => {
    get.mockResolvedValue({ data: [] })
    uploadFile.mockImplementation(async ({ file: f }: { file: File }) => ({ assetId: `asset-${f.name}` }))
    post.mockImplementation(async (_url: string, body: { name: string }) => {
      if (body.name === 'Burger') throw new Error('no')
      return { data: {} }
    })
    wrap(<MenuPicturesPage />)
    await userEvent.click(screen.getByRole('button', { name: 'Add pictures' }))
    fireEvent.change(screen.getByLabelText('Choose pictures', { selector: 'input' }), {
      target: { files: [file('pepperoni-pizza.png'), file('IMG_1234.png')] },
    })
    await userEvent.click(screen.getByRole('checkbox', { name: en.superadmin.businessTypes.restaurant }))
    await userEvent.type(screen.getByLabelText('Which menu categories does it suit?'), 'Pizza, Fast food')
    await userEvent.click(screen.getByRole('button', { name: 'Save 2 pictures' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Write a name for every picture.')
    expect(uploadFile).not.toHaveBeenCalled()

    await userEvent.type(screen.getByLabelText('What does it show? IMG_1234.png'), 'Burger')
    await userEvent.click(screen.getByRole('button', { name: 'Save 2 pictures' }))
    expect(await screen.findByText('1 picture was not saved. Try again.')).toBeInTheDocument()
    expect(post).toHaveBeenCalledWith('/superadmin/menu-pictures/', {
      name: 'pepperoni pizza',
      image_asset_id: 'asset-pepperoni-pizza.png',
      business_types: ['restaurant'],
      category_words: ['Pizza', 'Fast food'],
    })
    // Trying again sends only the failed one, without uploading it again.
    post.mockResolvedValue({ data: {} })
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 picture' }))
    await waitFor(() => expect(screen.queryByText('Choose pictures')).not.toBeInTheDocument())
    expect(uploadFile).toHaveBeenCalledTimes(2)
  })

  it('edits what a picture is suggested for', async () => {
    get.mockResolvedValue({
      data: [{
        id: 'p1', name: 'پیتزا', translations: {}, keywords: ['pizza'], category_words: [], business_types: [],
        is_active: true, sort_order: 0, image_url: 'https://cdn.test/1.webp',
      }],
    })
    patch.mockResolvedValue({ data: {} })
    wrap(<MenuPicturesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Edit: پیتزا' }))
    await userEvent.type(screen.getByLabelText('Other names'), '، margherita')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(patch).toHaveBeenCalled())
    expect(patch.mock.calls[0][1]).toMatchObject({ name: 'پیتزا', keywords: ['pizza', 'margherita'] })
    expect(patch.mock.calls[0][1]).not.toHaveProperty('image_asset_id')
  })
})

it('reads names and word lists', () => {
  expect(nameFromFile('chicken_kebab-1.jpg')).toBe('chicken kebab 1')
  expect(nameFromFile('IMG_20260101.jpg')).toBe('')
  expect(splitWords('پیتزا، pizza, pizza,')).toEqual(['پیتزا', 'pizza'])
})

it('has the same texts in every language', () => {
  const keys = (o: object): string[] =>
    Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v).map((x) => `${k}.${x}`) : [k])).sort()
  for (const other of [fa, ar]) {
    expect(keys(other.menuPictures)).toEqual(keys(en.menuPictures))
    expect(keys(other.superadmin.menuPictures)).toEqual(keys(en.superadmin.menuPictures))
  }
})
