/**
 * Photos on reviews: the customer picks up to four, they upload as review_photo,
 * the review is posted with their ids; anyone can open them large; the business
 * can hide one photo from the console.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import type { BusinessReview } from '@/types/business-review'

const uploadFile = vi.fn()
const createReview = vi.fn()
vi.mock('@/services/upload.service', async (orig) => ({
  ...(await orig<typeof import('@/services/upload.service')>()),
  uploadService: { uploadFile: (...a: unknown[]) => uploadFile(...a) },
}))
vi.mock('@/services/business-review.service', async (orig) => {
  const real = await orig<typeof import('@/services/business-review.service')>()
  return { ...real, businessReviewService: { ...real.businessReviewService, createReview: (...a: unknown[]) => createReview(...a) } }
})

import { WriteReviewForm } from '@/components/reviews/WriteReviewForm'
import { ReviewCard } from '@/components/reviews/ReviewCard'

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={en}>{ui}</NextIntlClientProvider>
    </QueryClientProvider>,
  )
}

const jpg = (name = 'dish.jpg', size = 1000) => new File([new Uint8Array(size)], name, { type: 'image/jpeg' })

const REVIEW: BusinessReview = {
  id: 'r1', tenantId: 't1', customerName: 'Mina K', rating: 4, comment: 'Lovely', created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z', helpfulCount: 0, verifiedVisit: false, status: 'published',
  images: ['https://cdn/a.jpg'],
  photos: [
    { id: 'p1', url: 'https://cdn/a.jpg', thumbnailUrl: 'https://cdn/a-t.jpg', hidden: false },
    { id: 'p2', url: 'https://cdn/b.jpg', thumbnailUrl: 'https://cdn/b-t.jpg', hidden: true },
  ],
}

describe('WriteReviewForm', () => {
  beforeEach(() => {
    uploadFile.mockReset()
    createReview.mockReset()
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
  })

  it('uploads picked photos as review_photo and posts their ids', async () => {
    uploadFile.mockResolvedValueOnce({ assetId: 'a1', url: 'u1' }).mockResolvedValueOnce({ assetId: 'a2', url: 'u2' })
    createReview.mockResolvedValue({ id: 'new' })
    const onDone = vi.fn()
    wrap(<WriteReviewForm tenantId="t1" branchId="b1" onDone={onDone} onCancel={vi.fn()} />)
    await userEvent.click(screen.getByRole('radio', { name: '5 stars' }))
    await userEvent.type(screen.getByLabelText('What was it like?'), 'Great kebab')
    await userEvent.selectOptions(screen.getByLabelText('How did you visit?'), 'dine_in')
    await userEvent.upload(screen.getByTestId('review-photo-input'), [jpg('a.jpg'), jpg('b.jpg')])
    expect(uploadFile).toHaveBeenCalledWith({ file: expect.any(File), purpose: 'review_photo' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Post review' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'Post review' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(createReview).toHaveBeenCalledWith({
      tenantId: 't1', branchId: 'b1', rating: 5, comment: 'Great kebab', visitType: 'dine_in', photoAssetIds: ['a1', 'a2'],
    })
  })

  it('needs a star rating, refuses a fifth photo and big files, and leaves photo ids out when none were added', async () => {
    uploadFile.mockImplementation(async () => ({ assetId: `a${uploadFile.mock.calls.length}`, url: 'u' }))
    createReview.mockResolvedValue({ id: 'new' })
    wrap(<WriteReviewForm tenantId="t1" onDone={vi.fn()} onCancel={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Post review' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a star rating.')
    expect(createReview).not.toHaveBeenCalled()

    fireEvent.change(screen.getByTestId('review-photo-input'), { target: { files: [jpg('big.jpg', 6 * 1024 * 1024)] } })
    expect(screen.getByRole('alert')).toHaveTextContent('larger than 5 MB')
    expect(uploadFile).not.toHaveBeenCalled()

    fireEvent.change(screen.getByTestId('review-photo-input'), { target: { files: [1, 2, 3, 4, 5].map((i) => jpg(`${i}.jpg`)) } })
    expect(screen.getByRole('alert')).toHaveTextContent('up to 4 photos')
    expect(uploadFile).toHaveBeenCalledTimes(4)
    expect(screen.queryByRole('button', { name: 'Add photos' })).not.toBeInTheDocument()

    for (let i = 4; i >= 1; i--) await userEvent.click(screen.getByRole('button', { name: `Remove photo ${i}` }))
    await userEvent.click(screen.getByRole('radio', { name: '3 stars' }))
    await userEvent.click(screen.getByRole('button', { name: 'Post review' }))
    await waitFor(() => expect(createReview).toHaveBeenCalled())
    expect(createReview.mock.calls[0][0]).not.toHaveProperty('photoAssetIds')
  })
})

describe('ReviewCard photos', () => {
  it('shows only visible photos publicly and opens them large', async () => {
    wrap(<ReviewCard review={REVIEW} />)
    expect(screen.getAllByRole('img', { name: /Review photo/ })).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Open photo 1' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog.querySelector('img')).toHaveAttribute('src', 'https://cdn/a.jpg')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('lets the business see hidden photos and toggle them', async () => {
    const toggle = vi.fn()
    wrap(<ReviewCard review={REVIEW} showModActions onTogglePhotoHidden={toggle} />)
    expect(screen.getByText('Hidden')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Hide photo' }))
    expect(toggle).toHaveBeenLastCalledWith('p1', true)
    await userEvent.click(screen.getByRole('button', { name: 'Show photo' }))
    expect(toggle).toHaveBeenLastCalledWith('p2', false)
  })
})

describe('review strings', () => {
  const keys = (o: Record<string, unknown>, p = ''): string[] =>
    Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]))
  it.each(['reviewsSection', 'reviewCard'] as const)('%s has the same keys in fa, en and ar', (ns) => {
    const base = keys(en[ns]).sort()
    expect(keys(fa[ns]).sort()).toEqual(base)
    expect(keys(ar[ns]).sort()).toEqual(base)
  })
})
