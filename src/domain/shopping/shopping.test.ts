import { describe, expect, it } from 'vitest'
import { RECIPES } from '@/data/recipes'
import { normalize } from '../text'
import { solveWeek, type DietCatalog, type DietDay } from '../diet/solver'
import {
  buildShoppingList,
  dietWeekToDays,
  groupByCategory,
  isSeasoning,
  type DaySource,
} from './aggregate'
import { aisleFor, AISLE_ORDER } from './aisles'

const CATALOG: DietCatalog = { recipes: RECIPES }

function weekFor(seedBase: string, kcal = 1450) {
  return solveWeek({
    targets: {
      kcal,
      proteinG: Math.round((kcal * 0.3) / 4),
      fatG: Math.round((kcal * 0.3) / 9),
      carbsG: Math.round((kcal * 0.4) / 4),
    },
    mealSplit: { lunch: 0.4, afternoon: 0.25, dinner: 0.35 },
    restrictions: { style: 'omnivore', allergens: [], dislikedTags: [], excludedProductIds: [] },
    catalog: CATALOG,
    seedBase,
    startDate: '2026-08-01',
    maxPrepMinutes: 90,
  })
}

/** Dni tygodnia jako wejście agregacji — tak samo jak robi to repozytorium. */
function daysOf(week: ReturnType<typeof weekFor>): DaySource[] {
  const out: DaySource[] = []
  for (const { date, day } of week) {
    if (!day) continue
    out.push({
      date,
      meals: (day as DietDay).meals.map((meal) => ({ ingredients: meal.ingredients })),
    })
  }
  return out
}

describe('działy sklepu', () => {
  it('rozpoznaje dział po nazwie składnika', () => {
    expect(aisleFor('Pierś z kurczaka')).toBe('Mięso i ryby')
    expect(aisleFor('Dorsz filet')).toBe('Mięso i ryby')
    expect(aisleFor('Jogurt naturalny')).toBe('Nabiał i jaja')
    expect(aisleFor('Chleb żytni razowy')).toBe('Pieczywo')
    expect(aisleFor('Ryż basmati')).toBe('Kasze, makarony, płatki')
    expect(aisleFor('Kasza pęczak')).toBe('Kasze, makarony, płatki')
    expect(aisleFor('Ciecierzyca gotowana')).toBe('Strączkowe i orzechy')
    expect(aisleFor('Passata')).toBe('Konserwy i sosy')
    expect(aisleFor('Oliwa z oliwek')).toBe('Tłuszcze')
    expect(aisleFor('Pomidorki koktajlowe')).toBe('Owoce i warzywa')
  })

  it('KRYTYCZNE: dłuższe słowo kluczowe wygrywa — seler nie jest serem', () => {
    // Bez tej reguły „ser" trafiałby w „seler", a „mus" w „musztardę".
    expect(aisleFor('Seler')).toBe('Owoce i warzywa')
    expect(aisleFor('Ser żółty lekki')).toBe('Nabiał i jaja')
    expect(aisleFor('Musztarda francuska')).toBe('Konserwy i sosy')
    // „Mus jabłkowy" ląduje w owocach, bo „jablko" jest dłuższym trafieniem niż
    // „mus " — dopuszczalne: pozycja jest na liście, tylko o dział dalej.
    expect(aisleFor('Mus jabłkowy bez cukru')).toBe('Owoce i warzywa')
  })

  it('nieznana nazwa idzie do „Inne", nic nie znika po cichu', () => {
    expect(aisleFor('Nieistniejący wynalazek kuchenny')).toBe('Inne')
    expect(AISLE_ORDER).toContain('Inne')
  })

  it('KRYTYCZNE: cały arkusz mieści się w działach, prawie nic w „Inne"', () => {
    const names = new Set(RECIPES.flatMap((r) => r.ingredients.map((i) => i.name)))
    const unknown = [...names].filter((name) => aisleFor(name) === 'Inne')
    // Kilka nazw może zostać bez działu i to jest dopuszczalne — ale nie 20%.
    expect(unknown.length, `bez działu: ${unknown.join(', ')}`).toBeLessThan(names.size * 0.1)
  })
})

