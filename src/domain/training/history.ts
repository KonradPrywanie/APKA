import type { IsoDate, SessionLog, SetLog } from '../types'

/**
 * Odczyt dorobku z logu treningowego.
 *
 * Po co: generator planu ustawia ciężary na `null`, bo na etapie generowania
 * nie zna siły użytkownika. To poprawne przy PIERWSZYM planie i błędne przy
 * każdym następnym — po 12 tygodniach albo po korekcie profilu użytkownik ma
 * już dorobek i cofanie go do odgadywania obciążeń od zera jest stratą.
 *
 * Ta warstwa jest czystą funkcją, żeby dała się przetestować bez bazy.
 */

export interface AchievedLoad {
  exerciseId: string
  /** Najcięższa seria z NAJNOWSZEJ sesji, w której ćwiczenie wystąpiło. */
  weightKg: number
  reps: number
  date: IsoDate
}

/**
 * Aktualny ciężar roboczy per ćwiczenie.
 *
 * Bierzemy najcięższą serię z ostatniej sesji, a nie rekord życiowy: rekord
 * z sprzed pół roku nie jest ciężarem, od którego da się dziś zacząć.
 * Sesje oznaczone jako pominięte i wpisy wycofane (soft delete) są ignorowane —
 * nie odbyły się.
 */
export function latestWorkingLoads(
  logs: readonly SessionLog[],
  sets: readonly SetLog[],
): Map<string, AchievedLoad> {
  const usableLogs = new Map(
    logs.filter((log) => !log.deletedAt && log.status !== 'skipped').map((log) => [log.id, log]),
  )
  const best = new Map<string, AchievedLoad>()

  for (const set of sets) {
    if (set.deletedAt) continue
    if (set.weightKg == null || set.weightKg <= 0) continue

    const log = usableLogs.get(set.sessionLogId)
    if (!log) continue

    const current = best.get(set.exerciseId)
    const fromNewerSession = current === undefined || log.date > current.date
    const heavierInSameSession =
      current !== undefined && log.date === current.date && set.weightKg > current.weightKg

    if (fromNewerSession || heavierInSameSession) {
      best.set(set.exerciseId, {
        exerciseId: set.exerciseId,
        weightKg: set.weightKg,
        reps: set.reps,
        date: log.date,
      })
    }
  }

  return best
}

/** Sam ciężar per ćwiczenie — kontrakt, jakiego oczekuje generator planu. */
export function toWeightMap(loads: ReadonlyMap<string, AchievedLoad>): Map<string, number> {
  return new Map([...loads.values()].map((load) => [load.exerciseId, load.weightKg]))
}
