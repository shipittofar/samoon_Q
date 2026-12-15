import { describe, it, expect, vi, beforeAll } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MenuCategoryRail } from '@/components/menu/MenuCategoryRail'

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}))

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
})

const categories = [
  { id: '', name: 'All' },
  { id: 'c1', name: 'Pizza', image: '/pizza.jpg' },
  { id: 'c2', name: 'Drinks', icon: '🥤' },
]

function setup(activeId = '') {
  const onSelect = vi.fn()
  const view = render(
    <MenuCategoryRail
      categories={categories}
      activeId={activeId}
      onSelect={onSelect}
      ariaLabel="Menu categories"
      reduceMotion
    />,
  )
  return { onSelect, ...view }
}

describe('MenuCategoryRail', () => {
  it('marks only the active category', () => {
    setup('c1')
    expect(screen.getByRole('navigation', { name: 'Menu categories' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pizza' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: 'All' })).not.toHaveAttribute('aria-current')
  })

  it('names a category by its text only, not its picture or emoji', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Pizza' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Drinks' })).toBeInTheDocument()
  })

  it('reports the tapped category, with an empty id for the whole menu', async () => {
    const { onSelect } = setup('c1')
    await userEvent.click(screen.getByRole('button', { name: 'Drinks' }))
    await userEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(onSelect.mock.calls).toEqual([['c2'], ['']])
  })
})
