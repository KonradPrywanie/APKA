import type { IsoDate, MealIngredient, Product, ShoppingItem } from '../types'
import { fromGrams } from './units'

/**
 * Minimalny kształt wejścia — sama lista składników.
 *
 * Celowo NIE przyjmujemy `DietDay`: agregacja nie potrzebuje wiedzieć nic
 * o makro, przepisach ani odchyleniach. Dzięki temu ta sama funkcja obsługuje
 * i świeżo wygenerowany tydzień (`DietDay`), i posiłki odczytane z bazy
 * (`PlannedMeal`), bez podrabiania struktur.
 */
export interface IngredientSource {
  ingredients: readonly MealIngredient[]
}

export interface DaySource {
  date: IsoDate
  meals: readonly IngredientSource[]
}

export interface ShoppingListDraft {
  weekStart: IsoDate
  /** Produkty do kupienia. */
  items: ShoppingItem[]
  /**
   * Sól, pieprz, oliwa, czosnek — rzeczy, które zwykle są w domu.
   * Na głównej liście tylko rozpraszają: „2 g soli" nikomu nie pomaga.
   */
  pantryItems: ShoppingItem[]
  /** Produkty z jadłospisu, których nie ma w katalogu — sygnał błędu danych. */
  unknownProductIds: string[]
}

/** Adapter: wynik `solveWeek()` → wejście agregacji. */
export function dietWeekToDays(
  week: readonly { date: IsoDate; day: { meals: readonly IngredientSource[] } | null }[],
): (DaySource | null)[] {
  return week.map(({ date, day }) => (day ? { date, meals: day.meals } : null))
}

export interface BuildShoppingListInput {
  weekStart: IsoDate
  days: readonly (DaySource | null | undefined)[]
  products: ReadonlyMap<string, Product>
}

export function buildShoppingList(input: BuildShoppingListInput): ShoppingListDraft {
  const totals = new Map<string, number>()
  const unknown = new Set<string>()

  for (const day of input.days) {
    if (!day) continue
    for (const meal of day.meals) {
      for (const ingredient of meal.ingredients) {
        if (!input.products.has(ingredient.productId)) {
          unknown.add(ingredient.productId)
          continue
        }
        totals.set(
          ingredient.productId,
          (totals.get(ingredient.productId) ?? 0) + ingredient.grams,
        )
      }
    }
  }

  const items: ShoppingItem[] = []
  const pantryItems: ShoppingItem[] = []

  for (const [productId, totalG] of totals) {
    const product = input.products.get(productId)
    if (!product) continue

    const display = fromGrams(totalG, product)

    // Ilość potrzebna, bez zaokrąglania do opakowań handlowych — patrz
    // uzasadnienie przy `ShoppingItem`.
    const item: ShoppingItem = {
      productId,
      totalG: Math.round(totalG),
      displayQty: display.quantity,
      displayUnit: display.unit,
      category: product.shoppingCategory,
      checked: false,
    }

    if (product.pantryStaple) pantryItems.push(item)
    else items.push(item)
  }

  const byName = nameComparator(input.products)
  items.sort(byName)
  pantryItems.sort(byName)

  return {
    weekStart: input.weekStart,
    items,
    pantryItems,
    unknownProductIds: [...unknown].sort(),
  }
}

export interface ShoppingCategoryGroup {
  category: string
  items: ShoppingItem[]
}

/** Grupowanie po kategorii — kolejność jak w sklepie, nie alfabetyczna. */
export function groupByCategory(items: readonly ShoppingItem[]): ShoppingCategoryGroup[] {
  const groups = new Map<string, ShoppingItem[]>()
  for (const item of items) {
    const bucket = groups.get(item.category)
    if (bucket) bucket.push(item)
    else groups.set(item.category, [item])
  }

  return [...groups.entries()]
    .map(([category, groupItems]) => ({ category, items: groupItems }))
    .sort((a, b) => categoryRank(a.category) - categoryRank(b.category))
}

/** Kolejność działów typowego sklepu — żeby nie krążyć po alejkach. */
const CATEGORY_ORDER: readonly string[] = [
  'Owoce i warzywa',
  'Mięso i ryby',
  'Nabiał i jaja',
  'Pieczywo',
  'Kasze i makarony',
  'Strączkowe',
  'Konserwy',
  'Tłuszcze',
  'Przyprawy',
]

function categoryRank(category: string): number {
  const index = CATEGORY_ORDER.indexOf(category)
  return index === -1 ? CATEGORY_ORDER.length : index
}

function nameComparator(products: ReadonlyMap<string, Product>) {
  return (a: ShoppingItem, b: ShoppingItem): number => {
    const nameA = products.get(a.productId)?.name ?? a.productId
    const nameB = products.get(b.productId)?.name ?? b.productId
    return nameA.localeCompare(nameB, 'pl')
  }
}
