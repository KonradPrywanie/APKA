import type { IsoDate, Macros, MealSlot, PlannedMeal, Profile, Uuid } from '@/domain/types'
import { findSubstitutes, solveDay, solveWeek, type DietDay } from '@/domain/diet/solver'
import type { ScaledMeal } from '@/domain/diet/scaling'
import { diffDays, startOfIsoWeek } from '@/domain/dates'
import { DIET_CATALOG } from '@/lib/catalog'
import { alive, db, newId, stamp } from './db'

/**
 * Repozytorium jadłospisu.
 *
 * Solver dostaje cele makro z zewnątrz (z `nutritionTargets`), bo zależą od
 * bieżącego trendu masy i adaptacyjnego TDEE — czyli od danych, których
 * warstwa diety nie powinna znać.
 */

export interface GenerateWeekResult {
  weekStart: IsoDate
  saved: number
  /** Dni, dla których wykluczenia nie pozostawiły rozwiązania. */
  failedDates: IsoDate[]
}

function solverInput(profile: Profile, targets: Macros, seed: string) {
  return {
    targets,
    mealSplit: profile.mealSplit,
    restrictions: profile.diet,
    catalog: DIET_CATALOG,
    maxPrepMinutes: profile.cooking.weekdayMinutes,
    seed,
  }
}

function toPlannedMeal(date: IsoDate, meal: ScaledMeal, now: string): PlannedMeal {
  return {
    id: newId(),
    date,
    slot: meal.slot,
    recipeId: meal.recipeId,
    scale: meal.scale,
    ingredients: meal.ingredients.map((ing) => ({ ...ing })),
    computed: { ...meal.macros },
    updatedAt: now,
    deletedAt: null,
  }
}

export const dietRepo = {
  async mealsOnDate(date: IsoDate): Promise<PlannedMeal[]> {
    return alive(await db.plannedMeals.where('date').equals(date).toArray())
  },

  async mealsForWeek(weekStart: IsoDate): Promise<PlannedMeal[]> {
    const rows = alive(await db.plannedMeals.toArray())
    const start = startOfIsoWeek(weekStart)
    return rows
      .filter((m) => startOfIsoWeek(m.date) === start)
      .sort((a, b) => a.date.localeCompare(b.date))
  },

  async hasWeek(weekStart: IsoDate): Promise<boolean> {
    return (await dietRepo.mealsForWeek(weekStart)).length > 0
  },

  /**
   * Generuje i zapisuje jadłospis na tydzień.
   *
   * Istniejące posiłki w tym zakresie dat są usuwane miękko, nie nadpisywane —
   * `mealLogs` mogą się do nich odwoływać przez `plannedMealId`, a log jest
   * nienaruszalny.
   */
  async generateWeek(
    profile: Profile,
    weekStart: IsoDate,
    targets: Macros,
  ): Promise<GenerateWeekResult> {
    const start = startOfIsoWeek(weekStart)
    const week = solveWeek({
      ...solverInput(profile, targets, ''),
      seedBase: `${profile.id}|${start}`,
      startDate: start,
      days: 7,
    })

    const now = stamp()
    const existing = await dietRepo.mealsForWeek(start)
    const meals: PlannedMeal[] = []
    const failedDates: IsoDate[] = []

    for (const { date, day } of week) {
      if (!day) {
        failedDates.push(date)
        continue
      }
      for (const meal of day.meals) meals.push(toPlannedMeal(date, meal, now))
    }

    await db.transaction('rw', db.plannedMeals, async () => {
      for (const old of existing) {
        await db.plannedMeals.put({ ...old, deletedAt: now, updatedAt: now })
      }
      if (meals.length > 0) await db.plannedMeals.bulkAdd(meals)
    })

    return { weekStart: start, saved: meals.length, failedDates }
  },

  /** Regeneracja jednego dnia — np. po zmianie celu kalorycznego. */
  async regenerateDay(
    profile: Profile,
    date: IsoDate,
    targets: Macros,
  ): Promise<PlannedMeal[]> {
    const day = solveDay(solverInput(profile, targets, `${profile.id}|${date}|regen`))
    if (!day) return []

    const now = stamp()
    const existing = await dietRepo.mealsOnDate(date)
    const meals = day.meals.map((meal) => toPlannedMeal(date, meal, now))

    await db.transaction('rw', db.plannedMeals, async () => {
      for (const old of existing) {
        await db.plannedMeals.put({ ...old, deletedAt: now, updatedAt: now })
      }
      await db.plannedMeals.bulkAdd(meals)
    })

    return meals
  },

  /**
   * Zamienniki dla jednego posiłku.
   *
   * Ranking uwzględnia pozostałe posiłki dnia, więc podpowiedzi trzymają
   * dzienne makro — nie są tylko „innym daniem w tym samym slocie".
   */
  async substitutesFor(
    profile: Profile,
    date: IsoDate,
    slot: MealSlot,
    targets: Macros,
    limit = 5,
  ): Promise<ScaledMeal[]> {
    const meals = await dietRepo.mealsOnDate(date)
    if (meals.length === 0) return []

    const day = plannedMealsToDietDay(meals, targets)
    return findSubstitutes(
      solverInput(profile, targets, `${profile.id}|${date}|sub`),
      day,
      slot,
      limit,
    )
  },

  async replaceMeal(mealId: Uuid, replacement: ScaledMeal): Promise<PlannedMeal | undefined> {
    const current = await db.plannedMeals.get(mealId)
    if (!current || current.deletedAt) return undefined

    const now = stamp()
    const updated: PlannedMeal = {
      ...current,
      recipeId: replacement.recipeId,
      scale: replacement.scale,
      ingredients: replacement.ingredients.map((ing) => ({ ...ing })),
      computed: { ...replacement.macros },
      updatedAt: now,
    }
    await db.plannedMeals.put(updated)
    return updated
  },

  /**
   * Dopasowuje zaplanowane posiłki do zmienionego profilu.
   *
   * Przelicza dni od `fromDate` w przód, POMIJAJĄC te, na których cokolwiek
   * już zalogowano — zjedzonego obiadu nie da się zmienić, a podmiana planu
   * pod zapisanym wpisem rozjechałaby bilans dnia.
   *
   * Zwraca też tygodnie, których dotknęła zmiana, żeby wywołujący mógł
   * przebudować listy zakupów.
   */
  async resyncFromDate(
    profile: Profile,
    fromDate: IsoDate,
    targets: Macros,
  ): Promise<{ updatedDays: IsoDate[]; keptLoggedDays: IsoDate[]; affectedWeeks: IsoDate[] }> {
    const all = alive(await db.plannedMeals.toArray())
    const dates = [...new Set(all.map((meal) => meal.date))]
      .filter((date) => diffDays(fromDate, date) >= 0)
      .sort((a, b) => a.localeCompare(b))

    const updatedDays: IsoDate[] = []
    const keptLoggedDays: IsoDate[] = []

    for (const date of dates) {
      const logs = alive(await db.mealLogs.where('date').equals(date).toArray())
      if (logs.length > 0) {
        keptLoggedDays.push(date)
        continue
      }
      const meals = await dietRepo.regenerateDay(profile, date, targets)
      if (meals.length > 0) updatedDays.push(date)
    }

    return {
      updatedDays,
      keptLoggedDays,
      affectedWeeks: [...new Set(updatedDays.map((date) => startOfIsoWeek(date)))],
    }
  },

  async byId(id: Uuid): Promise<PlannedMeal | undefined> {
    const row = await db.plannedMeals.get(id)
    return row && !row.deletedAt ? row : undefined
  },
}

