'use client'

import { useTranslations } from 'next-intl'
import { Input } from '@/components/ui/Input'
import { DEFAULT_MAX_CONCURRENT, RULE_FIELDS, ruleOutOfRange, type RuleField, type RuleLimits, type RuleValues } from '@/services/reservation-rules.service'

/**
 * Rule fields; an empty one shows (and uses) the inherited value.
 * ``maxCapacity``: the branch's guest capacity (null = none set), or left out
 * on the platform page. It decides what an empty max_concurrent means.
 */
export function ReservationRulesForm({
  values,
  inherited,
  limits,
  disabled,
  maxCapacity,
  onChange,
}: {
  values: RuleValues
  inherited: RuleValues
  limits: RuleLimits
  disabled?: boolean
  maxCapacity?: number | null
  onChange: (next: RuleValues) => void
}) {
  const t = useTranslations('console.reservationRules')
  const unset = (field: RuleField) =>
    field !== 'max_concurrent'
      ? t('noLimit')
      : maxCapacity === undefined
        ? t('concurrentDefault')
        : maxCapacity === null
          ? String(DEFAULT_MAX_CONCURRENT)
          : t('noLimit')
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {RULE_FIELDS.map((field) => {
        const [min, max] = limits[field]
        const base = inherited[field]
        return (
          <div key={field}>
            <Input
              label={t(`fields.${field}`)}
              type="number"
              inputMode="numeric"
              dir="ltr"
              min={min}
              max={max}
              step={1}
              disabled={disabled}
              value={values[field] ?? ''}
              placeholder={base === null || base === undefined ? unset(field) : String(base)}
              error={ruleOutOfRange(field, values[field], limits) ? t('range', { min, max }) : undefined}
              onChange={(e) => onChange({ ...values, [field]: e.target.value === '' ? null : Number(e.target.value) })}
            />
            <p className="mt-1 text-xs text-[var(--fg-muted)]">
              {t(`hints.${field}`)} {t('inherited', { value: base === null || base === undefined ? unset(field) : String(base) })}
            </p>
          </div>
        )
      })}
    </div>
  )
}

export function rulesValid(values: RuleValues, limits: RuleLimits): boolean {
  return RULE_FIELDS.every((f) => !ruleOutOfRange(f, values[f], limits))
}
