import { describe, expect, it } from 'vitest'
import fa from '@/i18n/locales/fa.json'
import en from '@/i18n/locales/en.json'
import ar from '@/i18n/locales/ar.json'
import { BUSINESS_TYPE_VALUES } from '@/services/superadmin.service'
import { BUSINESS_TYPE_LABELS } from '@/types/marketplace'

type Messages = Record<string, unknown>
const get = (messages: Messages, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Messages)[k] : undefined), messages)

// Every list a business type's name is shown from.
const LISTS = ['marketplace.businessTypes', 'verticals.labels', 'superadmin.businessTypes']

describe('business type names', () => {
  for (const [locale, messages] of Object.entries({ fa, en, ar }) as [string, Messages][]) {
    it(`every type has a name in every list (${locale})`, () => {
      for (const list of LISTS) {
        for (const type of BUSINESS_TYPE_VALUES) {
          const name = get(messages, `${list}.${type}`)
          expect(typeof name === 'string' && name.trim().length > 0, `${locale} ${list}.${type}`).toBe(true)
        }
      }
    })
  }

  it('Discover knows every type (no raw keys like "gym")', () => {
    for (const type of BUSINESS_TYPE_VALUES) expect(BUSINESS_TYPE_LABELS[type], type).toBeTruthy()
  })

  it('a gym is a sports club in Persian, not the customer club', () => {
    for (const list of LISTS) expect(get(fa, `${list}.gym`)).toBe('باشگاه ورزشی')
  })

  it('one type has one Persian name everywhere', () => {
    for (const type of ['restaurant', 'cafe', 'bar', 'food_truck', 'food_court', 'mobile_cafe', 'gym', 'clinic']) {
      const names = new Set(LISTS.map((list) => get(fa, `${list}.${type}`)))
      expect(names.size, `${type}: ${[...names].join(' / ')}`).toBe(1)
    }
  })
})
