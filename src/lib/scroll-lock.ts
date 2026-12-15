/**
 * Page scroll lock shared by every overlay (Modal, Drawer).
 *
 * Counted, so closing a dialog that sits on top of the cart does not unlock the
 * page under the still-open cart. The scrollbar's space is kept while locked:
 * without it the page jumps sideways as the overlay starts to move.
 */
let locks = 0

export function lockPageScroll(): () => void {
  const root = document.documentElement
  if (locks === 0) {
    if (window.innerWidth > root.clientWidth) root.style.setProperty('scrollbar-gutter', 'stable')
    document.body.style.overflow = 'hidden'
  }
  locks += 1

  let released = false
  return () => {
    if (released) return
    released = true
    locks -= 1
    if (locks > 0) return
    document.body.style.overflow = ''
    root.style.removeProperty('scrollbar-gutter')
  }
}
