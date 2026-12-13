import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import React from 'react'
import { Ltr } from '@/components/ui'
import { ltr, stripBidi } from '@/utils/bidi'

describe('ltr()', () => {
  it('wraps a value in a left-to-right isolate', () => {
    expect(ltr('+98 912 345 6789')).toBe('⁦+98 912 345 6789⁩')
    expect(ltr(3847)).toBe('⁦3847⁩')
  })

  it('leaves empty values empty, so `ltr(x) || "—"` still falls back', () => {
    expect(ltr('')).toBe('')
    expect(ltr(null)).toBe('')
    expect(ltr(undefined)).toBe('')
    expect(ltr(undefined) || '—').toBe('—')
  })

  it('stripBidi gives the plain value back', () => {
    expect(stripBidi(`سفارش ${ltr('#3847')}`)).toBe('سفارش #3847')
  })
})

describe('<Ltr>', () => {
  it('renders an isolated left-to-right span', () => {
    const { container } = render(<p dir="rtl">تلفن: <Ltr className="x">+98 912 345 6789</Ltr></p>)
    const el = container.querySelector('bdi')!
    expect(el.getAttribute('dir')).toBe('ltr')
    expect(el.className).toBe('x')
    expect(el.textContent).toBe('+98 912 345 6789')
  })
})
