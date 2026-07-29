import type {
  Exercise,
  Experience,
  PlannedExercise,
  PlannedSet,
  SessionFocus,
  StrengthPayload,
} from '../types'
import type { PatternSpec } from './exercises'
import type { WeekLoad } from './mesocycle'
import { roundToWeightStep } from './progression'

/** O ile obniżamy obciążenie w tygodniu deloadu. */
const DELOAD_LOAD_FACTOR = 0.9

/**
 * Szablony sesji.
 *
 * Układamy sesje wokół wzorców ruchowych, nie wokół mięśni — dzięki temu
 * podmiana ćwiczenia przy kontuzji jest podmianą w obrębie wzorca i nie
 * wywraca struktury treningu. `squat` dwa razy w dniu nóg to celowe:
 * drugi raz dobierze się inne ćwiczenie (np. jednonóż).
 *
 * Wyjątkiem jest `isolation`, gdzie wzorzec nie wystarcza: obejmuje zarówno
 * biceps, jak i triceps. Bez zawężenia do grup mięśniowych w sesji „push"
 * wylądowałoby uginanie ramion, a w „pull" wznosy bokiem.
 */
export const FOCUS_PATTERNS: Record<SessionFocus, PatternSpec[]> = {
  full: ['squat', 'hinge', 'horizontalPush', 'horizontalPull', 'core'],
  upper: ['horizontalPush', 'verticalPull', 'verticalPush', 'horizontalPull', 'core'],
  lower: ['squat', 'hinge', 'squat', 'core'],
  push: [
    'horizontalPush',
    'verticalPush',
    { pattern: 'isolation', muscles: ['triceps', 'shoulders', 'chest'] },
    'core',
  ],
  pull: [
    'verticalPull',
    'horizontalPull',
    { pattern: 'isolation', muscles: ['biceps', 'back'] },
    'core',
  ],
  legs: ['squat', 'hinge', 'squat', { pattern: 'isolation', muscles: ['calves'] }, 'core'],
  /**
   * Sesja biodrowo-pośladkowa: dwa wzorce zawiasu biodrowego, jeden przysiadowy
   * i izolacja pośladków. To nie „inne ćwiczenia dla kobiet" — to inny rozkład
   * objętości między tymi samymi wzorcami ruchowymi.
   */
  glutes: [
    'hinge',
    'squat',
    'hinge',
    { pattern: 'isolation', muscles: ['glutes'] },
    'core',
  ],
}

export interface SetScheme {
  sets: number
  reps: number
  restSec: number
  rpe: number
}

/**
 * Schematy bazowe. Początkujący dostaje więcej powtórzeń przy niższym RPE —
 * na tym etapie limitem jest technika, nie siła.
 */
export const SCHEMES: Record<Experience, SetScheme> = {
  beginner: { sets: 3, reps: 10, restSec: 90, rpe: 7 },
  intermediate: { sets: 4, reps: 8, restSec: 120, rpe: 8 },
  advanced: { sets: 4, reps: 6, restSec: 150, rpe: 8.5 },
}

/** Rozgrzewka doliczana do szacowanego czasu sesji. */
const WARMUP_MINUTES = 8
/** Sekundy na powtórzenie — do szacowania czasu pracy. */
const SECONDS_PER_REP = 3
const MIN_EXERCISES = 3
const MIN_SETS = 2
const MAX_SETS = 6

/**
 * Buduje sesję siłową na konkretny tydzień.
 *
 * Objętość (liczba serii) idzie z `volumeFactor`, intensywność z RPE.
 *
 * Ciężar: bez historii zostaje `null` — na etapie generowania pierwszego planu
 * nie znamy siły użytkownika. Gdy `knownLoads` zawiera dorobek z logu, sadzamy
 * go jako punkt startowy. Ten sam ciężar trafia do WSZYSTKICH tygodni: plan nie
 * zgaduje, o ile użytkownik urośnie — kolejne tygodnie podniesie progresja
 * z faktycznie zalogowanych serii. Wyjątkiem jest deload, gdzie obniżamy
 * obciążenie, bo to sens tego tygodnia.
 *
 * Sesja jest docinana do budżetu czasowego: najpierw wypadają ostatnie
 * ćwiczenia, potem redukujemy serie. Plan, którego nie da się zmieścić
 * w 45 minutach, nie zostanie wykonany.
 */
export function strengthSession(
  focus: SessionFocus,
  exercises: readonly Exercise[],
  load: WeekLoad,
  experience: Experience,
  sessionMinutes: number,
  knownLoads?: ReadonlyMap<string, number>,
): StrengthPayload {
  const scheme = SCHEMES[experience]
  const sets = clamp(Math.round(scheme.sets * load.volumeFactor), MIN_SETS, MAX_SETS)
  const targetRpe = clamp(round1(scheme.rpe + (load.intensityFactor - 1) * 6), 5, 9.5)

  const seedFor = (exerciseId: string): number | null => {
    const base = knownLoads?.get(exerciseId)
    if (base === undefined || base <= 0) return null
    return load.phase === 'deload' ? roundToWeightStep(base * DELOAD_LOAD_FACTOR) : base
  }

  let planned = exercises.map((exercise) =>
    buildExercise(exercise, sets, scheme, targetRpe, seedFor(exercise.id)),
  )

  // Docinanie do budżetu: najpierw liczba ćwiczeń…
  while (planned.length > MIN_EXERCISES && estimateMinutes(planned) > sessionMinutes) {
    planned = planned.slice(0, -1)
  }
  // …potem liczba serii.
  let currentSets = sets
  while (currentSets > MIN_SETS && estimateMinutes(planned) > sessionMinutes) {
    currentSets--
    planned = exercises
      .slice(0, planned.length)
      .map((exercise) => buildExercise(exercise, currentSets, scheme, targetRpe, seedFor(exercise.id)))
  }

  return {
    kind: 'strength',
    focus,
    exercises: planned,
    estimatedMinutes: Math.round(estimateMinutes(planned)),
  }
}

export function estimateMinutes(exercises: readonly PlannedExercise[]): number {
  const working = exercises.reduce((total, exercise) => {
    const perSet = exercise.sets[0]
    const reps = perSet?.reps ?? 8
    return total + exercise.sets.length * (reps * SECONDS_PER_REP + exercise.restSec)
  }, 0)
  return WARMUP_MINUTES + working / 60
}

function buildExercise(
  exercise: Exercise,
  sets: number,
  scheme: SetScheme,
  targetRpe: number,
  weightKg: number | null,
): PlannedExercise {
  const set: PlannedSet = { reps: scheme.reps, weightKg, targetRpe }
  return {
    exerciseId: exercise.id,
    sets: Array.from({ length: sets }, () => ({ ...set })),
    restSec: scheme.restSec,
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}
