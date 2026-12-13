import type { HTMLAttributes } from 'react'

/**
 * A left-to-right island inside page text: phone numbers, emails, URLs, slugs
 * and codes keep their own order on Persian/Arabic pages ("+98 912…" never
 * becomes "…912 98+"). It is inline and isolated, so the text around it and
 * the block's alignment stay as they are. For plain strings (t() values,
 * aria-labels) use ltr() from '@/utils/bidi'.
 */
export function Ltr({ children, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <bdi dir="ltr" {...props}>
      {children}
    </bdi>
  )
}
