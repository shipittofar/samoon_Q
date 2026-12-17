import type { AnchorHTMLAttributes, ReactNode } from 'react'
import { Globe, Mail, Phone, type LucideIcon } from 'lucide-react'
import { telHref } from '@/utils/phone'
import { cn } from '@/utils'

interface ContactLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'children'> {
  value: string | null | undefined
  /** false: the text alone, e.g. where a row already has its own icon. */
  icon?: boolean
  iconClassName?: string
}

interface PhoneLinkProps extends ContactLinkProps {
  /** false: plain text, for the user's own number. */
  link?: boolean
}

/**
 * Icon and value are one left-to-right unit in every language: the icon is
 * always on the left of the number / address. The unit itself is inline, so it
 * still lines up with the start of its cell. Clicks do not reach a clickable
 * row behind it.
 */
function ContactRow({ href, icon: Icon, showIcon, iconClassName, className, children, onClick, ...props }:
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
    href: string | null; icon: LucideIcon; showIcon: boolean; iconClassName?: string; children: ReactNode
  }) {
  const cls = cn('inline-flex max-w-full items-center gap-1', href && 'hover:underline', className)
  const body = (
    <>
      {showIcon && <Icon className={cn('h-3.5 w-3.5 shrink-0', iconClassName)} aria-hidden="true" />}
      <span className="min-w-0 break-words">{children}</span>
    </>
  )
  if (!href) return <span dir="ltr" className={cls}>{body}</span>
  return (
    <a {...props} href={href} dir="ltr" className={cls} onClick={(e) => { e.stopPropagation(); onClick?.(e) }}>
      {body}
    </a>
  )
}

/** A phone number that calls when pressed. Shown as text if it cannot be dialled. */
export function PhoneLink({ value, icon = true, link = true, ...props }: PhoneLinkProps) {
  if (!value?.trim()) return null
  return <ContactRow {...props} href={link ? telHref(value) : null} icon={Phone} showIcon={icon}>{value}</ContactRow>
}

/** An email address that opens a new message. */
export function EmailLink({ value, icon = true, ...props }: ContactLinkProps) {
  if (!value?.trim()) return null
  return <ContactRow {...props} href={`mailto:${value.trim()}`} icon={Mail} showIcon={icon}>{value}</ContactRow>
}

/** A website that opens in a new tab, shown without its https://. "www.x.com"
 *  saved without one gets it in the link, or it would open under this site. */
export function WebsiteLink({ value, icon = true, ...props }: ContactLinkProps) {
  if (!value?.trim()) return null
  return (
    <ContactRow target="_blank" rel="noopener noreferrer" {...props} href={/^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`} icon={Globe} showIcon={icon}>
      {value.replace(/^https?:\/\//, '')}
    </ContactRow>
  )
}
