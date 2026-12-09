/**
 * Which language the public menu asks the API for (`?lang=`).
 *
 * Items, categories, options and tags keep the owner's own text plus
 * translations (backend menu.i18n); the API swaps a translation in when the
 * request carries `lang`. Only storefront pages ask: console and dashboard
 * screens edit the owner's own text and must never receive translations.
 */
export const MENU_LANGUAGES = ['fa', 'en', 'ar'] as const
export type MenuLanguage = (typeof MENU_LANGUAGES)[number]

const OWNER_PATHS = ['/console', '/dashboard', '/admin', '/superadmin']

export function isMenuLanguage(code: string): code is MenuLanguage {
  return (MENU_LANGUAGES as readonly string[]).includes(code)
}

/** The page language when this is a storefront page, else ''. */
export function publicMenuLanguage(
  pathname: string = typeof window === 'undefined' ? '' : window.location.pathname,
  pageLang: string = typeof document === 'undefined' ? '' : document.documentElement.lang,
): string {
  if (!pathname || OWNER_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return ''
  const code = (pageLang || '').toLowerCase().split('-')[0] ?? ''
  return isMenuLanguage(code) ? code : ''
}

/** `{ lang }` for request params when a language applies, else `{}`. */
export function langParam(lang?: string): { lang?: string } {
  return lang ? { lang } : {}
}
