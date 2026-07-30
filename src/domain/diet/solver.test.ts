import { describe, expect, it } from 'vitest'
import type { DietRestrictions, MealSplit, Recipe } from '../types'
import { RECIPES } from '@/data/recipes'
import { isRecipeEligible, normalize } from './eligibility'
import { recipeAllergens, recipeDietStyles } from './derive'
import { roundAmount } from './scaling'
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

const CATALOG: DietCatalog = { recipes: RECIPES }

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

/**
 * Cele podajemy WPROST, nie z kalkulatora profilu.
 *
 * Solver dostaje w aplikacji cel pomniejszony o rezerwę na przekąskę
 * (`plannedMealTargets`), więc testowanie go na pełnym celu dziennym mierzyłoby
 * coś, czego nigdy nie policzy. Liczby poniżej to realne budżety na trzy
 * posiłki: 1450 kcal to plan „1600 kcal" z arkusza, 1530 to wyliczenie
 * aplikacji dla 59 kg.
 */
function input(
  kcal: number,
  proteinG: number,
  patch: Partial<SolveDayInput> = {},
): SolveDayInput {
  const fatG = Math.round((kcal * 0.3) / 9)
  const carbsG = Math.round((kcal - proteinG * 4 - fatG * 9) / 4)
  return {
    targets: { kcal, proteinG, fatG, carbsG },
    mealSplit: SPLIT,
    restrictions: restrictions(),
    catalog: CATALOG,
    seed: 'test',
    maxPrepMinutes: 45,
    ...patch,
  }
}

// ════════════════════════════════════════════════════════════════════
//  BRAMKA GO/NO-GO — kcal ±5%, każde makro ±10%
// ════════════════════════════════════════════════════════════════════

