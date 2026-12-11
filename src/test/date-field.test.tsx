import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { DateField, DateTimeField } from '@/components/ui/DateField'
import fa from '@/i18n/locales/fa.json'
import en from '@/i18n/locales/en.json'

function renderIn(locale: 'fa' | 'en', ui: React.ReactElement) {
  const messages = locale === 'fa' ? fa : en
  return render(
    <NextIntlClientProvider locale={locale} messages={{ datePicker: messages.datePicker }} timeZone="Asia/Tehran">
      {ui}
    </NextIntlClientProvider>,
  )
}

describe('DateField', () => {
  it('shows a Persian month and returns a Gregorian day for fa', () => {
    const onChange = vi.fn()
    renderIn('fa', <DateField value="2026-12-11" onChange={onChange} aria-label="تاریخ" />)
    const trigger = screen.getByRole('button', { name: /تاریخ/ })
    expect(trigger.textContent).toContain('آذر')
    fireEvent.click(trigger)
    expect(screen.getByRole('dialog').textContent).toContain('آذر ۱۴۰۵')
    // 21 Azar 1405 = 2026-12-12
    fireEvent.click(screen.getByRole('button', { name: /۲۱ آذر ۱۴۰۵/ }))
    expect(onChange).toHaveBeenCalledWith('2026-12-12')
  })

  it('moves to the next Persian month', () => {
    renderIn('fa', <DateField value="2026-12-11" onChange={() => {}} aria-label="تاریخ" />)
    fireEvent.click(screen.getByRole('button', { name: /تاریخ/ }))
    fireEvent.click(screen.getByRole('button', { name: 'ماه بعد' }))
    expect(screen.getByRole('dialog').textContent).toContain('دی ۱۴۰۵')
  })

  it('uses Gregorian months for en and blocks days outside min/max', () => {
    const onChange = vi.fn()
    renderIn('en', <DateField value="2026-12-11" min="2026-12-10" onChange={onChange} aria-label="Date" />)
    fireEvent.click(screen.getByRole('button', { name: /Date/ }))
    expect(screen.getByRole('dialog').textContent).toContain('December 2026')
    const early = screen.getByRole('button', { name: /December 9, 2026/ })
    expect(early).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /December 10, 2026/ }))
    expect(onChange).toHaveBeenCalledWith('2026-12-10')
  })

  it('clears an optional date', () => {
    const onChange = vi.fn()
    renderIn('en', <DateField value="2026-12-11" onChange={onChange} aria-label="Date" />)
    fireEvent.click(screen.getByRole('button', { name: /Date/ }))
    fireEvent.click(screen.getByRole('button', { name: /Clear/ }))
    expect(onChange).toHaveBeenCalledWith('')
  })
})

describe('DateTimeField', () => {
  it('keeps the time when the day changes and the day when the time changes', () => {
    const onChange = vi.fn()
    renderIn('en', <DateTimeField value="2026-12-11T19:30" onChange={onChange} aria-label="Start" />)
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '08:15' } })
    expect(onChange).toHaveBeenLastCalledWith('2026-12-11T08:15')
    fireEvent.click(screen.getByRole('button', { name: /Start/ }))
    fireEvent.click(screen.getByRole('button', { name: /December 12, 2026/ }))
    expect(onChange).toHaveBeenLastCalledWith('2026-12-12T19:30')
  })
})
