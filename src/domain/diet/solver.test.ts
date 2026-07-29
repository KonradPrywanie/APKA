import { describe, expect, it } from 'vitest'
import type { DietRestrictions, Goal, MealSplit, Product } from '../types'
import { PRODUCTS_BY_ID } from '@/data/products'
import { RECIPES } from '@/data/recipes'
import { macros } from '../calc/macros'
import { isRecipeEligible, normalize } from './eligibility'
import { roundGrams } from './scaling'
import {
  DEFAULT_TOLERANCE,
  MEAL_SLOTS,
  findSubstitutes,
  solveDay,
  solveWeek,
  type DietCatalog,
  type DietDay,
  type SolveDayInput,
} from './solver'

const CATALOG: DietCatalog = { recipes: RECIPES, products: PRODUCTS_BY_ID }

const SPLIT: MealSplit = { lunch: 0.4, afternoon: 0.25, dinner: 0.35 }

function restrictions(patch: Partial<DietRestrictions> = {}): DietRestrictions {
  return {
    style: 'omnivore',
    allergens: [],
    dislikedTags: [],
    excludedProductIds: [],
    ...patch,
  }
}

function input(
  kcal: number,
  goal: Goal,
  weightKg: number,
  heightCm: number,
  patch: Partial<SolveDayInput> = {},
): SolveDayInput {
  return {
    targets: macros({ kcal, goal, weightKg, heightCm }).macros,
    mealSplit: SPLIT,
    restrictions: restrictions(),
    catalog: CATALOG,
    seed: 'test',
    maxPrepMinutes: 45,
    ...patch,
  }
}

function productOf(id: string): Product {
  const product = PRODUCTS_BY_ID.get(id)
  if (!product) throw new Error(`Brak produktu ${id}`)
  return product
}

// ════════════════════════════════════════════════════════════════════
//  BRAMKA GO/NO-GO — Faza 1.5
//  Kryteria z PLAN.md: kcal ±5%, każde makro ±10%, gramatury zaokrąglone,
//  składniki dyskretne w całych sztukach.
// ════════════════════════════════════════════════════════════════════

describe('BRAMKA: solver trafia w kalorie i makra', () => {
  const cases: { label: string; kcal: number; goal: Goal; weightKg: number; heightCm: number }[] = [
    { label: '1600 kcal, redukcja, 60 kg', kcal: 1600, goal: 'cut', weightKg: 60, heightCm: 165 },
    { label: '1800 kcal, redukcja, 95 kg', kcal: 1800, goal: 'cut', weightKg: 95, heightCm: 180 },
    { label: '2207 kcal, redukcja, 80 kg', kcal: 2207, goal: 'cut', weightKg: 80, heightCm: 180 },
    { label: '2400 kcal, utrzymanie, 70 kg', kcal: 2400, goal: 'maintain', weightKg: 70, heightCm: 175 },
    { label: '2600 kcal, kondycja, 75 kg', kcal: 2600, goal: 'conditioning', weightKg: 75, heightCm: 178 },
    { label: '2800 kcal, masa, 80 kg', kcal: 2800, goal: 'bulk', weightKg: 80, heightCm: 180 },
    { label: '3000 kcal, masa, 90 kg', kcal: 3000, goal: 'bulk', weightKg: 90, heightCm: 185 },
  ]

  for (const testCase of cases) {
    it(testCase.label, () => {
      const args = input(testCase.kcal, testCase.goal, testCase.weightKg, testCase.heightCm)
      const day = solveDay(args)

      expect(day, 'solver nie znalazł rozwiązania').not.toBeNull()
      const result = day as DietDay

      // Diagnostyka trafia do komunikatu, żeby po awarii nie trzeba było debugować.
      const report =
        `cel ${args.targets.kcal} kcal / ${args.targets.proteinG}B / ` +
        `${args.targets.fatG}T / ${args.targets.carbsG}W → ` +
        `wyszło ${result.totals.kcal} / ${result.totals.proteinG} / ` +
        `${result.totals.fatG} / ${result.totals.carbsG} ` +
        `(odchylenia: ${result.deviation.kcalPct}% / ${result.deviation.proteinPct}% / ` +
        `${result.deviation.fatPct}% / ${result.deviation.carbsPct}%)`

      expect(Math.abs(result.deviation.kcalPct), report).toBeLessThanOrEqual(5)
      expect(Math.abs(result.deviation.proteinPct), report).toBeLessThanOrEqual(10)
      expect(Math.abs(result.deviation.fatPct), report).toBeLessThanOrEqual(10)
      expect(Math.abs(result.deviation.carbsPct), report).toBeLessThanOrEqual(10)
      expect(result.withinTolerance, report).toBe(true)
    })
  }
})

