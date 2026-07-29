import { describe, expect, it } from 'vitest'
import type { Product } from '../types'
import { PRODUCTS_BY_ID } from '@/data/products'
import { RECIPES } from '@/data/recipes'
import { macros } from '../calc/macros'
import { solveWeek, type DietCatalog } from '../diet/solver'
import { buildShoppingList, dietWeekToDays, groupByCategory } from './aggregate'
import { formatAmount, formatNumber, fromGrams, packsNeeded, toGrams } from './units'

function productOf(id: string): Product {
  const product = PRODUCTS_BY_ID.get(id)
  if (!product) throw new Error(`Brak produktu ${id}`)
  return product
}

describe('konwersje jednostek', () => {
  it('mililitry przeliczamy przez gęstość, nie jeden do jednego', () => {
    const oil = productOf('olive-oil') // 0,91 g/ml
    expect(toGrams(100, 'ml', oil)).toBeCloseTo(91, 5)
    expect(fromGrams(91, oil)).toEqual({ quantity: 100, unit: 'ml' })

    const milk = productOf('milk-2') // 1,03 g/ml
    expect(toGrams(1000, 'ml', milk)).toBeCloseTo(1030, 5)
  })

  it('sztuki przeliczamy przez masę jednej sztuki', () => {
    const egg = productOf('egg') // 55 g
    expect(toGrams(3, 'piece', egg)).toBe(165)
    expect(fromGrams(165, egg)).toEqual({ quantity: 3, unit: 'piece' })
  })

  it('sztuki zaokrąglamy w górę — nie kupi się 1,4 jajka', () => {
    const egg = productOf('egg')
    expect(fromGrams(56, egg).quantity).toBe(2)
    expect(fromGrams(110, egg).quantity).toBe(2)
    expect(fromGrams(111, egg).quantity).toBe(3)
  })

  it('łyżki i łyżeczki przeliczamy przez objętość i gęstość', () => {
    const oil = productOf('olive-oil')
    expect(toGrams(1, 'tbsp', oil)).toBeCloseTo(15 * 0.91, 5)
    expect(toGrams(1, 'tsp', oil)).toBeCloseTo(5 * 0.91, 5)
  })

  it('odrzuca sztuki dla produktu bez zdefiniowanej masy sztuki', () => {
    expect(() => toGrams(1, 'piece', productOf('rice-white'))).toThrow(RangeError)
  })
})

describe('formatAmount', () => {
  it('przeskakuje na kilogramy powyżej 1000 g', () => {
    const chicken = productOf('chicken-breast')
    expect(formatAmount(800, chicken)).toBe('800 g')
    expect(formatAmount(2300, chicken)).toBe('2,3 kg')
    expect(formatAmount(1000, chicken)).toBe('1 kg')
  })

  it('przeskakuje na litry powyżej 1000 ml', () => {
    const milk = productOf('milk-2')
    expect(formatAmount(515, milk)).toBe('500 ml')
    expect(formatAmount(2060, milk)).toBe('2 l')
  })

  it('sztuki podaje jako sztuki', () => {
    expect(formatAmount(1100, productOf('egg'))).toBe('20 szt.')
    expect(formatAmount(480, productOf('banana'))).toBe('4 szt.')
  })

  it('używa polskiego przecinka i nie zostawia zbędnych zer', () => {
    expect(formatNumber(2.3)).toBe('2,3')
    expect(formatNumber(2)).toBe('2')
    expect(formatNumber(1.25)).toBe('1,25')
    expect(formatNumber(1.5)).toBe('1,5')
  })
})

describe('packsNeeded', () => {
  it('zaokrągla w górę do pełnych opakowań', () => {
    const rice = productOf('rice-white') // 1000 g
    expect(packsNeeded(1800, rice)).toBe(2)
    expect(packsNeeded(1000, rice)).toBe(1)
    expect(packsNeeded(1001, rice)).toBe(2)
    expect(packsNeeded(100, rice)).toBe(1)
  })

  it('zwraca null dla produktów sprzedawanych luzem', () => {
    expect(packsNeeded(500, productOf('tomato'))).toBeNull()
    expect(packsNeeded(500, productOf('banana'))).toBeNull()
  })
})

