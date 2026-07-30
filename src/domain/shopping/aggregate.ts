import type { IsoDate, MealIngredient, ShoppingItem } from '../types'
import { normalize } from '../text'
import { aisleFor, aisleRank } from './aisles'

/**
 * Minimalny kształt wejścia — sama lista składników.
 *
 * Celowo NIE przyjmujemy `DietDay`: agregacja nie potrzebuje wiedzieć nic
 * o makro, przepisach ani odchyleniach. Dzięki temu ta sama funkcja obsługuje
 * i świeżo wygenerowany tydzień, i posiłki odczytane z bazy (`PlannedMeal`),
 * bez podrabiania struktur.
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
  /** Wszystko do kupienia, pogrupowane po działach sklepu. */
  items: ShoppingItem[]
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
  unit: ShoppingItem['unit']
  amount: number | null
}

/**
 * PRZYPRAWY NIE WCHODZĄ NA LISTĘ ZAKUPÓW.
 *
 * Decyzja użytkowniczki i widać, skąd się wzięła: kolumna „Pasujące przyprawy
 * i zioła" z arkusza dawała ponad dwadzieścia pozycji w stylu „sól", „pieprz",
 * „oregano", „bazylia świeża" — rzeczy, które albo są w domu, albo kupuje się
 * raz na kwartał. Na liście tygodniowej były wyłącznie szumem między
 * kilogramami mięsa i warzyw.
 *
 * Przyprawy nie znikają z aplikacji: zostają w karcie posiłku obok instrukcji,
 * czyli tam, gdzie są potrzebne — przy garnku, nie w sklepie.
 *
 * WYJĄTEK: czosnek. Jest w przepisach składnikiem, nie doprawieniem, kupuje się
 * go świeżego co tydzień i trafia do warzyw (`aisleFor` odsyła go do „Owoce
 * i warzywa"). Dlatego lista terminów zawiera „czosnek granulowany", ale nie
 * sam „czosnek".
 */
/**
 * Dopasowanie po CAŁYM SŁOWIE, nie po fragmencie.
 *
 * Wyszło z podglądu listy zakupów: fragment „bazyli" wyrzucał „Pesto zielone
 * bazyliowe" — słoik pesto, który trzeba kupić. Przy dopasowaniu po słowie
 * „bazylia" zostaje przyprawą, a „bazyliowe" przymiotnikiem w nazwie produktu.
 */
const SEASONING_WORDS: readonly string[] = [
  'sol',
  'soli',
  'pieprz',
  'pieprzu',
  'oregano',
  'bazylia',
  'bazylii',
  'majeranek',
  'majeranku',
  'tymianek',
  'tymianku',
  'rozmaryn',
  'rozmarynu',
  'kminek',
  'kminku',
  'kmin',
  'kolendra',
  'kolendry',
  'kurkuma',
  'kurkumy',
  'cynamon',
  'cynamonu',
  'wanilia',
  'wanilii',
  'chili',
  'curry',
  'papryczka',
  'goździki',
  'gozdziki',
  'estragon',
  'lubczyk',
  'szafran',
]

/** Zwroty wielowyrazowe — tu fragment jest w porządku, bo jest długi i konkretny. */
const SEASONING_PHRASES: readonly string[] = [
  'ziele angielskie',
  'lisc laurowy',
  'liscie laurowe',
  'ziola prowansalskie',
  'ziola wloskie',
  'zioła',
  'przyprawa',
  'przyprawy',
  'papryka slodka',
  'papryka wedzona',
  'papryka ostra',
  'papryka w proszku',
  'galka muszkatolowa',
  'czosnek granulowany',
  'czosnek w proszku',
  'cebula granulowana',
  'slodzik',
  'ksylitol',
  'ekstrakt',
  'sol morska',
  'sol himalajska',
  'sol czosnkowa',
]

/**
 * Czy nazwa to przyprawa, której nie kupujemy tygodniowo.
 *
 * Czosnek jest wyjątkiem, o który poprosiła użytkowniczka: w przepisach jest
 * składnikiem, kupuje się go świeżego i trafia do warzyw. Granulowany
 * i w proszku to już doprawienie — te wypadają.
 */
export function isSeasoning(name: string): boolean {
  const text = normalize(name)
  if (SEASONING_PHRASES.some((phrase) => text.includes(phrase))) return true
  const words = text.split(/[\s,()/]+/).filter(Boolean)
  return words.some((word) => SEASONING_WORDS.includes(word))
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
 *
 * Składniki bez podanej ilości (czosnek, sok z cytryny, erytrytol) ZOSTAJĄ
 * na liście — to nadal rzeczy do kupienia, tylko bez gramatury. Pokazujemy je
 * w swoim dziale z adnotacją „do smaku", zamiast odsyłać do osobnej sekcji
 * „zapas": przy zakupach liczy się półka w sklepie, nie to, czy przepis podał
 * gramaturę.
 */
export function buildShoppingList(input: BuildShoppingListInput): ShoppingListDraft {
  const buckets = new Map<string, Bucket>()

  for (const day of input.days) {
    if (!day) continue
    for (const meal of day.meals) {
      for (const ingredient of meal.ingredients) {
        if (isSeasoning(ingredient.name)) continue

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
    }
  }

  const items: ShoppingItem[] = [...buckets.values()].map((bucket) => ({
    name: bucket.name,
    amount: bucket.amount === null ? null : round1(bucket.amount),
    unit: bucket.unit,
    category: aisleFor(bucket.name),
    checked: false,
  }))

  items.sort(byNameInAisle)
  return { weekStart: input.weekStart, items }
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