describe('BRAMKA: porcje są realne', () => {
  const day = solveDay(input(2207, 'cut', 80, 180)) as DietDay

  it('każda gramatura jest wielokrotnością kroku zaokrąglania produktu', () => {
    for (const meal of day.meals) {
      for (const ing of meal.ingredients) {
        const product = productOf(ing.productId)
        expect(
          ing.grams % product.roundToG,
          `${product.name}: ${ing.grams} g nie dzieli się przez ${product.roundToG}`,
        ).toBe(0)
      }
    }
  })

  it('składniki dyskretne występują w całych sztukach', () => {
    let checked = 0
    for (const meal of day.meals) {
      for (const ing of meal.ingredients) {
        const product = productOf(ing.productId)
        if (!product.discrete) continue
        checked++
        const perPiece = product.gramsPerPiece as number
        expect(ing.grams % perPiece, `${product.name}: ${ing.grams} g`).toBe(0)
        expect(ing.pieces).toBe(ing.grams / perPiece)
        expect(Number.isInteger(ing.pieces)).toBe(true)
        expect(ing.pieces as number).toBeGreaterThanOrEqual(1)
      }
    }
    // Test bez pokrycia nic nie dowodzi.
    expect(checked, 'żaden produkt dyskretny nie wystąpił w jadłospisie').toBeGreaterThan(0)
  })

  it('żadna gramatura nie jest zerowa ani ujemna', () => {
    for (const meal of day.meals) {
      for (const ing of meal.ingredients) {
        expect(ing.grams).toBeGreaterThan(0)
      }
    }
  })

  it('generuje dokładnie trzy posiłki w kolejności slotów', () => {
    // Trzy, nie cztery: słodka przekąska ma odłożony budżet i jest wpisywana
    // ręcznie, więc solver jej nie układa.
    expect(day.meals).toHaveLength(3)
    expect(day.meals.map((m) => m.slot)).toEqual([...MEAL_SLOTS])
  })

  it('mnożnik porcji mieści się w granicach przepisu', () => {
    for (const meal of day.meals) {
      const recipe = RECIPES.find((r) => r.id === meal.recipeId)
      expect(recipe).toBeDefined()
      expect(meal.scale).toBeGreaterThanOrEqual((recipe as { minScale: number }).minScale - 1e-9)
      expect(meal.scale).toBeLessThanOrEqual((recipe as { maxScale: number }).maxScale + 1e-9)
    }
  })
})

// ════════════════════════════════════════════════════════════════════
//  Wykluczenia — warunek konieczny, nie preferencja
// ════════════════════════════════════════════════════════════════════

