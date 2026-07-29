import { PRODUCTS, PRODUCTS_BY_ID } from '@/data/products'
import { RECIPES, RECIPES_BY_ID } from '@/data/recipes'
import { EXERCISES, EXERCISES_BY_ID } from '@/data/exercises'
import { normalize } from '@/domain/diet/eligibility'
import type { DietCatalog } from '@/domain/diet/solver'
import type { Product, Recipe } from '@/domain/types'

/**
 * Jedyne miejsce, które spina dane statyczne z silnikami.
 *
 * Silniki w `domain/` przyjmują katalog jako parametr i celowo nie importują
 * `data/` — dzięki temu da się je testować na wstrzykniętych zestawach
 * i podmienić bazę produktów bez dotykania logiki. Ten plik jest tą jedną
 * granicą, w której wiązanie następuje.
 */

/**
 * Składniki wykluczone na poziomie KATALOGU, nie profilu.
 *
 * Rozróżnienie jest istotne i nieprzypadkowe. Wykluczenia w profilu
 * (`diet.dislikedTags`, `diet.excludedProductIds`) są danymi użytkownika:
 * zmiana presetu nie dotknie profilu już zapisanego w przeglądarce, a te dwie
 * reguły mają obowiązywać od zaraz i na stałe:
 *
 *  - **kalafior** — nie ma go dziś w bazie, ale dopisanie produktu przez
 *    nieuwagę wpuściłoby go do jadłospisu. Filtr działa po nazwie i tagach,
 *    więc łapie też „kalafior pieczony" i „zupa kalafiorowa".
 *  - **kasze inne niż gryczana** — pęczak, jaglana, jęczmienna, kuskus,
 *    bulgur, manna. Ryż i makaron NIE są tu wykluczone: zakaz dotyczy kasz,
 *    a z nich w użyciu ma być wyłącznie gryczana.
 *
 * Filtrujemy przepisy, nie produkty: solver operuje przepisami, a przepis
 * z wykluczonym składnikiem jest bezużyteczny jako całość. Terminy przechodzą
 * przez `normalize`, więc „peczak" łapie „pęczak", a dopisanie kolejnego
 * wykluczenia to jedna pozycja na tej liście.
 */
export const BANNED_INGREDIENT_TERMS: readonly string[] = [
  'kalafior',
  'peczak',
  'jaglana',
  'jeczmienna',
  'kuskus',
  'bulgur',
  'kasza manna',
]

/** Czy przepis przechodzi filtr katalogu. Eksportowane pod test. */
export function passesCatalogBan(
  recipe: Recipe,
  products: ReadonlyMap<string, Product>,
  bannedTerms: readonly string[] = BANNED_INGREDIENT_TERMS,
): boolean {
  const terms = bannedTerms.map(normalize).filter(Boolean)
  if (terms.length === 0) return true

  const haystack = [
    normalize(recipe.name),
    ...recipe.tags.map(normalize),
    ...recipe.ingredients.flatMap((ing) => {
      const product = products.get(ing.productId)
      return product ? [normalize(product.name), ...product.tags.map(normalize)] : []
    }),
  ]

  return !terms.some((term) => haystack.some((text) => text.includes(term)))
}

const ALLOWED_RECIPES: readonly Recipe[] = RECIPES.filter((recipe) =>
  passesCatalogBan(recipe, PRODUCTS_BY_ID),
)

export const DIET_CATALOG: DietCatalog = {
  recipes: ALLOWED_RECIPES,
  products: PRODUCTS_BY_ID,
}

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
