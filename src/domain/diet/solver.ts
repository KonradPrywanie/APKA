import type { DietRestrictions, IsoDate, Macros, MealSlot, MealSplit, Recipe } from '../types'
import { addDays } from '../dates'
import { randomInt, rngFromSeed } from '../rng'
import { eligibleRecipes } from './eligibility'
import { scaleRecipe, sumMacros, type ScaledMeal } from './scaling'

/**
 * Sloty, które UKŁADA SOLVER — trzy, w kolejności dnia.
 *
 * Słodkiej przekąski (`snack`) tu nie ma świadomie: jej budżet jest odłożony
 * z celu dziennego (`plannedMealTargets`), a treść wpisuje użytkowniczka.
 * Solver nie ma jak zaproponować „czegoś słodkiego" z katalogu obiadowego,
 * a udawanie, że ma, kończyłoby się jogurtem w miejscu batonika.
 */
export const MEAL_SLOTS = ['lunch', 'afternoon', 'dinner'] as const satisfies readonly MealSlot[]

export interface DietTolerance {
  /** Dopuszczalne odchylenie kalorii, jako część celu (0,05 = ±5%). */
  kcal: number
  /** Dopuszczalne odchylenie każdego makroskładnika (0,10 = ±10%). */
  macro: number
}

/** Kryteria bramki go/no-go z PLAN.md, Faza 1.5. */
export const DEFAULT_TOLERANCE: DietTolerance = { kcal: 0.05, macro: 0.1 }

export interface DietCatalog {
  recipes: readonly Recipe[]
}

export interface SolveDayInput {
  targets: Macros
  mealSplit: MealSplit
  restrictions: DietRestrictions
  catalog: DietCatalog
  /** Ziarno determinizmu — ten sam ciąg zawsze daje ten sam jadłospis. */
  seed: string
  maxPrepMinutes?: number
  tolerance?: DietTolerance
  /** Przepisy z poprzedniego dnia — miękka kara za powtórzenie, nie zakaz. */
  avoidRecipeIds?: readonly string[]
  /**
   * Posiłki USTALONE z góry — solver ich nie wybiera, tylko układa wokół nich
   * pozostałe slots.
   *
   * Tym mechanizmem działa gotowanie na zapas: obiad drugiego dnia jest
   * dokładnie tym samym posiłkiem (ten sam przepis, ta sama porcja), co dnia
   * pierwszego, a reszta dnia dopasowuje się do tego, co zostało z budżetu.
   */
  pinnedMeals?: Partial<Record<MealSlot, ScaledMeal>>
}

export interface DietDeviation {
  kcalPct: number
  proteinPct: number
  fatPct: number
  carbsPct: number
}

export interface DietDay {
  /** Zawsze trzy posiłki, w kolejności `MEAL_SLOTS`. */
  meals: ScaledMeal[]
  totals: Macros
  deviation: DietDeviation
  /** Czy dzień spełnia kryteria tolerancji. */
  withinTolerance: boolean
  cost: number
}

/** Rozdzielczość skalowania porcji. 0,05 to i tak więcej, niż przetrwa zaokrąglanie. */
const SCALE_STEP = 0.05
/** Restarty z losowego punktu — spadek współrzędnych sam wpada w minima lokalne. */
const RESTARTS = 8
const MAX_PASSES = 6
const EPS = 1e-6
const DEFAULT_MAX_PREP_MINUTES = 45

/**
 * Wagi funkcji kosztu.
 *
 * Kalorie ważą najwięcej, bo mają najciaśniejszą tolerancję (±5%).
 * Białko ważymy wyżej niż tłuszcz i węglowodany — jest najtrudniejsze do
 * trafienia i ma największe znaczenie dla kompozycji ciała.
 */
const W = {
  kcal: 14,
  protein: 8,
  fat: 4,
  carbs: 4,
  /** Rozkład kalorii na posiłki to preferencja, nie wymóg. */
  slotSplit: 1.2,
  duplicate: 0.8,
  avoided: 0.4,
  /** Za każdą minutę powyżej budżetu czasowego. */
  prepOverrunPerMinute: 0.02,
  /** Mnożnik kary za wyjście POZA tolerancję — tworzy wyraźny klif. */
  overTolerance: 12,
} as const

interface CostContext {
  targets: Macros
  /** Tylko sloty z `MEAL_SLOTS` — słodka przekąska nie ma celu do trafienia. */
  slotKcalTargets: Partial<Record<MealSlot, number>>
  tolerance: DietTolerance
  maxPrepMinutes: number
  avoid: ReadonlySet<string>
}