describe('wykluczenia żywieniowe', () => {
  it('nigdy nie proponuje produktu z wykluczonym alergenem', () => {
    const day = solveDay(
      input(2200, 'maintain', 80, 180, {
        restrictions: restrictions({ allergens: ['lactose', 'gluten'] }),
      }),
    )
    expect(day).not.toBeNull()

    for (const meal of (day as DietDay).meals) {
      for (const ing of meal.ingredients) {
        const product = productOf(ing.productId)
        expect(product.allergens, `${product.name} w ${meal.recipeId}`).not.toContain('lactose')
        expect(product.allergens, `${product.name} w ${meal.recipeId}`).not.toContain('gluten')
      }
    }
  })

  it('dieta wegańska używa wyłącznie produktów wegańskich', () => {
    const day = solveDay(
      input(2200, 'maintain', 80, 180, { restrictions: restrictions({ style: 'vegan' }) }),
    )
    expect(day).not.toBeNull()

    for (const meal of (day as DietDay).meals) {
      const recipe = RECIPES.find((r) => r.id === meal.recipeId)
      expect(recipe?.dietStyles).toContain('vegan')
      for (const ing of meal.ingredients) {
        expect(productOf(ing.productId).dietStyles, ing.productId).toContain('vegan')
      }
    }
  })

  it('dieta wegańska nadal trafia w kalorie i makra', () => {
    const day = solveDay(
      input(2200, 'maintain', 80, 180, { restrictions: restrictions({ style: 'vegan' }) }),
    ) as DietDay
    expect(Math.abs(day.deviation.kcalPct)).toBeLessThanOrEqual(5)
    expect(Math.abs(day.deviation.proteinPct)).toBeLessThanOrEqual(10)
  })

  it('respektuje „czego nie jem" po nazwie produktu', () => {
    const day = solveDay(
      input(2200, 'maintain', 80, 180, {
        restrictions: restrictions({ dislikedTags: ['twaróg', 'łosoś'] }),
      }),
    )
    const usedProducts = (day as DietDay).meals.flatMap((m) => m.ingredients.map((i) => i.productId))
    expect(usedProducts).not.toContain('quark-semi')
    expect(usedProducts).not.toContain('salmon')
  })

  it('dopasowuje wykluczenia bez polskich znaków diakrytycznych', () => {
    expect(normalize('Twaróg półtłusty')).toBe('twarog poltlusty')
    const day = solveDay(
      input(2200, 'maintain', 80, 180, {
        restrictions: restrictions({ dislikedTags: ['twarog'] }),
      }),
    )
    const used = (day as DietDay).meals.flatMap((m) => m.ingredients.map((i) => i.productId))
    expect(used).not.toContain('quark-semi')
  })

  it('respektuje wykluczone produkty po identyfikatorze', () => {
    const day = solveDay(
      input(2200, 'maintain', 80, 180, {
        restrictions: restrictions({ excludedProductIds: ['egg', 'chicken-breast'] }),
      }),
    )
    const used = (day as DietDay).meals.flatMap((m) => m.ingredients.map((i) => i.productId))
    expect(used).not.toContain('egg')
    expect(used).not.toContain('chicken-breast')
  })

  it('zwraca null, gdy wykluczenia nie pozostawiają opcji dla któregoś posiłku', () => {
    // Wegańskie śniadania i przekąski opierają się na chlebie i tofu.
    // Wykluczenie glutenu i soi kasuje je wszystkie.
    const day = solveDay(
      input(2200, 'maintain', 80, 180, {
        restrictions: restrictions({ style: 'vegan', allergens: ['gluten', 'soy'] }),
      }),
    )
    expect(day).toBeNull()
  })

  it('isRecipeEligible zgadza się z wynikiem solvera', () => {
    const r = restrictions({ style: 'vegan' })
    const vegan = RECIPES.filter((recipe) => isRecipeEligible(recipe, PRODUCTS_BY_ID, r))
    expect(vegan.length).toBeGreaterThan(0)
    for (const recipe of vegan) {
      expect(recipe.dietStyles).toContain('vegan')
    }
  })
})

// ════════════════════════════════════════════════════════════════════
//  Determinizm i różnorodność
// ════════════════════════════════════════════════════════════════════

describe('determinizm', () => {
  it('to samo ziarno daje identyczny jadłospis', () => {
    const a = solveDay(input(2200, 'maintain', 80, 180, { seed: 'poniedzialek' }))
    const b = solveDay(input(2200, 'maintain', 80, 180, { seed: 'poniedzialek' }))
    expect(a).toEqual(b)
  })

  it('różne ziarna dają różne jadłospisy', () => {
    const seeds = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6']
    const signatures = seeds.map((seed) => {
      const day = solveDay(input(2200, 'maintain', 80, 180, { seed })) as DietDay
      return day.meals.map((m) => m.recipeId).join('|')
    })
    expect(new Set(signatures).size).toBeGreaterThan(1)
  })
})

describe('solveWeek', () => {
  const week = solveWeek({
    ...input(2200, 'maintain', 80, 180),
    startDate: '2026-08-03',
    seedBase: 'tydzien-1',
  })

  it('generuje siedem dni z kolejnymi datami', () => {
    expect(week).toHaveLength(7)
    expect(week[0]?.date).toBe('2026-08-03')
    expect(week[6]?.date).toBe('2026-08-09')
  })

  it('każdy dzień trafia w tolerancję', () => {
    for (const entry of week) {
      expect(entry.day, entry.date).not.toBeNull()
      expect((entry.day as DietDay).withinTolerance, entry.date).toBe(true)
    }
  })

  it('kolejne dni nie są identyczne', () => {
    for (let i = 1; i < week.length; i++) {
      const previous = (week[i - 1]?.day as DietDay).meals.map((m) => m.recipeId).join('|')
      const current = (week[i]?.day as DietDay).meals.map((m) => m.recipeId).join('|')
      expect(current, `dzień ${i}`).not.toBe(previous)
    }
  })

  it('tydzień wykorzystuje wiele różnych przepisów', () => {
    const distinct = new Set(
      week.flatMap((entry) => (entry.day as DietDay).meals.map((m) => m.recipeId)),
    )
    expect(distinct.size).toBeGreaterThanOrEqual(6)
  })
})

// ════════════════════════════════════════════════════════════════════
//  Zamienniki posiłków — rdzeń „nie chcę tego zjeść"
// ════════════════════════════════════════════════════════════════════

