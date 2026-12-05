/**
 * Reviews on other sites: shown on the public page (with the owner-entered
 * rating labelled as such) and edited in the console.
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

const getExternalLinks = vi.fn()
const saveExternalLinks = vi.fn()
vi.mock('@/services/business-review.service', async (orig) => {
  const real = await orig<typeof import('@/services/business-review.service')>()
  return {
    ...real,
    businessReviewService: {
      ...real.businessReviewService,
      getExternalLinks: (...a: unknown[]) => getExternalLinks(...a),
      saveExternalLinks: (...a: unknown[]) => saveExternalLinks(...a),
    },
  }
})
vi.mock('@/hooks', () => ({ useAdminBranches: () => ({ data: [{ id: 'b1', name: 'Main' }] }) }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

import { ExternalReviewLinks } from '@/components/reviews/ExternalReviewLinks'
import { ExternalReviewLinksEditor } from '@/components/reviews/ExternalReviewLinksEditor'

const wrap = (node: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <NextIntlClientProvider locale="en" messages={en}>{node}</NextIntlClientProvider>
  </QueryClientProvider>
)

describe('external review links', () => {
  beforeEach(() => {
    getExternalLinks.mockReset()
    saveExternalLinks.mockReset()
  })

  it('shows each link with the rating it has there, opening in a new tab', async () => {
    getExternalLinks.mockResolvedValue([
      { id: '1', platform: 'google', label: 'Google Maps', url: 'https://maps.google.com/?cid=1', rating: 4.6, reviewCount: 230 },
      { id: '2', platform: 'other', label: 'Chilivery', url: 'https://chilivery.com/x', rating: null, reviewCount: null },
    ])
    render(wrap(<ExternalReviewLinks tenantId="t1" branchId="b1" />))
    const google = await screen.findByRole('link', { name: /Google Maps/ })
    expect(getExternalLinks).toHaveBeenCalledWith('t1', 'b1')
    expect(google).toHaveAttribute('href', 'https://maps.google.com/?cid=1')
    expect(google).toHaveAttribute('target', '_blank')
    expect(google.getAttribute('rel')).toContain('noopener')
    expect(google).toHaveTextContent('4.6')
    expect(google).toHaveTextContent('(230)')
    expect(screen.getByRole('link', { name: /Chilivery/ })).toBeInTheDocument()
    expect(screen.getByText('Ratings above were entered by the business, as shown on those sites.')).toBeInTheDocument()
  })

  it('renders nothing without links', async () => {
    getExternalLinks.mockResolvedValue([])
    const { container } = render(wrap(<ExternalReviewLinks tenantId="t1" />))
    await waitFor(() => expect(getExternalLinks).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('the owner adds a link and saves the whole list', async () => {
    getExternalLinks.mockResolvedValue([])
    saveExternalLinks.mockImplementation(async (_t: string, links: unknown[]) => links)
    render(wrap(<ExternalReviewLinksEditor tenantId="t1" canEdit />))
    await userEvent.click(await screen.findByRole('button', { name: 'Add link' }))
    await userEvent.type(screen.getByLabelText('Page address'), 'https://maps.google.com/?cid=9')
    await userEvent.type(screen.getByLabelText('Rating there (optional)'), '4.4')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(saveExternalLinks).toHaveBeenCalledWith('t1', [
        { platform: 'google', label: '', url: 'https://maps.google.com/?cid=9', rating: 4.4, reviewCount: null, branchId: null },
      ]),
    )
  })

  it('people who may only view cannot edit', async () => {
    getExternalLinks.mockResolvedValue([{ id: '1', platform: 'balad', label: 'Balad', url: 'https://balad.ir/p/1' }])
    render(wrap(<ExternalReviewLinksEditor tenantId="t1" canEdit={false} />))
    expect(await screen.findByDisplayValue('https://balad.ir/p/1')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('has the same texts in every console language', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]))
    const base = keys(en.externalReviews).sort()
    expect(keys(fa.externalReviews).sort()).toEqual(base)
    expect(keys(ar.externalReviews).sort()).toEqual(base)
  })
})