/** Cele kaloryczne slotów. Jedno miejsce, żeby solver i zamienniki liczyły tak samo. */
function slotKcalTargets(targets: Macros, split: MealSplit): Partial<Record<MealSlot, number>> {
  return {
    lunch: targets.kcal * split.lunch,
    afternoon: targets.kcal * split.afternoon,
    dinner: targets.kcal * split.dinner,
  }
}

function costContextFrom(input: SolveDayInput): CostContext {
  return {
    targets: input.targets,
    slotKcalTargets: slotKcalTargets(input.targets, input.mealSplit),
    tolerance: input.tolerance ?? DEFAULT_TOLERANCE,
    maxPrepMinutes: input.maxPrepMinutes ?? DEFAULT_MAX_PREP_MINUTES,
    avoid: new Set(input.avoidRecipeIds ?? []),
  }
}

/**
 * Generuje jadłospis na jeden dzień.
 *
 * Metoda: dla każdego slotu budujemy skończoną listę konkretnych,
 * już zaokrąglonych posiłków (przepis × mnożnik porcji). Wybór jednego
 * posiłku na slot to mały problem kombinatoryczny, który rozwiązujemy
 * spadkiem współrzędnych z losowych restartów.
 *
 * Dlaczego nie programowanie liniowe: po zaokrągleniu gramatur problem
 * przestaje być ciągły. LP dałoby 153,7 g kurczaka i 0,7 jajka — czyli
 * dokładnie to, czego nie chcemy. Praca na wstępnie zaokrąglonych opcjach
 * daje gwarancję realnych porcji już w konstrukcji, a nie po fakcie.
 *
 * Zwraca `null`, gdy wykluczenia nie pozostawiają opcji dla któregoś slotu.
 */
export function solveDay(input: SolveDayInput): DietDay | null {
  const pool = eligibleRecipes(input.catalog.recipes, input.restrictions)
  if (pool.length === 0) return null

  // Slot ustalony z góry ma dokładnie jedną opcję — spadek współrzędnych nie ma
  // wtedy czego w nim wybierać, a pozostałe slots układają się wokół niego.
  const slotOptions = MEAL_SLOTS.map((slot) => {
    const pinned = input.pinnedMeals?.[slot]
    return pinned ? [pinned] : buildSlotOptions(slot, pool)
  })
  if (slotOptions.some((options) => options.length === 0)) return null

  const ctx = costContextFrom(input)
  const rng = rngFromSeed(input.seed)
  let bestPick: number[] | null = null
  let bestCost = Number.POSITIVE_INFINITY

  for (let restart = 0; restart < RESTARTS; restart++) {
    const start = slotOptions.map((options) => randomInt(rng, options.length))
    const result = descend(start, slotOptions, ctx)
    if (result.cost < bestCost - EPS) {
      bestCost = result.cost
      bestPick = result.pick
    }
  }

  if (!bestPick) return null
  return buildDay(mealsFor(bestPick, slotOptions), ctx, bestCost)
}

/**
 * Zamienniki dla jednego posiłku — rdzeń „nie chcę tego zjeść".
 *
 * Ranking po koszcie CAŁEGO dnia, nie po podobieństwie samego posiłku:
 * zamiennik jest dobry wtedy, gdy dzień nadal trafia w makra.
 * Zwraca najlepszy mnożnik porcji dla każdego alternatywnego przepisu.
 *
 * Domyślnie zwraca WSZYSTKIE dostępne przepisy dla slotu, nie pierwszą piątkę.
 * Powód: ranking odpowiada na pytanie „co najlepiej trafia w makra", a wybór
 * posiłku bywa podejmowany z innego powodu („mam w domu tuńczyka", „nie chcę
 * dziś mięsa"). Przy obcięciu do pięciu pozycji reszta katalogu była
 * nieosiągalna, choć jest w bazie. `limit` zostaje dla wywołań, które
 * potrzebują tylko czołówki.
 */
export function findSubstitutes(
  input: SolveDayInput,
  day: DietDay,
  slot: MealSlot,
  limit = Number.POSITIVE_INFINITY,
): ScaledMeal[] {
  const pool = eligibleRecipes(input.catalog.recipes, input.restrictions)
  const options = buildSlotOptions(slot, pool)

  // Słodkiej przekąski solver nie układa, więc nie ma dla niej zamienników.
  const slotIndex = (MEAL_SLOTS as readonly MealSlot[]).indexOf(slot)
  if (slotIndex < 0) return []

  const current = day.meals[slotIndex]
  const ctx = costContextFrom(input)

  const bestPerRecipe = new Map<string, { meal: ScaledMeal; cost: number }>()
  for (const option of options) {
    if (current && option.recipeId === current.recipeId) continue
    const trial = [...day.meals]
    trial[slotIndex] = option
    const cost = dayCost(trial, ctx)
    const existing = bestPerRecipe.get(option.recipeId)
    if (!existing || cost < existing.cost) {
      bestPerRecipe.set(option.recipeId, { meal: option, cost })
    }
  }

  return [...bestPerRecipe.values()]
    .sort((a, b) => a.cost - b.cost)
    .slice(0, limit)
    .map((entry) => entry.meal)
}

