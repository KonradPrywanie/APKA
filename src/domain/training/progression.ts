import type { MovementPattern, PlannedSet, SetLog } from '../types'

export type ProgressionVerdict = 'advance' | 'hold' | 'regress'

export interface ProgressionResult {
  verdict: ProgressionVerdict
  /** Sugerowany ciężar na kolejną sesję. Null dla masy własnej lub braku danych. */
  suggestedWeightKg: number | null
  reason: string
}

/** Najmniejszy praktyczny skok obciążenia (para talerzy 1,25 kg). */
export const WEIGHT_STEP_KG = 2.5
/** Powyżej tego RPE serie były zbyt ciężkie, żeby dokładać obciążenie. */
export const RPE_CEILING_FOR_ADVANCE = 8
/** Niedobór powtórzeń, przy którym cofamy obciążenie. */
const REGRESS_REP_SHORTFALL = 2
/** Dolne partie znoszą większe skoki procentowe. */
const LOWER_BODY_PATTERNS: readonly MovementPattern[] = ['squat', 'hinge']
const LOWER_BODY_INCREMENT_PCT = 0.05
const REGRESS_PCT = 0.9

export interface ProgressionInput {
  planned: readonly PlannedSet[]
  logged: readonly SetLog[]
  pattern: MovementPattern
}

/**
 * Decyzja o obciążeniu na kolejny tydzień — z DANYCH, nie z kalendarza.
 *
 * To najważniejsza różnica między generatorem planów a trenerem. Pierwotna
 * wizja podnosiła obciążenie co tydzień z góry, niezależnie od tego, czy
 * poprzedni tydzień został wykonany. Taki plan po miesiącu rozjeżdża się
 * z rzeczywistością: albo jest za lekki, albo niewykonalny.
 *
 * Reguła: wszystkie zaplanowane serie wykonane w zakresie powtórzeń przy
 * RPE ≤ 8 → dokładamy. Cokolwiek mniej → powtarzamy tydzień. Wyraźny
 * niedobór powtórzeń → cofamy obciążenie.
 */
export function evaluateProgression(input: ProgressionInput): ProgressionResult {
  const { planned, logged, pattern } = input

  if (logged.length === 0) {
    return { verdict: 'hold', suggestedWeightKg: null, reason: 'Brak zalogowanych serii.' }
  }

  const maxWeight = maxLoggedWeight(logged)
  const rpes = logged.map((s) => s.rpe).filter((r): r is number => typeof r === 'number')
  const avgRpe = rpes.length > 0 ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null

  const targetRepsFor = (index: number): number =>
    planned[index]?.reps ?? planned.at(-1)?.reps ?? 0

  const shortfall = logged.some((set, i) => set.reps < targetRepsFor(i) - REGRESS_REP_SHORTFALL)
  if (shortfall) {
    return {
      verdict: 'regress',
      suggestedWeightKg: maxWeight === null ? null : roundToStep(maxWeight * REGRESS_PCT),
      reason: 'Powtórzenia wyraźnie poniżej planu — obciążenie było za duże.',
    }
  }

  const allSetsDone = logged.length >= planned.length
  const repsMet = logged.every((set, i) => set.reps >= targetRepsFor(i))

  if (!allSetsDone) {
    return {
      verdict: 'hold',
      suggestedWeightKg: maxWeight,
      reason: `Wykonano ${logged.length} z ${planned.length} serii — powtórz ten tydzień.`,
    }
  }

  if (!repsMet) {
    return {
      verdict: 'hold',
      suggestedWeightKg: maxWeight,
      reason: 'Nie wszystkie serie w docelowym zakresie powtórzeń.',
    }
  }

  if (avgRpe !== null && avgRpe > RPE_CEILING_FOR_ADVANCE) {
    return {
      verdict: 'hold',
      suggestedWeightKg: maxWeight,
      reason: `Średnie RPE ${round1(avgRpe)} — plan wykonany, ale zbyt dużym kosztem.`,
    }
  }

  if (maxWeight === null) {
    return {
      verdict: 'advance',
      suggestedWeightKg: null,
      reason: 'Plan wykonany. Ćwiczenie z masą własną — dodaj powtórzenia lub utrudnij wariant.',
    }
  }

  const increment = LOWER_BODY_PATTERNS.includes(pattern)
    ? Math.max(WEIGHT_STEP_KG, roundToStep(maxWeight * LOWER_BODY_INCREMENT_PCT))
    : WEIGHT_STEP_KG

  return {
    verdict: 'advance',
    suggestedWeightKg: roundToStep(maxWeight + increment),
    reason:
      avgRpe === null
        ? `Plan wykonany w pełni — dokładamy ${increment} kg.`
        : `Plan wykonany przy RPE ${round1(avgRpe)} — dokładamy ${increment} kg.`,
  }
}

/**
 * Nakłada wynik progresji na serie kolejnego tygodnia.
 *
 * Przy `advance` z masą własną (brak sugerowanego ciężaru) dokładamy jedno
 * powtórzenie — inaczej postęp nie miałby gdzie się zapisać.
 */
export function applyProgression(
  nextPlanned: readonly PlannedSet[],
  result: ProgressionResult,
): PlannedSet[] {
  return nextPlanned.map((set) => {
    if (result.suggestedWeightKg !== null) {
      return { ...set, weightKg: result.suggestedWeightKg }
    }
    if (result.verdict === 'advance') {
      return { ...set, reps: set.reps + 1 }
    }
    return { ...set }
  })
}

/** Objętość treningowa: suma ciężar × powtórzenia. Podstawa statystyk. */
export function trainingVolumeKg(logged: readonly SetLog[]): number {
  return Math.round(
    logged.reduce((total, set) => total + (set.weightKg ?? 0) * set.reps, 0),
  )
}

function maxLoggedWeight(logged: readonly SetLog[]): number | null {
  const weights = logged
    .map((s) => s.weightKg)
    .filter((w): w is number => typeof w === 'number' && w > 0)
  return weights.length > 0 ? Math.max(...weights) : null
}

/** Zaokrąglenie do najmniejszego praktycznego skoku obciążenia. */
export function roundToWeightStep(weightKg: number): number {
  return Math.round(weightKg / WEIGHT_STEP_KG) * WEIGHT_STEP_KG
}

const roundToStep = roundToWeightStep

function round1(n: number): number {
  return Math.round(n * 10) / 10
}
