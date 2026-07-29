import type { Exercise, Experience, MovementPattern, MuscleGroup, Profile } from '../types'
import { shuffled } from '../rng'

/**
 * Pozycja w szablonie sesji.
 *
 * Sam wzorzec ruchowy czasem nie wystarcza. `isolation` obejmuje i biceps,
 * i triceps — bez zawężenia do grup mięśniowych w sesji „push" wylądowałoby
 * uginanie ramion, a w „pull" wznosy bokiem. Stąd opcjonalny filtr `muscles`.
 */
export interface PatternSlot {
  pattern: MovementPattern
  /** Zawęża wybór do ćwiczeń angażujących którąkolwiek z tych grup. */
  muscles?: MuscleGroup[]
}

export type PatternSpec = MovementPattern | PatternSlot

function toSlot(spec: PatternSpec): PatternSlot {
  return typeof spec === 'string' ? { pattern: spec } : spec
}

function matchesSlot(exercise: Exercise, slot: PatternSlot): boolean {
  if (exercise.pattern !== slot.pattern) return false
  if (!slot.muscles || slot.muscles.length === 0) return true
  const engaged = [...exercise.primary, ...(exercise.secondary ?? [])]
  return slot.muscles.some((muscle) => engaged.includes(muscle))
}

const EXPERIENCE_RANK: Record<Experience, number> = {
  beginner: 0,
  intermediate: 1,
  advanced: 2,
}

/**
 * Czy ćwiczenie wolno umieścić w planie tego użytkownika.
 *
 * Kontuzje są filtrem TWARDYM, nie preferencją. Ćwiczenie z przeciwwskazaniem
 * pokrywającym się ze zgłoszoną kontuzją nie może wejść do planu w żadnych
 * okolicznościach — dlatego to funkcja logiczna, a nie waga w rankingu.
 */
export function isExerciseAvailable(exercise: Exercise, profile: Profile): boolean {
  const hasEquipment = exercise.equipment.some((e) => profile.equipment.includes(e))
  if (!hasEquipment) return false

  const blocked = exercise.contraindications.some((c) => profile.injuries.includes(c))
  if (blocked) return false

  return EXPERIENCE_RANK[profile.experience] >= EXPERIENCE_RANK[exercise.minExperience]
}

export function availableExercises(
  exercises: readonly Exercise[],
  profile: Profile,
): Exercise[] {
  return exercises.filter((e) => isExerciseAvailable(e, profile))
}

/**
 * Dobiera po jednym ćwiczeniu na każdy wzorzec ruchowy.
 *
 * Ten sam wzorzec może pojawić się w szablonie dwa razy (np. `squat` dwa razy
 * w dniu nóg) — wtedy drugi raz wybieramy inne ćwiczenie, jeśli jest z czego.
 * Wzorce bez dostępnego ćwiczenia po prostu wypadają: lepiej krótsza sesja
 * niż ćwiczenie, które boli.
 */
export function selectForPatterns(
  pool: readonly Exercise[],
  specs: readonly PatternSpec[],
  rng: () => number,
): Exercise[] {
  const used = new Set<string>()
  const out: Exercise[] = []

  for (const spec of specs) {
    const slot = toSlot(spec)
    const candidates = shuffled(
      pool.filter((e) => matchesSlot(e, slot) && !used.has(e.id)),
      rng,
    )
    const pick = candidates[0]
    if (!pick) continue
    used.add(pick.id)
    out.push(pick)
  }

  return out
}

/** Czy sesja obciąża nogi — wejście do reguły kolizji z bieganiem. */
export function isLegHeavy(exercises: readonly Exercise[]): boolean {
  return exercises.some((e) => e.pattern === 'squat' || e.pattern === 'hinge')
}
