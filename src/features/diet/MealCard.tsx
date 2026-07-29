import { useState } from 'react'
import type { MealLog, PlannedMeal } from '@/domain/types'
import { PRODUCTS_BY_ID, RECIPES_BY_ID } from '@/lib/catalog'
import { MEAL_SLOT_LABELS } from '@/lib/labels'
import { formatAmount } from '@/domain/shopping/units'
import { Badge, Button } from '@/components/ui'

export function MealCard({
  meal,
  log,
  onLog,
  onUnlog,
  onSubstitute,
}: {
  meal: PlannedMeal
  log: MealLog | undefined
  /** Wynik jest ignorowany — interesuje nas tylko moment zakończenia. */
  onLog: () => void | Promise<unknown>
  onUnlog: () => void | Promise<unknown>
  onSubstitute: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [busy, setBusy] = useState(false)
  const recipe = RECIPES_BY_ID.get(meal.recipeId)
  const eaten = log !== undefined

  async function run(action: () => void | Promise<unknown>) {
    setBusy(true)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs tracking-wide text-[var(--color-text-dim)] uppercase">
              {MEAL_SLOT_LABELS[meal.slot]}
            </span>
            {eaten && <Badge tone="ok">zjedzone</Badge>}
          </div>
          <p className="mt-0.5 font-medium">{recipe?.name ?? meal.recipeId}</p>
          <p className="mt-0.5 text-sm text-[var(--color-text-dim)]">
            {meal.computed.kcal} kcal · {meal.computed.proteinG} B · {meal.computed.fatG} T ·{' '}
            {meal.computed.carbsG} W
            {recipe ? ` · ~${recipe.prepMinutes} min` : ''}
          </p>
        </div>
        <Button
          variant={eaten ? 'ghost' : 'primary'}
          disabled={busy}
          onClick={() => run(eaten ? onUnlog : onLog)}
        >
          {eaten ? 'Cofnij' : 'Zjadłem'}
        </Button>
      </div>

      <div className="mt-2 flex gap-3 text-sm">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="min-h-11 text-[var(--color-accent)]"
        >
          {expanded ? 'Ukryj składniki' : 'Składniki i przygotowanie'}
        </button>
        <button
          type="button"
          onClick={onSubstitute}
          className="min-h-11 text-[var(--color-text-dim)]"
        >
          Zamień
        </button>
      </div>

      {expanded && (
        <div className="mt-2 border-t border-[var(--color-border)] pt-2">
          <ul className="grid gap-1 text-sm">
            {meal.ingredients.map((ing) => {
              const product = PRODUCTS_BY_ID.get(ing.productId)
              return (
                <li key={ing.productId} className="flex justify-between gap-3">
                  <span>{product?.name ?? ing.productId}</span>
                  <span className="shrink-0 text-[var(--color-text-dim)]">
                    {product ? formatAmount(ing.grams, product) : `${ing.grams} g`}
                  </span>
                </li>
              )
            })}
          </ul>
          {recipe && (
            <ol className="mt-3 grid gap-1 text-sm text-[var(--color-text-dim)]">
              {recipe.steps.map((step, index) => (
                <li key={step}>
                  {index + 1}. {step}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  )
}