describe('findSubstitutes', () => {
  const args = input(2200, 'maintain', 80, 180)
  const day = solveDay(args) as DietDay

  it('proponuje alternatywy o innym przepisie', () => {
    const subs = findSubstitutes(args, day, 'lunch')
    expect(subs.length).toBeGreaterThan(0)
    const currentRecipe = day.meals[1]?.recipeId
    for (const sub of subs) {
      expect(sub.recipeId).not.toBe(currentRecipe)
      expect(sub.slot).toBe('lunch')
    }
  })

  it('zwraca każdy przepis najwyżej raz — najlepszy mnożnik porcji', () => {
    const subs = findSubstitutes(args, day, 'dinner', 10)
    expect(new Set(subs.map((s) => s.recipeId)).size).toBe(subs.length)
  })

  it('najlepszy zamiennik utrzymuje dzień w tolerancji kalorycznej', () => {
    // Kolacja to trzeci slot solvera — słodka przekąska nie ma zamienników,
    // bo solver jej nie układa.
    const subs = findSubstitutes(args, day, 'dinner')
    const best = subs[0]
    expect(best).toBeDefined()

    const swapped = [...day.meals]
    swapped[2] = best as (typeof swapped)[number]
    const kcal = swapped.reduce((sum, meal) => sum + meal.macros.kcal, 0)
    const devPct = Math.abs((kcal - args.targets.kcal) / args.targets.kcal) * 100
    expect(devPct).toBeLessThanOrEqual(DEFAULT_TOLERANCE.kcal * 100 + 3)
  })

  it('zamienniki respektują wykluczenia', () => {
    const restricted = input(2200, 'maintain', 80, 180, {
      restrictions: restrictions({ allergens: ['lactose'] }),
    })
    const base = solveDay(restricted) as DietDay
    const subs = findSubstitutes(restricted, base, 'afternoon', 10)
    for (const sub of subs) {
      for (const ing of sub.ingredients) {
        expect(productOf(ing.productId).allergens).not.toContain('lactose')
      }
    }
  })
})

// ════════════════════════════════════════════════════════════════════
//  Skalowanie i zaokrąglanie
// ════════════════════════════════════════════════════════════════════

describe('roundGrams', () => {
  it('zaokrągla do najbliższej wielokrotności', () => {
    expect(roundGrams(153.7, 10)).toBe(150)
    expect(roundGrams(156, 10)).toBe(160)
    expect(roundGrams(7, 5)).toBe(5)
    expect(roundGrams(8, 5)).toBe(10)
  })

  it('nigdy nie zwraca zera — składnik za 0 g nie ma sensu', () => {
    expect(roundGrams(0, 10)).toBe(10)
    expect(roundGrams(1, 55)).toBe(55)
    expect(roundGrams(0.1, 120)).toBe(120)
  })

  it('dla produktów dyskretnych daje całe sztuki', () => {
    expect(roundGrams(77, 55)).toBe(55) // 1,4 jajka → 1 jajko
    expect(roundGrams(90, 55)).toBe(110) // 1,6 jajka → 2 jajka
    expect(roundGrams(168, 120)).toBe(120) // 1,4 banana → 1 banan
  })

  it('odrzuca niedodatni krok', () => {
    expect(() => roundGrams(100, 0)).toThrow(RangeError)
  })
})

describe('spójność katalogu', () => {
  it('każdy składnik każdego przepisu wskazuje istniejący produkt', () => {
    for (const recipe of RECIPES) {
      for (const ing of recipe.ingredients) {
        expect(PRODUCTS_BY_ID.has(ing.productId), `${recipe.id} → ${ing.productId}`).toBe(true)
      }
    }
  })

  it('produkty dyskretne mają masę jednej sztuki równą krokowi zaokrąglania', () => {
    for (const product of PRODUCTS_BY_ID.values()) {
      if (!product.discrete) continue
      expect(product.gramsPerPiece, product.id).toBeDefined()
      expect(product.roundToG, product.id).toBe(product.gramsPerPiece)
    }
  })

  it('styl diety przepisu jest spójny ze stylami jego składników', () => {
    for (const recipe of RECIPES) {
      for (const style of recipe.dietStyles) {
        for (const ing of recipe.ingredients) {
          expect(
            productOf(ing.productId).dietStyles,
            `${recipe.id} deklaruje ${style}, ale ${ing.productId} nie`,
          ).toContain(style)
        }
      }
    }
  })

  it('każdy slot posiłku ma przynajmniej trzy przepisy', () => {
    for (const slot of MEAL_SLOTS) {
      const count = RECIPES.filter((r) => r.slots.includes(slot)).length
      expect(count, slot).toBeGreaterThanOrEqual(3)
    }
  })
})
