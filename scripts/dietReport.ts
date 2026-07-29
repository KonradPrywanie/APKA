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
import { RECIPES, RECIPES_BY_ID } from '@/data/recipes'
import { macros } from '@/domain/calc/macros'
import { solveWeek, type DietCatalog } from '@/domain/diet/solver'
import type { Goal, MealSlot } from '@/domain/types'

const SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: 'Śniadanie',
  lunch: 'Obiad',
  snack: 'Podwieczorek',
  dinner: 'Kolacja',
}

const [kcalArg, goalArg, weightArg, heightArg] = process.argv.slice(2)
const kcal = Number(kcalArg ?? 2207)
const goal = (goalArg ?? 'cut') as Goal
const weightKg = Number(weightArg ?? 80)
const heightCm = Number(heightArg ?? 180)

const targets = macros({ kcal, goal, weightKg, heightCm }).macros
const catalog: DietCatalog = { recipes: RECIPES, products: PRODUCTS_BY_ID }

console.log(
  `\nCel: ${targets.kcal} kcal | ${targets.proteinG} g B | ${targets.fatG} g T | ` +
    `${targets.carbsG} g W  (${goal}, ${weightKg} kg, ${heightCm} cm)\n`,
)

const week = solveWeek({
  targets,
  mealSplit: { breakfast: 0.25, lunch: 0.35, snack: 0.15, dinner: 0.25 },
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
    console.log(`\n  ${SLOT_LABELS[meal.slot]}: ${recipe?.name ?? meal.recipeId}  (×${meal.scale})`)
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
  console.log(
    `\n  RAZEM: ${day.totals.kcal} kcal | ${day.totals.proteinG} B | ` +
      `${day.totals.fatG} T | ${day.totals.carbsG} W`,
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