export interface PlannedDietDay {
  date: IsoDate
  day: DietDay | null
}

export interface SolveWeekInput
  extends Omit<SolveDayInput, 'seed' | 'avoidRecipeIds' | 'pinnedMeals'> {
  startDate: IsoDate
  /** Ziarno bazowe; na każdy dzień doklejamy datę. */
  seedBase: string
  days?: number
  /**
   * Ile kolejnych dni dzieli TEN SAM obiad. 1 = każdy dzień inny, 2 = gotowanie
   * na dwa dni. Patrz `BATCH_LUNCH_DAYS`.
   */
  lunchBatchDays?: number
}

/**
 * Ile dni „na zapas" gotuje się obiad przy `prepStyle: 'batch'`.
 *
 * Dwa: gotujesz raz, jesz dwa razy. Prośba użytkowniczki i najczęstszy sposób
 * pracy z jednym garnkiem — trzy dni tego samego obiadu to już nuda, a jeden
 * dzień oznacza gotowanie codziennie.
 */
export const BATCH_LUNCH_DAYS = 2

/**
 * Jadłospis na tydzień.
 *
 * Dwie reguły dnia na dzień:
 *
 *  1. **Obiad powtarza się przez `lunchBatchDays` kolejnych dni** — dokładnie
 *     ten sam przepis w tej samej porcji, żeby dało się ugotować raz. Drugi
 *     dzień pary dostaje go jako slot USTALONY (`pinnedMeals`), a posiłek po
 *     pracy i kolacja dopasowują się do tego, co zostało z dziennego budżetu.
 *     Dlatego para dni nie jest identyczna — powtarza się obiad, nie dzień.
 *  2. **Poza obiadem każdy dzień unika przepisów z dnia poprzedniego** —
 *     miękko, przez funkcję kosztu, żeby przy wąskiej bazie nie zablokować
 *     rozwiązania.
 */
export function solveWeek(input: SolveWeekInput): PlannedDietDay[] {
  const dayCount = input.days ?? 7
  const batch = Math.max(1, Math.floor(input.lunchBatchDays ?? 1))
  const out: PlannedDietDay[] = []
  let previous: string[] = []
  let batchLunch: ScaledMeal | null = null

  for (let i = 0; i < dayCount; i++) {
    const date = addDays(input.startDate, i)
    // Pierwszy dzień każdej porcji gotowania wybiera obiad; kolejne go dziedziczą.
    const startsBatch = i % batch === 0
    const pinnedLunch = startsBatch ? null : batchLunch

    const day = solveDay({
      ...input,
      seed: `${input.seedBase}|${date}`,
      avoidRecipeIds: previous,
      ...(pinnedLunch ? { pinnedMeals: { lunch: pinnedLunch } } : {}),
    })

    out.push({ date, day })
    if (startsBatch) batchLunch = day?.meals.find((meal) => meal.slot === 'lunch') ?? null
    /**
     * Do listy „unikaj" nie wchodzi obiad z pary.
     *
     * Inaczej drugi dzień dostawałby karę za to, o co właśnie prosiliśmy —
     * a przy trzeciej i czwartej porcji gotowania kara odpychałaby solver
     * od dopiero ugotowanego dania.
     */
    previous = day ? day.meals.filter((m) => m.slot !== 'lunch').map((m) => m.recipeId) : []
  }

  return out
}

// ─────────────────────────────────────────────────────── Wewnętrzne

/**
 * Wszystkie sensowne warianty posiłku dla slotu.
 *
 * Deduplikacja jest istotna: przy kroku 0,05 wiele mnożników po zaokrągleniu
 * ilości daje identyczny posiłek. Bez niej przestrzeń wyszukiwania rośnie
 * kilkukrotnie bez zysku.
 */
