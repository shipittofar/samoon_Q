import { describe, expect, it } from 'vitest'
import { formatIngredients, matchesNameOrIngredient, parseIngredients } from '@/lib/ingredients'
import { menuItemFormToWriteRequest, menuItemToFormInput } from '@/types/menu-item'
import type { MenuItem } from '@/types'

describe('ingredients', () => {
  it('reads one line with Persian or Latin commas, without repeats', () => {
    expect(parseIngredients(' گوشت، پنیر ,گوشت,, ')).toEqual(['گوشت', 'پنیر'])
    expect(formatIngredients(['گوشت', 'پنیر'])).toBe('گوشت، پنیر')
    expect(formatIngredients(['Beef', 'Cheese'])).toBe('Beef, Cheese')
    expect(formatIngredients(undefined)).toBe('')
  })
  it('finds items by name or ingredient, whatever the keyboard', () => {
    const item = { name: 'پیتزا', ingredients: ['پنیر'] }
    expect(matchesNameOrIngredient(item, 'پنير')).toBe(true)
    expect(matchesNameOrIngredient(item, 'پیتزا')).toBe(true)
    expect(matchesNameOrIngredient(item, 'قارچ')).toBe(false)
    expect(matchesNameOrIngredient({ name: 'x' }, '')).toBe(true)
  })
  it('goes through the item form, and can be emptied', () => {
    const form = menuItemToFormInput({ name: 'Pizza', price: 1, ingredients: ['Beef', 'Cheese'] } as MenuItem)
    expect(menuItemFormToWriteRequest(form).ingredients).toEqual(['Beef', 'Cheese'])
    expect(menuItemFormToWriteRequest({ ...form, ingredients: '' }).ingredients).toEqual([])
    expect(menuItemFormToWriteRequest({ ...form, ingredients: undefined })).not.toHaveProperty('ingredients')
  })
})
