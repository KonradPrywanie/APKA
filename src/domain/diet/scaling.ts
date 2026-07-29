import type { Macros, MealIngredient, MealSlot, Product, Recipe } from '../types'

/** Alias na `MealIngredient` — ta sama struktura, inny kontekst użycia. */
export type ScaledIngredient = MealIngredient

export interface ScaledMeal {
  recipeId: string
  slot: MealSlot
  scale: number
  ingredients: ScaledIngredient[]
  macros: Macros
  prepMinutes: number
}

export const EMPTY_MACROS: Macros = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 }

/**
 * Zaokrągla gramaturę do kroku produktu i nigdy nie zwraca zera.
 *
 * To jedno miejsce decyduje o tym, czy jadłospis wygląda jak jedzenie.
 * Dla produktów dyskretnych `roundToG` równa się masie jednej sztuki,
 * więc ta funkcja gwarantuje całe jajka i całe kromki — nie ma osobnej
 * gałęzi dla „dyskretnych", bo byłaby drugim źródłem prawdy.
 */
export function roundGrams(grams: number, roundToG: number): number {
  if (roundToG <= 0) throw new RangeError('Krok zaokrąglania musi być dodatni')
  const steps = Math.round(grams / roundToG)
  return Math.max(1, steps) * roundToG
}

export function macrosOf(
  ingredients: readonly ScaledIngredient[],
  products: ReadonlyMap<string, Product>,
): Macros {
  let kcal = 0
  let proteinG = 0
  let fatG = 0
  let carbsG = 0

  for (const ing of ingredients) {
    const product = products.get(ing.productId)
    if (!product) continue
    const factor = ing.grams / 100
    kcal += product.kcalPer100g * factor
    proteinG += product.proteinPer100g * factor
    fatG += product.fatPer100g * factor
    carbsG += product.carbsPer100g * factor
  }

  return {
    kcal: Math.round(kcal),
    proteinG: round1(proteinG),
    fatG: round1(fatG),
    carbsG: round1(carbsG),
  }
}

/**
 * Skaluje przepis do zadanego mnożnika porcji.
 *
 * Składniki `scalable: false` (przyprawy) zostają na gramaturze bazowej —
 * podwójna porcja obiadu nie oznacza podwójnej ilości soli.
 *
 * Makro liczymy z gramatur JUŻ ZAOKRĄGLONYCH. To celowe: użytkownik zobaczy
 * „160 g kurczaka", więc kalorie muszą odpowiadać 160 g, a nie 153,7 g.
 */
export function scaleRecipe(
  recipe: Recipe,
  slot: MealSlot,
  scale: number,
  products: ReadonlyMap<string, Product>,
): ScaledMeal {
  const ingredients: ScaledIngredient[] = []

  for (const ing of recipe.ingredients) {
    const product = products.get(ing.productId)
    if (!product) continue

    const raw = ing.scalable ? ing.baseGrams * scale : ing.baseGrams
    const grams = roundGrams(raw, product.roundToG)

    ingredients.push(
      product.discrete && product.gramsPerPiece
        ? { productId: ing.productId, grams, pieces: Math.round(grams / product.gramsPerPiece) }
        : { productId: ing.productId, grams },
    )
  }

  return {
    recipeId: recipe.id,
    slot,
    scale: round2(scale),
    ingredients,
    macros: macrosOf(ingredients, products),
    prepMinutes: recipe.prepMinutes,
  }
}

export function sumMacros(items: readonly { macros: Macros }[]): Macros {
  let kcal = 0
  let proteinG = 0
  let fatG = 0
  let carbsG = 0
  for (const item of items) {
    kcal += item.macros.kcal
    proteinG += item.macros.proteinG
    fatG += item.macros.fatG
    carbsG += item.macros.carbsG
  }
  return { kcal: Math.round(kcal), proteinG: round1(proteinG), fatG: round1(fatG), carbsG: round1(carbsG) }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