function buildSlotOptions(slot: MealSlot, recipes: readonly Recipe[]): ScaledMeal[] {
  const out: ScaledMeal[] = []
  const seen = new Set<string>()

  for (const recipe of recipes) {
    if (recipe.slot !== slot) continue
    const steps = Math.max(0, Math.round((recipe.maxScale - recipe.minScale) / SCALE_STEP))

    for (let i = 0; i <= steps; i++) {
      const scale = recipe.minScale + i * SCALE_STEP
      const meal = scaleRecipe(recipe, scale)
      const key = `${recipe.id}|${meal.ingredients.map((ing) => ing.amount).join(',')}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push(meal)
    }
  }

  return out
}

function mealsFor(pick: readonly number[], slotOptions: readonly ScaledMeal[][]): ScaledMeal[] {
  return pick.map((index, slot) => (slotOptions[slot] as ScaledMeal[])[index] as ScaledMeal)
}

/** Spadek współrzędnych: poprawiaj jeden slot naraz aż do braku poprawy. */
function descend(
  start: readonly number[],
  slotOptions: readonly ScaledMeal[][],
  ctx: CostContext,
): { pick: number[]; cost: number } {
  const pick = [...start]
  let cost = dayCost(mealsFor(pick, slotOptions), ctx)

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let improved = false

    for (let slot = 0; slot < pick.length; slot++) {
      const options = slotOptions[slot] as ScaledMeal[]
      const original = pick[slot] as number
      let bestIndex = original
      let bestCost = cost

      for (let i = 0; i < options.length; i++) {
        if (i === original) continue
        pick[slot] = i
        const trial = dayCost(mealsFor(pick, slotOptions), ctx)
        if (trial < bestCost - EPS) {
          bestCost = trial
          bestIndex = i
        }
      }

      pick[slot] = bestIndex
      if (bestIndex !== original) {
        cost = bestCost
        improved = true
      }
    }

    if (!improved) break
  }

  return { pick, cost }
}

function dayCost(meals: readonly ScaledMeal[], ctx: CostContext): number {
  const totals = sumMacros(meals)

  let cost =
    W.kcal * graded(totals.kcal, ctx.targets.kcal, ctx.tolerance.kcal) +
    W.protein * graded(totals.proteinG, ctx.targets.proteinG, ctx.tolerance.macro) +
    W.fat * graded(totals.fatG, ctx.targets.fatG, ctx.tolerance.macro) +
    W.carbs * graded(totals.carbsG, ctx.targets.carbsG, ctx.tolerance.macro)

  const used = new Set<string>()
  for (const meal of meals) {
    const slotTarget = ctx.slotKcalTargets[meal.slot] ?? 0
    if (slotTarget > 0) {
      cost += W.slotSplit * (Math.abs(meal.macros.kcal - slotTarget) / slotTarget)
    }
    if (used.has(meal.recipeId)) cost += W.duplicate
    used.add(meal.recipeId)
    if (ctx.avoid.has(meal.recipeId)) cost += W.avoided

    const overrun = meal.prepMinutes - ctx.maxPrepMinutes
    if (overrun > 0) cost += W.prepOverrunPerMinute * overrun
  }

  return cost
}

/**
 * Odchylenie z klifem na granicy tolerancji.
 *
 * W obrębie tolerancji koszt rośnie liniowo i wolno. Poza nią mnożymy przez 12,
 * więc solver zawsze woli zejść do tolerancji na jednym składniku, niż
 * nieznacznie poprawić inny. Bez tego klifu optymalizator rozmazuje błąd
 * równomiernie i wychodzi poza limity na wszystkim po trochu.
 */
function graded(actual: number, target: number, tol: number): number {
  if (target <= 0) return 0
  const rel = Math.abs(actual - target) / target
  return rel <= tol ? rel : tol + (rel - tol) * W.overTolerance
}

function buildDay(meals: ScaledMeal[], ctx: CostContext, cost: number): DietDay {
  const totals = sumMacros(meals)
  const deviation: DietDeviation = {
    kcalPct: signedPct(totals.kcal, ctx.targets.kcal),
    proteinPct: signedPct(totals.proteinG, ctx.targets.proteinG),
    fatPct: signedPct(totals.fatG, ctx.targets.fatG),
    carbsPct: signedPct(totals.carbsG, ctx.targets.carbsG),
  }

  const kcalTol = ctx.tolerance.kcal * 100
  const macroTol = ctx.tolerance.macro * 100
  const withinTolerance =
    Math.abs(deviation.kcalPct) <= kcalTol &&
    Math.abs(deviation.proteinPct) <= macroTol &&
    Math.abs(deviation.fatPct) <= macroTol &&
    Math.abs(deviation.carbsPct) <= macroTol

  return { meals, totals, deviation, withinTolerance, cost: Math.round(cost * 1000) / 1000 }
}

function signedPct(actual: number, target: number): number {
  if (target <= 0) return 0
  return Math.round(((actual - target) / target) * 1000) / 10
}