describe('buildShoppingList', () => {
  const catalog: DietCatalog = { recipes: RECIPES, products: PRODUCTS_BY_ID }
  const week = solveWeek({
    targets: macros({ kcal: 2207, goal: 'cut', weightKg: 80, heightCm: 180 }).macros,
    mealSplit: { breakfast: 0.25, lunch: 0.35, snack: 0.15, dinner: 0.25 },
    restrictions: { style: 'omnivore', allergens: [], dislikedTags: [], excludedProductIds: [] },
    catalog,
    seedBase: 'zakupy',
    startDate: '2026-08-03',
    maxPrepMinutes: 45,
  })
  const list = buildShoppingList({
    weekStart: '2026-08-03',
    days: dietWeekToDays(week),
    products: PRODUCTS_BY_ID,
  })

  it('sumuje ten sam produkt z całego tygodnia', () => {
    const expected = new Map<string, number>()
    for (const { day } of week) {
      for (const meal of day?.meals ?? []) {
        for (const ing of meal.ingredients) {
          expected.set(ing.productId, (expected.get(ing.productId) ?? 0) + ing.grams)
        }
      }
    }

    for (const item of [...list.items, ...list.pantryItems]) {
      expect(item.totalG, item.productId).toBe(Math.round(expected.get(item.productId) as number))
    }
    expect(list.items.length + list.pantryItems.length).toBe(expected.size)
  })

  it('nie gubi ani nie dubluje żadnego produktu', () => {
    const ids = [...list.items, ...list.pantryItems].map((i) => i.productId)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('przyprawy i zapasy idą do osobnej sekcji', () => {
    const pantryIds = list.pantryItems.map((i) => i.productId)
    expect(pantryIds).toContain('salt')
    expect(list.items.map((i) => i.productId)).not.toContain('salt')

    for (const item of list.pantryItems) {
      expect(productOf(item.productId).pantryStaple, item.productId).toBe(true)
    }
    for (const item of list.items) {
      expect(productOf(item.productId).pantryStaple, item.productId).toBe(false)
    }
  })

  it('produkty dyskretne mają całkowitą liczbę sztuk', () => {
    let checked = 0
    for (const item of list.items) {
      const product = productOf(item.productId)
      if (product.displayUnit !== 'piece') continue
      checked++
      expect(Number.isInteger(item.displayQty), product.name).toBe(true)
      expect(item.displayQty).toBeGreaterThanOrEqual(1)
      expect(item.totalG % (product.gramsPerPiece as number), product.name).toBe(0)
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('produkty w opakowaniach mają policzoną liczbę opakowań', () => {
    let checked = 0
    for (const item of list.items) {
      const product = productOf(item.productId)
      if (!product.packSizeG) continue
      checked++
      expect(item.packs, product.name).toBe(Math.ceil(item.totalG / product.packSizeG - 1e-9))
      expect((item.packs as number) * product.packSizeG).toBeGreaterThanOrEqual(item.totalG)
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('nie zostawia pozycji o zerowej ilości', () => {
    for (const item of [...list.items, ...list.pantryItems]) {
      expect(item.totalG, item.productId).toBeGreaterThan(0)
      expect(item.displayQty, item.productId).toBeGreaterThan(0)
    }
  })

  it('każdy produkt z jadłospisu istnieje w katalogu', () => {
    expect(list.unknownProductIds).toEqual([])
  })

  it('zgłasza produkty nieznane, zamiast je po cichu pomijać', () => {
    const trimmed = new Map(PRODUCTS_BY_ID)
    trimmed.delete('salt')
    const result = buildShoppingList({
      weekStart: '2026-08-03',
      days: dietWeekToDays(week),
      products: trimmed,
    })
    expect(result.unknownProductIds).toContain('salt')
  })

  it('pusty tydzień daje pustą listę, nie wyjątek', () => {
    const empty = buildShoppingList({
      weekStart: '2026-08-03',
      days: dietWeekToDays([{ date: '2026-08-03', day: null }]),
      products: PRODUCTS_BY_ID,
    })
    expect(empty.items).toEqual([])
    expect(empty.pantryItems).toEqual([])
  })

  it('lista tygodniowa ma sensowną skalę — kilka kilogramów, nie kilkaset gramów', () => {
    const totalG = [...list.items].reduce((sum, i) => sum + i.totalG, 0)
    expect(totalG).toBeGreaterThan(5000)
    expect(totalG).toBeLessThan(40000)
  })
})

describe('groupByCategory', () => {
  const catalog: DietCatalog = { recipes: RECIPES, products: PRODUCTS_BY_ID }
  const week = solveWeek({
    targets: macros({ kcal: 2400, goal: 'maintain', weightKg: 80, heightCm: 180 }).macros,
    mealSplit: { breakfast: 0.25, lunch: 0.35, snack: 0.15, dinner: 0.25 },
    restrictions: { style: 'omnivore', allergens: [], dislikedTags: [], excludedProductIds: [] },
    catalog,
    seedBase: 'grupy',
    startDate: '2026-08-03',
  })
  const list = buildShoppingList({
    weekStart: '2026-08-03',
    days: dietWeekToDays(week),
    products: PRODUCTS_BY_ID,
  })

  it('grupuje bez gubienia pozycji', () => {
    const groups = groupByCategory(list.items)
    const grouped = groups.flatMap((g) => g.items)
    expect(grouped).toHaveLength(list.items.length)
  })

  it('każda pozycja trafia do swojej kategorii', () => {
    for (const group of groupByCategory(list.items)) {
      for (const item of group.items) {
        expect(item.category).toBe(group.category)
      }
    }
  })

  it('kolejność działów odpowiada obchodowi sklepu, nie alfabetowi', () => {
    const categories = groupByCategory(list.items).map((g) => g.category)
    const produce = categories.indexOf('Owoce i warzywa')
    const spices = categories.indexOf('Przyprawy')
    if (produce !== -1 && spices !== -1) {
      expect(produce).toBeLessThan(spices)
    }
    // Alfabetycznie „Kasze" byłyby przed „Owocami" — sprawdzamy, że nie są.
    const grains = categories.indexOf('Kasze i makarony')
    if (produce !== -1 && grains !== -1) {
      expect(produce).toBeLessThan(grains)
    }
  })
})
