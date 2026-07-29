import type { DietRestrictions, Product, Recipe } from '../types'

/**
 * Filtr twardych wykluczeń.
 *
 * Alergeny i styl diety NIE są preferencją do zważenia w funkcji kosztu —
 * są warunkiem koniecznym. Przepis albo wolno zaproponować, albo nie.
 * Dlatego ten filtr jest osobno od solvera i działa przed nim.
 */

/** Usuwa polskie znaki diakrytyczne — użytkownik wpisze „brokuly" albo „brokuły". */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('ą', 'a')
    .replaceAll('ć', 'c')
    .replaceAll('ę', 'e')
    .replaceAll('ł', 'l')
    .replaceAll('ń', 'n')
    .replaceAll('ó', 'o')
    .replaceAll('ś', 's')
    .replaceAll('ź', 'z')
    .replaceAll('ż', 'z')
    .trim()
}

export interface IneligibleReason {
  recipeId: string
  reason: 'dietStyle' | 'allergen' | 'excludedProduct' | 'disliked' | 'missingProduct'
  detail: string
}

export function recipeEligibility(
  recipe: Recipe,
  products: ReadonlyMap<string, Product>,
  restrictions: DietRestrictions,
): IneligibleReason | null {
  if (!recipe.dietStyles.includes(restrictions.style)) {
    return { recipeId: recipe.id, reason: 'dietStyle', detail: restrictions.style }
  }

  const disliked = restrictions.dislikedTags.map(normalize).filter(Boolean)
  const allergens = new Set(restrictions.allergens)
  const excluded = new Set(restrictions.excludedProductIds)

  for (const term of disliked) {
    if (recipe.tags.some((tag) => normalize(tag).includes(term))) {
      return { recipeId: recipe.id, reason: 'disliked', detail: term }
    }
  }

  for (const ing of recipe.ingredients) {
    const product = products.get(ing.productId)
    if (!product) {
      return { recipeId: recipe.id, reason: 'missingProduct', detail: ing.productId }
    }
    if (excluded.has(product.id)) {
      return { recipeId: recipe.id, reason: 'excludedProduct', detail: product.id }
    }
    const conflict = product.allergens.find((a) => allergens.has(a))
    if (conflict) {
      return { recipeId: recipe.id, reason: 'allergen', detail: conflict }
    }
    if (!product.dietStyles.includes(restrictions.style)) {
      return { recipeId: recipe.id, reason: 'dietStyle', detail: product.id }
    }
    const productName = normalize(product.name)
    const productTags = product.tags.map(normalize)
    for (const term of disliked) {
      if (productName.includes(term) || productTags.some((tag) => tag.includes(term))) {
        return { recipeId: recipe.id, reason: 'disliked', detail: `${term} (${product.id})` }
      }
    }
  }

  return null
}

export function isRecipeEligible(
  recipe: Recipe,
  products: ReadonlyMap<string, Product>,
  restrictions: DietRestrictions,
): boolean {
  return recipeEligibility(recipe, products, restrictions) === null
}

export function eligibleRecipes(
  recipes: readonly Recipe[],
  products: ReadonlyMap<string, Product>,
  restrictions: DietRestrictions,
): Recipe[] {
  return recipes.filter((r) => isRecipeEligible(r, products, restrictions))
}