describe('buildShoppingList', () => {
  const week = weekFor('zakupy')
  const list = buildShoppingList({ weekStart: '2026-08-01', days: daysOf(week) })

  it('sumuje ten sam składnik z całego tygodnia', () => {
    const expected = new Map<string, number | null>()
    for (const { day } of week) {
      for (const meal of (day as DietDay | null)?.meals ?? []) {
        for (const ing of meal.ingredients) {
          if (isSeasoning(ing.name)) continue
          const key = `${normalize(ing.name)}|${ing.unit}`
          const current = expected.get(key)
          if (ing.amount === null || current === null) expected.set(key, null)
          else expected.set(key, (current ?? 0) + ing.amount)
        }
      }
    }

    for (const item of list.items) {
      const key = `${normalize(item.name)}|${item.unit}`
      const sum = expected.get(key)
      if (sum === null) expect(item.amount, item.name).toBeNull()
      else expect(item.amount, item.name).toBeCloseTo(sum as number, 1)
    }
    expect(list.items).toHaveLength(expected.size)
  })

  it('nie dubluje pozycji', () => {
    const keys = list.items.map((i) => `${normalize(i.name)}|${i.unit}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('KRYTYCZNE: przypraw NIE MA na liście zakupów', () => {
    // Kolumna „Pasujące przyprawy i zioła" z arkusza dawała ponad dwadzieścia
    // pozycji „do smaku" — sól, pieprz, oregano, bazylia. Zostają w karcie
    // posiłku, przy instrukcji, bo tam są potrzebne.
    for (const item of list.items) {
      expect(isSeasoning(item.name), item.name).toBe(false)
    }
    const names = list.items.map((i) => normalize(i.name))
    for (const seasoning of ['sol', 'pieprz czarny', 'oregano', 'majeranek', 'cynamon']) {
      expect(names, seasoning).not.toContain(seasoning)
    }
    expect(list.items.some((i) => i.category === 'Przyprawy i zioła')).toBe(false)
  })

  it('KRYTYCZNE: filtr przypraw dopasowuje CAŁE SŁOWA, nie fragmenty', () => {
    /**
     * Wyszło z podglądu listy w przeglądarce: fragment „bazyli" wyrzucał „Pesto
     * zielone bazyliowe" — słoik, który trzeba kupić. Przy dopasowaniu po słowie
     * „bazylia" jest przyprawą, a „bazyliowe" przymiotnikiem w nazwie produktu.
     */
    expect(isSeasoning('Bazylia świeża')).toBe(true)
    expect(isSeasoning('Świeża bazylia')).toBe(true)
    expect(isSeasoning('Pesto zielone bazyliowe')).toBe(false)
    expect(isSeasoning('Papryka czerwona')).toBe(false)
    expect(isSeasoning('Papryka słodka')).toBe(true)
    expect(isSeasoning('Sos sojowy')).toBe(false)
    expect(isSeasoning('Serek wiejski ze szczypiorkiem')).toBe(false)

    // Cały arkusz: filtr ma odsiewać jednostki, nie dziesiątki pozycji.
    const names = [...new Set(RECIPES.flatMap((r) => r.ingredients.map((i) => i.name)))]
    const dropped = names.filter(isSeasoning)
    expect(dropped.length).toBeGreaterThan(0)
    expect(dropped.length, dropped.join(', ')).toBeLessThan(15)
  })

  it('KRYTYCZNE: czosnek zostaje i stoi w warzywach', () => {
    // Jedyny wyjątek od usunięcia przypraw: czosnek jest składnikiem, kupuje się
    // go świeżego co tydzień. Granulowany — już nie, to doprawienie.
    expect(isSeasoning('Czosnek')).toBe(false)
    expect(isSeasoning('czosnek granulowany')).toBe(true)
    expect(aisleFor('Czosnek')).toBe('Owoce i warzywa')

    const garlic = buildShoppingList({
      weekStart: '2026-08-01',
      days: [
        {
          date: '2026-08-01',
          meals: [{ ingredients: [{ name: 'Czosnek', amount: null, unit: 'g' as const }] }],
        },
      ],
    })
    expect(garlic.items).toHaveLength(1)
    expect(garlic.items[0]?.category).toBe('Owoce i warzywa')
  })

  it('składniki bez gramatury zostają na liście, w swoim dziale', () => {
    // „Ogórek" i „Sos sojowy" bez podanej ilości to nadal rzeczy do kupienia —
    // nie ma powodu ich chować ani wymyślać im gramatury.
    const noAmount = buildShoppingList({
      weekStart: '2026-08-01',
      days: [
        {
          date: '2026-08-01',
          meals: [
            {
              ingredients: [
                { name: 'Ogórek', amount: null, unit: 'g' as const },
                { name: 'Sos sojowy', amount: null, unit: 'ml' as const },
              ],
            },
          ],
        },
      ],
    })
    expect(noAmount.items.map((i) => i.name).sort()).toEqual(['Ogórek', 'Sos sojowy'])
    expect(noAmount.items.every((i) => i.amount === null)).toBe(true)
  })

  it('pusty tydzień daje pustą listę, nie wyjątek', () => {
    const empty = buildShoppingList({
      weekStart: '2026-08-01',
      days: dietWeekToDays([{ date: '2026-08-01', day: null }]),
    })
    expect(empty.items).toEqual([])
  })

  it('lista tygodniowa ma sensowną skalę — kilka kilogramów, nie kilkaset gramów', () => {
    const totalG = list.items
      .filter((i) => i.unit === 'g')
      .reduce((sum, i) => sum + (i.amount ?? 0), 0)
    expect(totalG).toBeGreaterThan(5000)
    expect(totalG).toBeLessThan(40000)
  })

  it('nie miesza jednostek w jednej pozycji', () => {
    for (const item of list.items) {
      expect(['g', 'ml', 'piece'], item.name).toContain(item.unit)
    }
  })
})

describe('groupByCategory', () => {
  const list = buildShoppingList({
    weekStart: '2026-08-01',
    days: daysOf(weekFor('grupy', 1400)),
  })

  it('grupuje bez gubienia pozycji', () => {
    const groups = groupByCategory(list.items)
    expect(groups.flatMap((g) => g.items)).toHaveLength(list.items.length)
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
    const grains = categories.indexOf('Kasze, makarony, płatki')
    // Alfabetycznie „Kasze" byłyby przed „Owocami" — sprawdzamy, że nie są.
    if (produce !== -1 && grains !== -1) expect(produce).toBeLessThan(grains)
  })
})
