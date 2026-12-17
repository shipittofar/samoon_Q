/** An item's ingredients as people type them ("Beef, Cheese") and as they are stored. */
const SEPARATORS = /[,،؛;\n]+/

export function parseIngredients(text: string): string[] {
  const seen = new Map<string, string>()
  for (const part of text.split(SEPARATORS)) {
    const name = part.trim().replace(/\s+/g, ' ')
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name)
  }
  return [...seen.values()]
}

/** Joined with the comma of the names' own script. */
export function formatIngredients(names: string[] | undefined): string {
  if (!names?.length) return ''
  return names.join(/[\u0600-\u06ff]/.test(names.join('')) ? '، ' : ', ')
}

/** One spelling for searching: Arabic letters typed on an Arabic keyboard match Persian ones, spaces ignored. */
function searchKey(text: string): string {
  return text.toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c]+/g, '')
}

/** Whether the item's name or one of its ingredients contains the searched text. */
export function matchesNameOrIngredient(item: { name: string; ingredients?: string[] }, query: string): boolean {
  const key = searchKey(query)
  return !key || [item.name, ...(item.ingredients ?? [])].some((text) => searchKey(text).includes(key))
}
