import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import React from 'react'
import { EmailLink, PhoneLink } from '@/components/ui'
import { Input } from '@/components/ui/Input'
import { telHref } from '@/utils/phone'

describe('telHref()', () => {
  it.each([
    ['+98 912 345 6789', 'tel:+989123456789'],
    ['(021) 88-00 11', 'tel:021880011'],
    ['۰۹۱۲۳۴۵۶۷۸۹', 'tel:09123456789'],
    ['989123456789', 'tel:+989123456789'],
  ])('%s → %s', (shown, href) => expect(telHref(shown)).toBe(href))

  it.each(['', null, undefined, '—', '+98 ••• 6789', '+98 *** 6789'])('%s cannot be dialled', (v) => {
    expect(telHref(v)).toBeNull()
  })
})

describe('<PhoneLink> / <EmailLink>', () => {
  it('calls the number, icon first in a left-to-right unit', () => {
    render(<div dir="rtl"><PhoneLink value="+98 912 345 6789" /></div>)
    const link = screen.getByRole('link', { name: '+98 912 345 6789' })
    expect(link.getAttribute('href')).toBe('tel:+989123456789')
    expect(link.getAttribute('dir')).toBe('ltr')
    expect(link.firstElementChild?.tagName).toBe('svg')
  })

  it('email works the same way', () => {
    render(<div dir="rtl"><EmailLink value="a@b.ir" /></div>)
    const link = screen.getByRole('link', { name: 'a@b.ir' })
    expect(link.getAttribute('href')).toBe('mailto:a@b.ir')
    expect(link.getAttribute('dir')).toBe('ltr')
    expect(link.firstElementChild?.tagName).toBe('svg')
  })

  it('does not trigger a clickable row behind it', () => {
    const open = vi.fn()
    render(<div onClick={open}><PhoneLink value="02188001122" /></div>)
    fireEvent.click(screen.getByRole('link'))
    expect(open).not.toHaveBeenCalled()
  })

  it('is plain text without a dialable number or with link={false}, and nothing when empty', () => {
    const { container } = render(<><PhoneLink value="+98 *** 12" /><PhoneLink value="+989123456789" link={false} /></>)
    expect(container.querySelector('a')).toBeNull()
    expect(container.textContent).toContain('+989123456789')
    expect(render(<PhoneLink value="" />).container.innerHTML).toBe('')
  })
})

describe('phone fields', () => {
  it('keep their icon on the left, other fields on the page side', () => {
    const { container } = render(<><Input type="tel" leftIcon={<i />} /><Input leftIcon={<i />} /></>)
    const [phone, name] = [...container.querySelectorAll('input')]
    expect(phone.className).toContain('pl-10')
    expect(phone.previousElementSibling?.className).toContain('left-3')
    expect(name.className).toContain('ps-10')
    expect(name.previousElementSibling?.className).toContain('start-3')
  })
})