export const MEAL_SLOT_ORDER: readonly MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner']

/**
 * Zapisane posiłki → struktura, jakiej oczekuje `findSubstitutes`.
 *
 * Solver potrzebuje kompletnego dnia w kolejności slotów, żeby policzyć koszt
 * po podmianie. Braki uzupełniamy pustym posiłkiem — inaczej indeksowanie
 * slotów rozjechałoby się przy niepełnym dniu.
 */
export function plannedMealsToDietDay(meals: readonly PlannedMeal[], targets: Macros): DietDay {
  const bySlot = new Map(meals.map((m) => [m.slot, m]))

  const scaled: ScaledMeal[] = MEAL_SLOT_ORDER.map((slot) => {
    const meal = bySlot.get(slot)
    if (!meal) {
      return {
        recipeId: '',
        slot,
        scale: 1,
        ingredients: [],
        macros: { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
        prepMinutes: 0,
      }
    }
    return {
      recipeId: meal.recipeId,
      slot: meal.slot,
      scale: meal.scale,
      ingredients: meal.ingredients,
      macros: meal.computed,
      prepMinutes: 0,
    }
  })

  const totals = scaled.reduce<Macros>(
    (sum, meal) => ({
      kcal: sum.kcal + meal.macros.kcal,
      proteinG: sum.proteinG + meal.macros.proteinG,
      fatG: sum.fatG + meal.macros.fatG,
      carbsG: sum.carbsG + meal.macros.carbsG,
    }),
    { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
  )

  const pct = (actual: number, target: number) =>
    target > 0 ? Math.round(((actual - target) / target) * 1000) / 10 : 0

  return {
    meals: scaled,
    totals,
    deviation: {
      kcalPct: pct(totals.kcal, targets.kcal),
      proteinPct: pct(totals.proteinG, targets.proteinG),
      fatPct: pct(totals.fatG, targets.fatG),
      carbsPct: pct(totals.carbsG, targets.carbsG),
    },
    withinTolerance: Math.abs(pct(totals.kcal, targets.kcal)) <= 5,
    cost: 0,
  }
}
