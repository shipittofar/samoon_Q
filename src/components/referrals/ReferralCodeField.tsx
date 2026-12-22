'use client'

/**
 * Optional "invite code" on the signup profile step. Filled in by itself when
 * the visitor came through an invite link; register() sends whatever is kept
 * (src/lib/referral.ts), so this only edits the kept code.
 */
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Gift } from 'lucide-react'
import { Input } from '@/components/ui/Input'
import { normalizeReferralCode, rememberReferral, storedReferral } from '@/lib/referral'

export function ReferralCodeField() {
  const t = useTranslations('referrals.signup')
  const [code, setCode] = useState('')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const kept = storedReferral()
    if (kept) {
      setCode(kept.code)
      setOpen(true)
    }
  }, [])

  const change = (value: string) => {
    const next = normalizeReferralCode(value)
    setCode(next)
    const kept = storedReferral()
    rememberReferral(next, { fromLink: Boolean(kept?.fromLink && kept.code === next), days: 1 })
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 text-sm text-[var(--accent-text)] hover:underline"
      >
        <Gift className="h-4 w-4" aria-hidden="true" />
        {t('haveCode')}
      </button>
    )
  }
  return (
    <Input
      label={t('label')}
      hint={t('hint')}
      value={code}
      dir="ltr"
      autoComplete="off"
      autoCapitalize="characters"
      spellCheck={false}
      maxLength={20}
      onChange={(e) => change(e.target.value)}
    />
  )
}
