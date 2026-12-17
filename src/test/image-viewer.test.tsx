/** The zoomable picture viewer. */
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import en from '@/i18n/locales/en.json'
import { ImageViewer, zoomAt } from '@/components/ui/ImageViewer'

const STAGE = { width: 800, height: 600 }

describe('zoomAt', () => {
  it('keeps the point under the cursor in place', () => {
    const v = zoomAt({ scale: 1, x: 0, y: 0 }, 2, { x: 100, y: -50 }, STAGE)
    // The picture point that was at (100, -50) is still there.
    expect([100 * 2 + v.x, -50 * 2 + v.y]).toEqual([100, -50])
  })
  it('stays between fitted and the largest zoom, and inside the stage', () => {
    expect(zoomAt({ scale: 2, x: 300, y: 0 }, 0.1, { x: 0, y: 0 }, STAGE)).toEqual({ scale: 1, x: 0, y: 0 })
    expect(zoomAt({ scale: 5, x: 0, y: 0 }, 50, { x: 0, y: 0 }, STAGE).scale).toBe(6)
    expect(zoomAt({ scale: 2, x: 9999, y: -9999 }, 2, { x: 0, y: 0 }, STAGE)).toEqual({ scale: 2, x: 400, y: -300 })
  })
})

describe('ImageViewer', () => {
  const images = [{ url: '/1.jpg', alt: 'Photo 1' }, { url: '/2.jpg', alt: 'Photo 2' }]
  const open = (onIndexChange = vi.fn(), onClose = vi.fn()) => {
    render(
      <NextIntlClientProvider locale="en" messages={en as never}>
        <ImageViewer open images={images} index={0} onIndexChange={onIndexChange} onClose={onClose} />
      </NextIntlClientProvider>,
    )
    return { onIndexChange, onClose }
  }

  it('zooms in, back to the window, and moves between pictures', () => {
    const { onIndexChange, onClose } = open()
    expect(screen.getByRole('dialog', { name: 'Photo 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.imageViewer.zoomOut })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: en.imageViewer.zoomIn }))
    expect(screen.getByText('150%')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: en.imageViewer.fit }))
    fireEvent.doubleClick(screen.getByTestId('image-viewer-stage'))
    expect(screen.getByText('250%')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: en.imageViewer.next }))
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(onIndexChange.mock.calls).toEqual([[1], [1]])
    expect(screen.getByRole('button', { name: en.imageViewer.previous })).toBeDisabled()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })
})
