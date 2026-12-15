import { describe, it, expect, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Drawer } from '@/components/ui/Modal'
import { lockPageScroll } from '@/lib/scroll-lock'

afterEach(() => document.documentElement.removeAttribute('dir'))

describe('Drawer side', () => {
  // `right` animates from the physical right edge, so it must also rest there.
  it.each([
    ['ltr', 'justify-end'],
    ['rtl', 'justify-start'],
  ])('rests on the physical right in %s', (dir, expected) => {
    document.documentElement.setAttribute('dir', dir)
    render(<Drawer open onClose={() => {}} title="Panel" side="right">x</Drawer>)
    expect(screen.getByRole('dialog').parentElement).toHaveClass(expected)
  })
})

describe('lockPageScroll', () => {
  it('keeps the page locked until the last overlay closes', () => {
    const releaseCart = lockPageScroll()
    const releaseDialog = lockPageScroll()
    releaseDialog()
    releaseDialog()
    expect(document.body.style.overflow).toBe('hidden')
    releaseCart()
    expect(document.body.style.overflow).toBe('')
  })
})
