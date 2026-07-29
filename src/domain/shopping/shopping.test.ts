import { describe, expect, it } from 'vitest'
import { RECIPES } from '@/data/recipes'
import { normalize } from '../text'
import { solveWeek, type DietCatalog, type DietDay } from '../diet/solver'
import { buildShoppingList, dietWeekToDays, groupByCategory, type DaySource } from './aggregate'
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

/** Tydzień z przyprawami dołożonymi z katalogu — tak samo jak robi to repozytorium. */
function daysWithSpices(week: ReturnType<typeof weekFor>): DaySource[] {
  const out: DaySource[] = []
  for (const { date, day } of week) {
    if (!day) continue
    out.push({
      date,
      meals: (day as DietDay).meals.map((meal) => ({
        ingredients: meal.ingredients,
        spices: RECIPES.find((r) => r.id === meal.recipeId)?.spices ?? [],
      })),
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
  const list = buildShoppingList({ weekStart: '2026-08-01', days: daysWithSpices(week) })

  it('sumuje ten sam składnik z całego tygodnia', () => {
    const expected = new Map<string, number | null>()
    for (const { day } of week) {
      for (const meal of (day as DietDay | null)?.meals ?? []) {
        for (const ing of meal.ingredients) {
          const key = `${normalize(ing.name)}|${ing.unit}`
          const current = expected.get(key)
          if (ing.amount === null || current === null) expected.set(key, null)
          else expected.set(key, (current ?? 0) + ing.amount)
        }
      }
    }

    for (const item of [...list.items, ...list.pantryItems]) {
      const key = `${normalize(item.name)}|${item.unit}`
      if (!expected.has(key)) continue // przyprawy, których nie ma w składnikach
      const sum = expected.get(key)
      if (sum === null) expect(item.amount, item.name).toBeNull()
      else expect(item.amount, item.name).toBeCloseTo(sum as number, 1)
    }
  })

  it('nie dubluje pozycji', () => {
    const keys = [...list.items, ...list.pantryItems].map((i) => `${normalize(i.name)}|${i.unit}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('KRYTYCZNE: pozycje bez gramatury idą do zapasów, nie na wagę', () => {
    for (const item of list.items) {
      expect(item.amount, item.name).not.toBeNull()
      expect(item.amount as number, item.name).toBeGreaterThan(0)
    }
    for (const item of list.pantryItems) {
      expect(item.amount, item.name).toBeNull()
    }
  })

  it('przyprawy z przepisów trafiają na listę jako osobny dział', () => {
    const spices = list.pantryItems.filter((i) => i.category === 'Przyprawy i zioła')
    expect(spices.length).toBeGreaterThan(3)
    // Przyprawy są z arkusza, nie wymyślone — każda musi wystąpić w przepisie.
    const fromRecipes = new Set(RECIPES.flatMap((r) => r.spices.map(normalize)))
    for (const spice of spices) {
      expect(fromRecipes.has(normalize(spice.name)), spice.name).toBe(true)
    }
  })

  it('pusty tydzień daje pustą listę, nie wyjątek', () => {
    const empty = buildShoppingList({
      weekStart: '2026-08-01',
      days: dietWeekToDays([{ date: '2026-08-01', day: null }]),
    })
    expect(empty.items).toEqual([])
    expect(empty.pantryItems).toEqual([])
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
    days: daysWithSpices(weekFor('grupy', 1400)),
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