describe('BRAMKA: solver trafia w kalorie i makra', () => {
  const cases: { label: string; kcal: number; proteinG: number }[] = [
    { label: 'baza bez skalowania — 1150 kcal', kcal: 1150, proteinG: 90 },
    { label: '1300 kcal na trzy posiłki', kcal: 1300, proteinG: 100 },
    { label: '1400 kcal na trzy posiłki', kcal: 1400, proteinG: 110 },
    { label: '1450 kcal — plan „1600 kcal" z arkusza', kcal: 1450, proteinG: 116 },
    { label: '1493 kcal — wyliczenie aplikacji dla 56 kg', kcal: 1493, proteinG: 110 },
    { label: '1530 kcal — wyliczenie aplikacji dla 59 kg', kcal: 1530, proteinG: 116 },
  ]

  for (const testCase of cases) {
    it(testCase.label, () => {
      const args = input(testCase.kcal, testCase.proteinG)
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

/**
 * SUFIT BAZY — arkusz jest planem na ~1600 kcal dziennie.
 *
 * Trzy posiłki z arkusza sumują się do 1080–1225 kcal, a solver może je
 * podskalować najwyżej o 20% (decyzja użytkowniczki: porcje mają zostać
 * porcjami trenera). Sufit wypada więc około 1470 kcal na trzy posiłki, czyli
 * ~1620 kcal dziennie razem z przekąską.
 *
 * Powyżej tego dzień wychodzi PONIŻEJ celu i aplikacja mówi to wprost
 * (`dietRepo.generateWeek` zwraca `belowTargetDays`). Nie „naprawiamy" tego
 * poszerzeniem skalowania — to by zmieniło porcje z arkusza — ani poluzowaniem
 * bramki. Wyjście jest po stronie użytkowniczki: ręczny cel kaloryczny 1600
 * albo rozbudowa arkusza o cięższe pozycje.
 */
describe('SUFIT BAZY: powyżej ~1470 kcal na posiłki dzień schodzi pod cel', () => {
  it('1604 kcal (wyliczenie dla 65 kg) nie jest osiągalne', () => {
    const result = solveDay(input(1604, 128)) as DietDay
    expect(result).not.toBeNull()

    // Solver robi, co może: maksymalna porcja każdego posiłku.
    expect(result.meals.every((meal) => meal.scale === 1.2)).toBe(true)
    expect(result.deviation.kcalPct).toBeLessThan(-5)
    expect(result.withinTolerance).toBe(false)
  })

  it('sufit jest tam, gdzie liczy go arkusz — nie niżej', () => {
    const best = solveDay(input(2000, 150)) as DietDay
    // Najcięższy możliwy dzień: 1225 kcal × 1,2 ≈ 1470.
    expect(best.totals.kcal).toBeGreaterThan(1400)
    expect(best.totals.kcal).toBeLessThan(1500)
  })
})

describe('BRAMKA: porcje są realne', () => {
  const day = solveDay(input(1450, 116)) as DietDay

  it('ilości są wielokrotnościami kroku odmierzania', () => {
    for (const meal of day.meals) {
      for (const ing of meal.ingredients) {
        if (ing.amount === null) continue
        const step = ing.unit === 'piece' ? 0.5 : 5
        expect(
          Math.round((ing.amount / step) * 1000) % 1000,
          `${ing.name}: ${ing.amount} ${ing.unit} nie dzieli się przez ${step}`,
        ).toBe(0)
      }
    }
  })

  it('sztuki występują w połówkach albo całościach — nigdy 0,7 jajka', () => {
    let checked = 0
    for (const meal of day.meals) {
      for (const ing of meal.ingredients) {
        if (ing.unit !== 'piece' || ing.amount === null) continue
        checked++
        expect((ing.amount * 2) % 1, `${ing.name}: ${ing.amount} szt`).toBe(0)
        expect(ing.amount).toBeGreaterThanOrEqual(0.5)
      }
    }
    // Test bez pokrycia nic nie dowodzi — sztuki muszą wystąpić w tygodniu.
    const week = solveWeek({ ...input(1450, 116), startDate: '2026-08-01', seedBase: 'sztuki' })
    const pieces = week
      .flatMap((entry) => entry.day?.meals ?? [])
      .flatMap((meal) => meal.ingredients)
      .filter((ing) => ing.unit === 'piece')
    expect(checked + pieces.length).toBeGreaterThan(0)
  })

  it('żadna ilość nie jest zerowa ani ujemna', () => {
    for (const meal of day.meals) {
      for (const ing of meal.ingredients) {
        if (ing.amount === null) continue
        expect(ing.amount, ing.name).toBeGreaterThan(0)
      }
    }
  })

  it('składniki bez gramatury zostają bez gramatury', () => {
    // „Czosnek" i „Sok z cytryny" nie mają ilości w arkuszu. Dopisanie im
    // liczby przy skalowaniu byłoby wymyślaniem danych.
    const withoutAmount = day.meals
      .flatMap((meal) => meal.ingredients)
      .filter((ing) => ing.amount === null)
    for (const ing of withoutAmount) {
      expect(ing.name).toBeTruthy()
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
      const recipe = RECIPES.find((r) => r.id === meal.recipeId) as Recipe
      expect(recipe).toBeDefined()
      expect(meal.scale).toBeGreaterThanOrEqual(recipe.minScale - 1e-9)
      expect(meal.scale).toBeLessThanOrEqual(recipe.maxScale + 1e-9)
    }
  })

  it('makro posiłku to makro z arkusza pomnożone przez porcję', () => {
    for (const meal of day.meals) {
      const recipe = RECIPES.find((r) => r.id === meal.recipeId) as Recipe
      expect(meal.macros.kcal).toBe(Math.round(recipe.macros.kcal * meal.scale))
    }
  })
})

// ════════════════════════════════════════════════════════════════════
//  Wykluczenia — warunek konieczny, nie preferencja
// ════════════════════════════════════════════════════════════════════

describe('wykluczenia żywieniowe', () => {
  it('nigdy nie proponuje przepisu z wykluczonym alergenem', () => {
    const day = solveDay(
      input(1400, 110, { restrictions: restrictions({ allergens: ['lactose', 'gluten'] }) }),
    )
    expect(day).not.toBeNull()

    for (const meal of (day as DietDay).meals) {
      const recipe = RECIPES.find((r) => r.id === meal.recipeId) as Recipe
      expect(recipeAllergens(recipe), meal.recipeId).not.toContain('lactose')
      expect(recipeAllergens(recipe), meal.recipeId).not.toContain('gluten')
    }
  })

  it('dieta wegetariańska używa wyłącznie przepisów wegetariańskich', () => {
    const day = solveDay(input(1400, 110, { restrictions: restrictions({ style: 'vegetarian' }) }))
    expect(day).not.toBeNull()

    for (const meal of (day as DietDay).meals) {
      const recipe = RECIPES.find((r) => r.id === meal.recipeId) as Recipe
      expect(recipeDietStyles(recipe), meal.recipeId).toContain('vegetarian')
    }
  })

  it('respektuje „czego nie jem" po nazwie składnika', () => {
    const day = solveDay(
      input(1400, 110, { restrictions: restrictions({ dislikedTags: ['twaróg', 'łosoś'] }) }),
    ) as DietDay
    const names = day.meals.flatMap((m) => m.ingredients.map((i) => normalize(i.name)))
    expect(names.some((n) => n.includes('twarog'))).toBe(false)
    expect(names.some((n) => n.includes('losos'))).toBe(false)
  })

  it('dopasowuje wykluczenia bez polskich znaków diakrytycznych', () => {
    expect(normalize('Twaróg półtłusty')).toBe('twarog poltlusty')
    const day = solveDay(
      input(1400, 110, { restrictions: restrictions({ dislikedTags: ['twarog'] }) }),
    ) as DietDay
    const names = day.meals.flatMap((m) => m.ingredients.map((i) => normalize(i.name)))
    expect(names.some((n) => n.includes('twarog'))).toBe(false)
  })

  it('zwraca null, gdy wykluczenia nie pozostawiają opcji dla któregoś posiłku', () => {
    // Wegańskich pozycji jest w arkuszu osiem, a kolacyjna jest jedna —
    // wykluczenie glutenu i soi kasuje ją i dzień nie ma rozwiązania.
    const day = solveDay(
      input(1400, 110, {
        restrictions: restrictions({ style: 'vegan', allergens: ['gluten', 'soy'] }),
      }),
    )
    expect(day).toBeNull()
  })

  it('isRecipeEligible zgadza się z wynikiem solvera', () => {
    const r = restrictions({ style: 'vegetarian' })
    const vegetarian = RECIPES.filter((recipe) => isRecipeEligible(recipe, r))
    expect(vegetarian.length).toBeGreaterThan(0)
    for (const recipe of vegetarian) {
      expect(recipeDietStyles(recipe)).toContain('vegetarian')
    }
  })
})

/**
 * ZNANE OGRANICZENIE: ścieżka roślinna w tym arkuszu jest cienka.
 *
 * Wegańskich przepisów jest osiem (4 obiady, 3 posiłki po pracy, 1 kolacja),
 * więc białko wychodzi ~40% pod celem. Wegetariańskich jest 81, ale obiadów
 * wśród nich sześć — białko schodzi ~17% pod cel. Arkusz był pisany pod dietę
 * mięsno-rybną i to jest jego właściwość, nie błąd aplikacji.
 */
describe('ZNANE OGRANICZENIE: ścieżka roślinna', () => {
  it('wegańska nie dobija do białka, ale zwraca dzień', () => {
    const day = solveDay(input(1400, 110, { restrictions: restrictions({ style: 'vegan' }) }))
    expect(day).not.toBeNull()
    expect((day as DietDay).deviation.proteinPct).toBeLessThan(-20)
    expect((day as DietDay).withinTolerance).toBe(false)
  })

  it('wegetariańska jest bliżej, ale też poza tolerancją białka', () => {
    const day = solveDay(input(1400, 110, { restrictions: restrictions({ style: 'vegetarian' }) }))
    expect((day as DietDay).deviation.proteinPct).toBeLessThan(-10)
  })
})

// ════════════════════════════════════════════════════════════════════
//  Determinizm i różnorodność
// ════════════════════════════════════════════════════════════════════

describe('determinizm', () => {
  it('to samo ziarno daje identyczny jadłospis', () => {
    const a = solveDay(input(1450, 116, { seed: 'poniedzialek' }))
    const b = solveDay(input(1450, 116, { seed: 'poniedzialek' }))
    expect(a).toEqual(b)
  })

  it('różne ziarna dają różne jadłospisy, gdy cel daje swobodę', () => {
    /**
     * Cel 1300 kcal, nie 1450: przy budżecie blisko sufitu bazy optimum jest
     * JEDNO (najcięższe pozycje w maksymalnej porcji), więc każde ziarno musi
     * do niego dojść — i to jest poprawne zachowanie, nie brak losowości.
     * Ziarno rozstrzyga tylko tam, gdzie kilka dni jest równie dobrych.
     */
    const seeds = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6']
    const signatures = seeds.map((seed) => {
      const day = solveDay(input(1300, 100, { seed })) as DietDay
      return day.meals.map((m) => m.recipeId).join('|')
    })
    expect(new Set(signatures).size).toBeGreaterThan(1)
  })
})

describe('solveWeek', () => {
  const week = solveWeek({
    ...input(1450, 116),
    startDate: '2026-08-01',
    seedBase: 'tydzien-1',
  })

  it('generuje siedem dni z kolejnymi datami', () => {
    expect(week).toHaveLength(7)
    expect(week[0]?.date).toBe('2026-08-01')
    expect(week[6]?.date).toBe('2026-08-07')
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

  /**
   * REGRESJA: to samo danie wracało cały tydzień.
   *
   * Poprzednia wersja tego testu porównywała tylko dni SĄSIEDNIE, więc
   * przepuszczała układ A-B-A-B-A-B-A — a dokładnie taki wychodził: solver co
   * dzień rozwiązuje to samo zadanie i bez twardych wykluczeń wybiera to samo
   * minimum. Miękka kara (wtedy 0,4 w koszcie) nie miała szans przy koszcie
   * makro rzędu kilkudziesięciu jednostek. Przy 2207 kcal cały tydzień stał na
   * jednym obiedzie.
   *
   * Dlatego mierzymy CAŁY tydzień, per slot. Progu nie stawiamy na siedmiu
   * z siedmiu świadomie: przy celu blisko sufitu bazy (trzy posiłki to
   * 1080–1225 kcal, skalowanie najwyżej ×1,2) w slocie zostaje kilka przepisów,
   * które w makra trafiają, a wtedy tolerancja wygrywa z różnorodnością — patrz
   * kolejny test. Pięć z siedmiu to granica, poniżej której jadłospis znów
   * zaczyna stać na jednym daniu.
   */
  it('KRYTYCZNE: jadłospis nie stoi na jednym daniu przez cały tydzień', () => {
    for (const slot of MEAL_SLOTS) {
      const ids = week.map(
        (entry) => (entry.day as DietDay).meals.find((m) => m.slot === slot)?.recipeId,
      )
      expect(new Set(ids).size, `${slot}: ${ids.join(', ')}`).toBeGreaterThanOrEqual(5)
    }
  })

  it('KRYTYCZNE: żaden posiłek nie wraca dzień po dniu', () => {
    // Bez gotowania na zapas (`lunchBatchDays: 1`) powtórka z dnia na dzień jest
    // najbardziej widoczna i najbardziej męcząca — to samo na obiad dwa dni
    // z rzędu poznaje się bez patrzenia w plan.
    for (let i = 1; i < week.length; i++) {
      for (const slot of MEAL_SLOTS) {
        const mealOf = (index: number) =>
          (week[index]?.day as DietDay).meals.find((m) => m.slot === slot)?.recipeId
        expect(mealOf(i), `${slot}, dzień ${i}`).not.toBe(mealOf(i - 1))
      }
    }
  })

  it('KRYTYCZNE: drugi tydzień nie jest kopią pierwszego', () => {
    // Bez historii poprzedniego tygodnia solver dostaje identyczne zadanie
    // i zwraca identyczny wynik — plan na dwa tygodnie byłby tym samym
    // tygodniem dwa razy, dzień w dzień.
    const first = week.flatMap((entry) => (entry.day as DietDay).meals.map((m) => m.recipeId))
    const second = solveWeek({
      ...input(1450, 116),
      startDate: '2026-08-08',
      seedBase: 'tydzien-1',
      recentRecipeIds: first,
    })

    const secondIds = second.flatMap((entry) => (entry.day as DietDay).meals.map((m) => m.recipeId))
    const fresh = secondIds.filter((id) => !first.includes(id))
    // Połowa drugiego tygodnia to dania, których w pierwszym nie było. Reszta
    // wraca tylko tam, gdzie ratuje makra — nigdy jako cały tydzień.
    expect(fresh.length, `świeżych: ${fresh.length}/21`).toBeGreaterThanOrEqual(10)
  })

  it('różnorodność ustępuje tolerancji, nie odwrotnie', () => {
    /**
     * Historia „zużyj wszystko" — wykluczamy najlepiej dopasowane przepisy
     * pierwszego tygodnia. Dzień, który po wykluczeniach wypadałby poza makra,
     * ma wrócić do przepisu z historii, bo bramką projektu są makra.
     */
    const first = week.flatMap((entry) => (entry.day as DietDay).meals.map((m) => m.recipeId))
    const second = solveWeek({
      ...input(1450, 116),
      startDate: '2026-08-08',
      seedBase: 'tydzien-2',
      recentRecipeIds: first,
    })

    for (const entry of second) {
      expect((entry.day as DietDay).withinTolerance, entry.date).toBe(true)
    }
  })

  it('wykluczenia odpuszczają, gdy zabrałyby cały slot', () => {
    // Wąska baza: jeden przepis na slot. Wykluczenie go zostawiłoby dzień bez
    // posiłku — a powtórzony obiad jest lepszy niż brak obiadu.
    const oneEach = MEAL_SLOTS.map(
      (slot) => RECIPES.find((recipe) => recipe.slot === slot) as Recipe,
    )
    const narrow = solveWeek({
      ...input(1450, 116, { catalog: { recipes: oneEach } }),
      startDate: '2026-08-01',
      seedBase: 'waska-baza',
    })

    expect(narrow).toHaveLength(7)
    for (const entry of narrow) {
      expect(entry.day, entry.date).not.toBeNull()
      expect((entry.day as DietDay).meals).toHaveLength(3)
    }
  })

  it('KRYTYCZNE: obiad powtarza się przez dwa kolejne dni — gotowanie na zapas', () => {
    const batch = solveWeek({
      ...input(1450, 116),
      startDate: '2026-08-01',
      seedBase: 'zapas',
      lunchBatchDays: 2,
    })

    const lunchOf = (index: number) =>
      (batch[index]?.day as DietDay).meals.find((m) => m.slot === 'lunch')

    // Pary: (0,1), (2,3), (4,5); dzień 6 zostaje sam, bo tydzień ma siedem dni.
    for (const [first, second] of [
      [0, 1],
      [2, 3],
      [4, 5],
    ]) {
      const a = lunchOf(first as number)
      const b = lunchOf(second as number)
      expect(b?.recipeId, `dni ${first}/${second}`).toBe(a?.recipeId)
      // Ta sama porcja, nie tylko ten sam przepis — inaczej nie da się ugotować raz.
      expect(b?.scale, `dni ${first}/${second}`).toBe(a?.scale)
      expect(b?.ingredients, `dni ${first}/${second}`).toEqual(a?.ingredients)
    }

    // Kolejne PARY mają RÓŻNE obiady — powtarza się obiad, nie tydzień.
    // Wcześniej wystarczyło „więcej niż jeden różny": przy czterech porcjach
    // gotowania to przechodziło nawet wtedy, gdy trzy z nich były tym samym daniem.
    const perBatch = [0, 2, 4, 6].map((index) => lunchOf(index)?.recipeId)
    expect(new Set(perBatch).size, perBatch.join(', ')).toBe(4)
  })

  it('powtarza się OBIAD, nie cały dzień', () => {
    const batch = solveWeek({
      ...input(1450, 116),
      startDate: '2026-08-01',
      seedBase: 'zapas',
      lunchBatchDays: 2,
    })
    const dayOne = batch[0]?.day as DietDay
    const dayTwo = batch[1]?.day as DietDay

    const others = (day: DietDay) =>
      day.meals.filter((m) => m.slot !== 'lunch').map((m) => m.recipeId).join('|')
    expect(others(dayTwo)).not.toBe(others(dayOne))
  })

  it('bez gotowania na zapas każdy dzień ma własny obiad', () => {
    const daily = solveWeek({
      ...input(1450, 116),
      startDate: '2026-08-01',
      seedBase: 'zapas',
      lunchBatchDays: 1,
    })
    const lunches = daily.map((entry) => (entry.day as DietDay).meals[0]?.recipeId)
    // Siedem dni, siedem różnych obiadów — nie tylko „dzień drugi inny niż pierwszy".
    expect(new Set(lunches).size, lunches.join(', ')).toBe(7)
  })

  it('dzień z ustalonym posiłkiem dostaje dokładnie ten posiłek', () => {
    const base = solveDay(input(1450, 116)) as DietDay
    const pinned = base.meals[0]

    const pinnedDay = solveDay({
      ...input(1450, 116, { seed: 'inne-ziarno' }),
      pinnedMeals: { lunch: pinned },
    }) as DietDay

    expect(pinnedDay.meals[0]).toEqual(pinned)
  })

  it('KRYTYCZNE: różnorodność tygodnia zależy od tego, jak ciasny jest cel', () => {
    /**
     * To nie jest ograniczenie katalogu — 150 przepisów jest z zapasem. To
     * ograniczenie CELU: im bliżej sufitu bazy (kcal i białko), tym mniej
     * zestawów mieści się w tolerancji, więc solver wraca do tych samych
     * najcięższych pozycji. Zmierzone przy budżecie 45 min na gotowanie:
     *  - cel 1450 kcal / 116 g B (górna granica) → 6 różnych pozycji na 21,
     *  - cel 1300 kcal / 100 g B (ze swobodą)   → 12 różnych pozycji na 21.
     *
     * Aplikacja mówi o tym wprost przy generowaniu jadłospisu — patrz
     * `dietRepo.generateWeek` i `belowTargetDays`.
     */
    const distinctAt = (kcal: number, proteinG: number) =>
      new Set(
        solveWeek({
          ...input(kcal, proteinG),
          startDate: '2026-08-01',
          seedBase: 'roznorodnosc',
        })
          .flatMap((entry) => (entry.day as DietDay | null)?.meals ?? [])
          .map((meal) => meal.recipeId),
      ).size

    expect(distinctAt(1450, 116)).toBeGreaterThanOrEqual(5)
    expect(distinctAt(1300, 100)).toBeGreaterThanOrEqual(10)
  })
})

// ════════════════════════════════════════════════════════════════════
//  Zamienniki posiłków — rdzeń „nie chcę tego zjeść"
// ════════════════════════════════════════════════════════════════════

describe('findSubstitutes', () => {
  const args = input(1450, 116)
  const day = solveDay(args) as DietDay

  it('proponuje alternatywy o innym przepisie', () => {
    const subs = findSubstitutes(args, day, 'lunch')
    expect(subs.length).toBeGreaterThan(0)
    const currentRecipe = day.meals[0]?.recipeId
    for (const sub of subs) {
      expect(sub.recipeId).not.toBe(currentRecipe)
      expect(sub.slot).toBe('lunch')
    }
  })

  it('domyślnie zwraca CAŁY slot, nie pierwszą piątkę', () => {
    const subs = findSubstitutes(args, day, 'lunch')
    // 50 obiadów w arkuszu minus ten zaplanowany.
    expect(subs).toHaveLength(49)
  })

  it('zwraca każdy przepis najwyżej raz — najlepszy mnożnik porcji', () => {
    const subs = findSubstitutes(args, day, 'dinner', 10)
    expect(subs).toHaveLength(10)
    expect(new Set(subs.map((s) => s.recipeId)).size).toBe(subs.length)
  })

  it('najlepszy zamiennik utrzymuje dzień w tolerancji kalorycznej', () => {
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
    const restricted = input(1400, 110, {
      restrictions: restrictions({ allergens: ['lactose'] }),
    })
    const base = solveDay(restricted) as DietDay
    const subs = findSubstitutes(restricted, base, 'afternoon', 10)
    expect(subs.length).toBeGreaterThan(0)
    for (const sub of subs) {
      const recipe = RECIPES.find((r) => r.id === sub.recipeId) as Recipe
      expect(recipeAllergens(recipe), sub.recipeId).not.toContain('lactose')
    }
  })
})

// ════════════════════════════════════════════════════════════════════
//  Skalowanie i zaokrąglanie
// ════════════════════════════════════════════════════════════════════

describe('roundAmount', () => {
  it('gramy i mililitry idą co 5', () => {
    expect(roundAmount(153.7, 'g')).toBe(155)
    expect(roundAmount(156, 'g')).toBe(155)
    expect(roundAmount(158, 'g')).toBe(160)
    expect(roundAmount(27, 'ml')).toBe(25)
  })

  it('sztuki idą co pół — arkusz sam używa połówek jajka', () => {
    expect(roundAmount(1.2, 'piece')).toBe(1)
    expect(roundAmount(1.3, 'piece')).toBe(1.5)
    expect(roundAmount(0.6, 'piece')).toBe(0.5)
  })

  it('nigdy nie zwraca zera — składnik za 0 g nie ma sensu', () => {
    expect(roundAmount(0, 'g')).toBe(5)
    expect(roundAmount(0.4, 'piece')).toBe(0.5)
    expect(roundAmount(1, 'ml')).toBe(5)
  })
})
