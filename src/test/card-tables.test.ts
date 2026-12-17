import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// On phones no table may stay a wide, side-scrolling list: each row is a card
// (.card-table in globals.css). That needs the class on the table and, on each
// cell, either its label or its place on the card.
const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.tsx') && !f.includes('.test.'))
  .map((f) => join('src', f))
  .map((file) => ({ file, code: readFileSync(file, 'utf8') }))
  .filter(({ file, code }) => /<(table|Table)\b/.test(code) && !file.endsWith(join('ui', 'Table.tsx')))

describe('tables on phones', () => {
  it('finds the tables', () => expect(files.length).toBeGreaterThan(15))

  it.each(files)('$file shows its rows as cards', ({ code }) => {
    for (const tag of code.match(/<table\b[^>]*>/g) ?? []) expect(tag).toContain('card-table')
    const cells = (code.match(/<(?:td|TableCell)\b[^>]*>/g) ?? []).filter((tag) => !tag.endsWith('/>'))
    expect(cells.length).toBeGreaterThan(0)
    for (const cell of cells) expect(cell).toMatch(/data-(label|card)=/)
  })
})
