import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Next.js only updates useSearchParams after history.replaceState when the
 * state passed in is not one of its own (no __NA marker). Passing
 * window.history.state made the Discover map need a page refresh to open.
 */
describe('Discover query string updates', () => {
  const src = readFileSync(join(process.cwd(), 'src/app/discover/DiscoverClientPage.tsx'), 'utf8')

  it('replaces the URL with a null state so Next.js syncs the search params', () => {
    expect(src).toMatch(/window\.history\.replaceState\(null,/)
    expect(src).not.toMatch(/replaceState\(window\.history\.state/)
  })
})
