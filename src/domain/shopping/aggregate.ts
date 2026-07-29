import type { IsoDate, MealIngredient, ShoppingItem, Unit } from '../types'
import { normalize } from '../text'
import { aisleFor, aisleRank } from './aisles'

/**
 * Minimalny kształt wejścia — sama lista składników plus przyprawy.
 *
 * Celowo NIE przyjmujemy `DietDay`: agregacja nie potrzebuje wiedzieć nic
 * o makro, przepisach ani odchyleniach. Dzięki temu ta sama funkcja obsługuje
 * i świeżo wygenerowany tydzień, i posiłki odczytane z bazy (`PlannedMeal`),
 * bez podrabiania struktur.
 */
export interface IngredientSource {
  ingredients: readonly MealIngredient[]
  /** Przyprawy z przepisu — bez gramatur, do sekcji „przyprawy i zapasy". */
  spices?: readonly string[]
}

export interface DaySource {
  date: IsoDate
  meals: readonly IngredientSource[]
}

export interface ShoppingListDraft {
  weekStart: IsoDate
  /** Składniki z ilościami — to się kupuje na wagę. */
  items: ShoppingItem[]
  /**
   * Przyprawy, zioła i składniki bez gramatury (czosnek, sok z cytryny,
   * erytrytol). Na głównej liście tylko rozpraszają: „2 g soli" nikomu nie
   * pomaga, a brak tej sekcji kazałby zgadywać, czym doprawić.
   */
  pantryItems: ShoppingItem[]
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
}

interface Bucket {
  name: string
  unit: Unit
  amount: number | null
}

/**
 * Buduje listę zakupów z tygodnia jadłospisu.
 *
 * Sumujemy po ZNORMALIZOWANEJ nazwie i jednostce. Normalizacja scala
 * „Oliwa z oliwek" z „oliwa z oliwek", ale świadomie NIE scala „Oliwa"
 * z „Oliwa z oliwek" — to mogą być dwie różne butelki, a łączenie nazw
 * po podobieństwie prowadziłoby do sumowania rzeczy, których nikt nie kazał
 * łączyć. Jednostka wchodzi do klucza, bo 200 g pomidorów i 200 ml passaty
 * to nie ta sama pozycja.
 */
export function buildShoppingList(input: BuildShoppingListInput): ShoppingListDraft {
  const buckets = new Map<string, Bucket>()
  const spices = new Map<string, string>()

  for (const day of input.days) {
    if (!day) continue
    for (const meal of day.meals) {
      for (const ingredient of meal.ingredients) {
        const key = `${normalize(ingredient.name)}|${ingredient.unit}`
        const bucket = buckets.get(key)

        if (!bucket) {
          buckets.set(key, {
            name: ingredient.name,
            unit: ingredient.unit,
            amount: ingredient.amount,
          })
          continue
        }
        // Pozycja bez ilości pozostaje bez ilości — dopisanie do niej sumy
        // z innego przepisu udawałoby wiedzę, której nie ma.
        if (bucket.amount !== null && ingredient.amount !== null) {
          bucket.amount += ingredient.amount
        } else {
          bucket.amount = null
        }
      }

      for (const spice of meal.spices ?? []) {
        /**
         * Klucz niezależny od KOLEJNOŚCI SŁÓW.
         *
         * Arkusz zapisuje to samo na dwa sposoby („świeża bazylia" i „bazylia
         * świeża"), a dwie takie pozycje obok siebie na liście wyglądają jak
         * dwie różne rzeczy do kupienia. Sortowanie słów scala je, nie scalając
         * przy tym „bazylii" z „bazylią suszoną" — to naprawdę różne produkty.
         */
        const key = normalize(spice).split(/\s+/).filter(Boolean).sort().join(' ')
        if (key) spices.set(key, spice)
      }
    }
  }

  const items: ShoppingItem[] = []
  const pantryItems: ShoppingItem[] = []

  for (const bucket of buckets.values()) {
    const item: ShoppingItem = {
      name: bucket.name,
      amount: bucket.amount === null ? null : round1(bucket.amount),
      unit: bucket.unit,
      category: aisleFor(bucket.name),
      checked: false,
    }
    // Bez gramatury nie ma czego odmierzać — takie pozycje idą do zapasów.
    if (item.amount === null) pantryItems.push(item)
    else items.push(item)
  }

  /**
   * Przyprawa, która jest już na liście jako składnik z gramaturą, nie wraca
   * drugi raz.
   *
   * Arkusz potrafi wymienić to samo w dwóch kolumnach: „Kakao ciemne (10g)"
   * w składnikach i „kakao" w przyprawach. Dwie pozycje o tej samej nazwie na
   * jednej liście zakupów wyglądają jak błąd i kuszą, żeby kupić dwa razy.
   */
  const known = new Set(
    [...buckets.values()].map((bucket) =>
      normalize(bucket.name).split(/\s+/).filter(Boolean).sort().join(' '),
    ),
  )
  for (const [key, spice] of spices) {
    if (known.has(key)) continue
    pantryItems.push({
      name: spice,
      amount: null,
      unit: 'g',
      category: 'Przyprawy i zioła',
      checked: false,
    })
  }

  items.sort(byNameInAisle)
  pantryItems.sort(byNameInAisle)

  return { weekStart: input.weekStart, items, pantryItems }
}

export interface ShoppingCategoryGroup {
  category: string
  items: ShoppingItem[]
}

/** Grupowanie po dziale — kolejność jak w sklepie, nie alfabetyczna. */
export function groupByCategory(items: readonly ShoppingItem[]): ShoppingCategoryGroup[] {
  const groups = new Map<string, ShoppingItem[]>()
  for (const item of items) {
    const bucket = groups.get(item.category)
    if (bucket) bucket.push(item)
    else groups.set(item.category, [item])
  }

  return [...groups.entries()]
    .map(([category, groupItems]) => ({ category, items: groupItems }))
    .sort((a, b) => aisleRank(a.category) - aisleRank(b.category))
}

function byNameInAisle(a: ShoppingItem, b: ShoppingItem): number {
  const rank = aisleRank(a.category) - aisleRank(b.category)
  return rank !== 0 ? rank : a.name.localeCompare(b.name, 'pl')
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}
