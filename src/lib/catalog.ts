import { PRODUCTS, PRODUCTS_BY_ID } from '@/data/products'
import { RECIPES, RECIPES_BY_ID } from '@/data/recipes'
import { EXERCISES, EXERCISES_BY_ID } from '@/data/exercises'
import type { DietCatalog } from '@/domain/diet/solver'

/**
 * Jedyne miejsce, które spina dane statyczne z silnikami.
 *
 * Silniki w `domain/` przyjmują katalog jako parametr i celowo nie importują
 * `data/` — dzięki temu da się je testować na wstrzykniętych zestawach
 * i podmienić bazę produktów bez dotykania logiki. Ten plik jest tą jedną
 * granicą, w której wiązanie następuje.
 */
export const DIET_CATALOG: DietCatalog = { recipes: RECIPES, products: PRODUCTS_BY_ID }

export const EXERCISE_CATALOG = EXERCISES

export { PRODUCTS, PRODUCTS_BY_ID, RECIPES, RECIPES_BY_ID, EXERCISES, EXERCISES_BY_ID }

export function productName(productId: string): string {
  return PRODUCTS_BY_ID.get(productId)?.name ?? productId
}

export function recipeName(recipeId: string): string {
  return RECIPES_BY_ID.get(recipeId)?.name ?? recipeId
}

export function exerciseName(exerciseId: string): string {
  return EXERCISES_BY_ID.get(exerciseId)?.name ?? exerciseId
}
