import { useCallback } from 'react'
import { useLocale } from 'next-intl'
import { formatMoney } from '@/lib/currency'
import { useCurrencyStore } from '@/stores/currency'

/** formatMoney bound to the page language and the platform's currency table. */
export function useMoney() {
  const locale = useLocale()
  const table = useCurrencyStore((s) => s.table)
  return useCallback((amount: string | number, code: string) => formatMoney(amount, code, locale, table), [locale, table])
}
