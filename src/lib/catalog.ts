import { RECIPES, RECIPES_BY_ID } from '@/data/recipes'
import {
  WARMUP,
  WORKOUTS,
  WORKOUT_A,
  WORKOUT_B,
  WORKOUT_EXERCISES_BY_ID,
  TEMPO_LEGEND,
} from '@/data/workouts'
import { normalize } from '@/domain/text'
import type { DietCatalog } from '@/domain/diet/solver'
import type { Recipe, Workout, WorkoutExercise, WorkoutSlot } from '@/domain/types'

/**
 * Jedyne miejsce, które spina dane statyczne z silnikami.
 *
 * Silniki w `domain/` przyjmują katalog jako parametr i celowo nie importują
 * `data/` — dzięki temu da się je testować na wstrzykniętych zestawach
 * i podmienić bazę bez dotykania logiki. Ten plik jest tą jedną granicą,
 * w której wiązanie następuje.
 *
 * Oba katalogi — przepisy i treningi — są GENEROWANE z arkuszy w `data-source/`
 * przez `scripts/import/import_workbooks.py`.
 */

/**
 * Składniki wykluczone na poziomie KATALOGU, nie profilu.
 *
 * Rozróżnienie jest istotne i nieprzypadkowe. Wykluczenia w profilu
 * (`diet.dislikedTags`) są danymi użytkownika: zmiana presetu nie dotknie
 * profilu już zapisanego w przeglądarce, a te dwie reguły mają obowiązywać
 * od zaraz i na stałe:
 *
 *  - **kalafior** — nie ma go w arkuszu, ale dopisanie przepisu z kalafiorem
 *    wpuściłoby go do jadłospisu. Filtr działa po nazwie przepisu i nazwach
 *    składników.
 *  - **kasze inne niż PĘCZAK** — gryczana, jaglana, jęczmienna, kuskus, bulgur,
 *    manna. Ryż i makaron NIE są wykluczone: zakaz dotyczy kasz, a z nich
 *    w użyciu ma być wyłącznie pęczak (arkusz ma osiem takich przepisów).
 *
 * Filtrujemy przepisy, nie składniki: solver operuje przepisami, a przepis
 * z wykluczonym składnikiem jest bezużyteczny jako całość.
 */
export const BANNED_INGREDIENT_TERMS: readonly string[] = [
  'kalafior',
  'gryczan',
  'jaglan',
  'jeczmienn',
  'kuskus',
  'bulgur',
  'kasza manna',
]

/**
 * Jedyna dozwolona kasza.
 *
 * Reguła jest ODWRÓCONA: składnik, którego nazwa zawiera „kasza", przechodzi
 * tylko wtedy, gdy jest to pęczak. Lista nazw zawsze będzie niepełna (owsiana,
 * kukurydziana, manna), a tak każda nowa kasza w arkuszu jest zabroniona
 * domyślnie, dopóki ktoś świadomie nie dopisze wyjątku.
 */
export const GROATS_TERM = 'kasza'
export const ALLOWED_GROATS_TERM = 'peczak'

/** Czy przepis przechodzi filtr katalogu. Eksportowane pod test. */
export function passesCatalogBan(
  recipe: Recipe,
  bannedTerms: readonly string[] = BANNED_INGREDIENT_TERMS,
): boolean {
  const texts = [normalize(recipe.name), ...recipe.ingredients.map((ing) => normalize(ing.name))]

  const forbiddenGroats = texts.some(
    (text) => text.includes(GROATS_TERM) && !text.includes(ALLOWED_GROATS_TERM),
  )
  if (forbiddenGroats) return false

  const terms = bannedTerms.map(normalize).filter(Boolean)
  return !terms.some((term) => texts.some((text) => text.includes(term)))
}

const ALLOWED_RECIPES: readonly Recipe[] = RECIPES.filter((recipe) => passesCatalogBan(recipe))

export const DIET_CATALOG: DietCatalog = { recipes: ALLOWED_RECIPES }

export { RECIPES, RECIPES_BY_ID, WARMUP, WORKOUTS, WORKOUT_A, WORKOUT_B, TEMPO_LEGEND }
export { WORKOUT_EXERCISES_BY_ID }

export function recipeName(recipeId: string): string {
  return RECIPES_BY_ID.get(recipeId)?.name ?? recipeId
}

export function exerciseName(exerciseId: string): string {
  return WORKOUT_EXERCISES_BY_ID.get(exerciseId)?.name ?? exerciseId
}

export function workoutById(id: Workout['id']): Workout | undefined {
  return WORKOUTS.find((workout) => workout.id === id)
}

/**
 * Do którego miejsca w treningu należy ćwiczenie.
 *
 * Potrzebne przy podmianie na alternatywę: log i plan pamiętają identyfikator
 * ćwiczenia, a z niego trzeba wrócić do slotu, żeby pokazać pozostałe warianty.
 */
export interface ExercisePlacement {
  workout: Workout
  slot: WorkoutSlot
  exercise: WorkoutExercise
}

const PLACEMENTS: ReadonlyMap<string, ExercisePlacement> = new Map(
  WORKOUTS.flatMap((workout) =>
    workout.slots.flatMap((slot) =>
      [slot.main, ...slot.alternatives].map(
        (exercise) => [exercise.id, { workout, slot, exercise }] as const,
      ),
    ),
  ),
)

export function exercisePlacement(exerciseId: string): ExercisePlacement | undefined {
  return PLACEMENTS.get(exerciseId)
}
