/**
 * Podgląd wyjścia solvera diety w konsoli.
 *
 * Kryterium bramki „posiłki wyglądają jak jedzenie, a nie jak wynik solvera"
 * nie da się sprawdzić asercją — trzeba je zobaczyć. To narzędzie do tego służy.
 *
 *   npx vite-node scripts/dietReport.ts
 *   npx vite-node scripts/dietReport.ts 1800 cut 95 180
 */
import { PRODUCTS_BY_ID } from '@/data/products'
import { RECIPES_BY_ID } from '@/data/recipes'
import { macros } from '@/domain/calc/macros'
import { solveWeek, type DietCatalog } from '@/domain/diet/solver'
import { SWEET_SNACK, plannedMealTargets } from '@/domain/diet/sweetSnack'
import { DIET_CATALOG } from '@/lib/catalog'
import { MEAL_SLOT_LABELS } from '@/lib/labels'
import type { Goal } from '@/domain/types'

const [kcalArg, goalArg, weightArg, heightArg] = process.argv.slice(2)
const kcal = Number(kcalArg ?? 2207)
const goal = (goalArg ?? 'cut') as Goal
const weightKg = Number(weightArg ?? 80)
const heightCm = Number(heightArg ?? 180)

const dailyTargets = macros({ kcal, goal, weightKg, heightCm }).macros
// Solver dostaje cel POMNIEJSZONY o rezerwę na słodką przekąskę — tak samo,
// jak w aplikacji (patrz `solverInput` w `dietRepo`).
const targets = plannedMealTargets(dailyTargets)
// Katalog przez `lib/catalog`, żeby podgląd widział te same wykluczenia,
// co aplikacja (bez kalafiora, z kasz tylko gryczana).
const catalog: DietCatalog = DIET_CATALOG

console.log(
  `\nCel dzienny: ${dailyTargets.kcal} kcal | ${dailyTargets.proteinG} g B | ` +
    `${dailyTargets.fatG} g T | ${dailyTargets.carbsG} g W  ` +
    `(${goal}, ${weightKg} kg, ${heightCm} cm)`,
)
console.log(
  `Dla posiłków: ${targets.kcal} kcal — reszta (${SWEET_SNACK.kcal} kcal) to słodka ` +
    `przekąska wpisywana ręcznie\n`,
)

const week = solveWeek({
  targets,
  mealSplit: { lunch: 0.4, afternoon: 0.25, dinner: 0.35 },
  restrictions: { style: 'omnivore', allergens: [], dislikedTags: [], excludedProductIds: [] },
  catalog,
  seedBase: 'podglad',
  startDate: '2026-08-03',
  maxPrepMinutes: 45,
  days: 2,
})

for (const { date, day } of week) {
  if (!day) {
    console.log(`${date}: brak rozwiązania\n`)
    continue
  }

  console.log(`── ${date} ──────────────────────────────────────────────`)
  for (const meal of day.meals) {
    const recipe = RECIPES_BY_ID.get(meal.recipeId)
    console.log(`\n  ${MEAL_SLOT_LABELS[meal.slot]}: ${recipe?.name ?? meal.recipeId}  (×${meal.scale})`)
    for (const ing of meal.ingredients) {
      const product = PRODUCTS_BY_ID.get(ing.productId)
      const amount =
        ing.pieces !== undefined
          ? `${ing.pieces} szt. (${ing.grams} g)`
          : product?.displayUnit === 'ml' && product.densityGPerMl
            ? `${Math.round(ing.grams / product.densityGPerMl)} ml`
            : `${ing.grams} g`
      console.log(`      ${(product?.name ?? ing.productId).padEnd(38)} ${amount}`)
    }
    console.log(
      `      → ${meal.macros.kcal} kcal | ${meal.macros.proteinG} B | ` +
        `${meal.macros.fatG} T | ${meal.macros.carbsG} W`,
    )
  }

  const d = day.deviation
  console.log(`\n  ${MEAL_SLOT_LABELS.snack}: do wpisania ręcznie (~${SWEET_SNACK.kcal} kcal)`)
  console.log(
    `\n  RAZEM (posiłki): ${day.totals.kcal} kcal | ${day.totals.proteinG} B | ` +
      `${day.totals.fatG} T | ${day.totals.carbsG} W` +
      `   → z przekąską ${day.totals.kcal + SWEET_SNACK.kcal} / ${dailyTargets.kcal} kcal`,
  )
  console.log(
    `  Odchylenia: kcal ${fmt(d.kcalPct)} | B ${fmt(d.proteinPct)} | ` +
      `T ${fmt(d.fatPct)} | W ${fmt(d.carbsPct)}   ` +
      `${day.withinTolerance ? '✓ w tolerancji' : '✗ POZA TOLERANCJĄ'}\n`,
  )
}

function fmt(pct: number): string {
  return `${pct > 0 ? '+' : ''}${pct}%`
}
