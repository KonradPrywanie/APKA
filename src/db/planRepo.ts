import type {
  IsoDate,
  MovementPattern,
  PlannedSession,
  Profile,
  StrengthPayload,
  TrainingPlan,
  Uuid,
} from '@/domain/types'
import {
  generatePlan,
  planTimeline,
  type PlanTimeline,
} from '@/domain/training/planGenerator'
import {
  achievedCardio,
  latestWorkingLoads,
  toWeightMap,
  type AchievedCardio,
} from '@/domain/training/history'
import { MissingPlanInputsError, missingPlanInputs } from '@/domain/training/planInputs'
import { applyProgression, evaluateProgression } from '@/domain/training/progression'
import { BLOCK_LENGTH_WEEKS } from '@/domain/training/mesocycle'
import { diffDays, startOfWeek, weekOrderIndex } from '@/domain/dates'
import { EXERCISES_BY_ID, EXERCISE_CATALOG } from '@/lib/catalog'
import { alive, db, newId, stamp } from './db'

/**
 * Repozytorium planu treningowego.
 *
 * Trzyma się zasady rozdzielenia planu od logu: regeneracja archiwizuje
 * poprzedni plan (soft), nigdy nie dotyka `sessionLogs` ani `setLogs`.
 * Dzięki temu historia przeżywa każdą zmianę profilu.
 */

export interface GeneratedPlanResult {
  plan: TrainingPlan
  sessionCount: number
  warnings: string[]
  /** Ile ćwiczeń dostało ciężar przeniesiony z historii. */
  carriedLoadCount: number
  /** Przesunięcie rytmu bloków, żeby nie cofać użytkownika do akumulacji. */
  blockOffsetWeeks: number
  /**
   * Punkt wyjścia w cardio podniesiony przez odbyte sesje — puste pola znaczą
   * „log nie pobił deklaracji z profilu", nie „brak danych".
   */
  cardioFromLogs: AchievedCardio
}

export interface GeneratePlanOptions {
  weeks?: number
  seed?: string
  /** Wyłącza przenoszenie ciężarów — do testów i świadomego startu od zera. */
  carryLoads?: boolean
  /** Wyłącza zachowanie pozycji w mezocyklu. */
  preserveBlockPosition?: boolean
}

export const planRepo = {
  async active(): Promise<TrainingPlan | undefined> {
    const rows = alive(await db.trainingPlans.toArray())
    return rows
      .filter((p) => p.status === 'active')
      .sort((a, b) => b.version - a.version)[0]
  },

  /**
   * Generuje plan i zapisuje go w jednej transakcji.
   *
   * Poprzedni plan jest archiwizowany, nie usuwany — jego sesje pozostają
   * powiązane z zalogowanymi treningami przez `plannedSessionId`.
   *
   * Trzy rzeczy dzieją się tu automatycznie, żeby żaden wywołujący nie mógł
   * ich pominąć: przeniesienie osiągniętych ciężarów z logu, podniesienie
   * punktu wyjścia w cardio z odbytych sesji i zachowanie pozycji w mezocyklu.
   * Bez pierwszych dwóch odnowienie planu cofa dorobek treningowy, bez
   * trzeciego kolejny dwutygodniowy plan zawsze startowałby od pierwszego
   * tygodnia akumulacji, a deload nie wypadłby nigdy.
   *
   * Odmawia, gdy w profilu brakuje punktu wyjścia dla zgłoszonego cardio —
   * plan zbudowany na presecie wygląda wiarygodnie i dotyczy kogoś innego.
   */
  async generateAndSave(
    profile: Profile,
    startDate: IsoDate,
    options: GeneratePlanOptions = {},
  ): Promise<GeneratedPlanResult> {
    const gaps = missingPlanInputs(profile)
    if (gaps.length > 0) throw new MissingPlanInputsError(gaps)

    const previous = await planRepo.active()

    const knownLoads =
      options.carryLoads === false ? new Map<string, number>() : await planRepo.achievedLoads()

    const cardioFromLogs =
      options.carryLoads === false ? {} : await planRepo.achievedCardio(profile, startDate)

    const blockOffsetWeeks =
      options.preserveBlockPosition === false || !previous
        ? 0
        : blockOffsetFor(previous, startDate)

    const draft = generatePlan({
      // Plan liczy dystanse i tempo z formy AKTUALNEJ, czyli z logu, gdy ten
      // pobił deklarację z profilu. Snapshot planu zapisze te same wartości,
      // więc plan pozostaje odtwarzalny.
      profile: withCardioBaselines(profile, cardioFromLogs),
      startDate,
      exercises: EXERCISE_CATALOG,
      knownLoads,
      blockOffsetWeeks,
      ...(options.weeks === undefined ? {} : { weeks: options.weeks }),
      ...(options.seed === undefined ? {} : { seed: options.seed }),
    })

    const now = stamp()
    const planId = newId()

    const plan: TrainingPlan = {
      id: planId,
      startDate: draft.startDate,
      weeks: draft.weeks,
      profileSnapshot: draft.profileSnapshot,
      version: (previous?.version ?? 0) + 1,
      status: 'active',
      blockOffsetWeeks,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }

    const sessions: PlannedSession[] = draft.sessions.map((s) => ({
      id: newId(),
      planId,
      weekIndex: s.weekIndex,
      dayOfWeek: s.dayOfWeek,
      date: s.date,
      type: s.type,
      phase: s.phase,
      payload: s.payload,
      updatedAt: now,
      deletedAt: null,
    }))

    await db.transaction('rw', db.trainingPlans, db.plannedSessions, async () => {
      if (previous) {
        await db.trainingPlans.put({ ...previous, status: 'archived', updatedAt: now })
      }
      await db.trainingPlans.add(plan)
      await db.plannedSessions.bulkAdd(sessions)
    })

    return {
      plan,
      sessionCount: sessions.length,
      warnings: draft.warnings,
      carriedLoadCount: knownLoads.size,
      blockOffsetWeeks,
      cardioFromLogs,
    }
  },

  /** Aktualne ciężary robocze z logu treningowego, per `exerciseId`. */
  async achievedLoads(): Promise<Map<string, number>> {
    const logs = alive(await db.sessionLogs.toArray())
    const sets = alive(await db.setLogs.toArray())
    return toWeightMap(latestWorkingLoads(logs, sets))
  },

  /** Punkt wyjścia w cardio podniesiony przez odbyte sesje. */
  async achievedCardio(profile: Profile, today: IsoDate): Promise<AchievedCardio> {
    const logs = alive(await db.sessionLogs.toArray())
    const cardio = alive(await db.cardioLogs.toArray())
    return achievedCardio(logs, cardio, today, {
      run: profile.runBaseline,
      swim: profile.swimBaseline,
    })
  },

  /** Kalendarz aktywnego planu na podaną datę. Null, gdy planu nie ma. */
  async timeline(today: IsoDate): Promise<PlanTimeline | null> {
    const plan = await planRepo.active()
    if (!plan) return null
    return planTimeline(plan.startDate, plan.weeks, today)
  },

  async sessionsOnDate(date: IsoDate): Promise<PlannedSession[]> {
    const rows = alive(await db.plannedSessions.where('date').equals(date).toArray())
    const active = await planRepo.active()
    return active ? rows.filter((s) => s.planId === active.id) : rows
  },

  async sessionsForWeek(planId: Uuid, weekIndex: number): Promise<PlannedSession[]> {
    const rows = alive(
      await db.plannedSessions.where('[planId+weekIndex]').equals([planId, weekIndex]).toArray(),
    )
    // Sortowanie po `dayOfWeek` postawiłoby poniedziałek przed sobotą, czyli
    // w kolejności innego tygodnia. Liczy się pozycja w tygodniu aplikacji.
    return rows.sort((a, b) => weekOrderIndex(a.dayOfWeek) - weekOrderIndex(b.dayOfWeek))
  },

  async byId(id: Uuid): Promise<PlannedSession | undefined> {
    const row = await db.plannedSessions.get(id)
    return row && !row.deletedAt ? row : undefined
  },

  /** Najbliższa sesja treningowa (bez dni odpoczynku) od podanej daty. */
  async nextSession(fromDate: IsoDate): Promise<PlannedSession | undefined> {
    const active = await planRepo.active()
    if (!active) return undefined
    const rows = alive(await db.plannedSessions.where('planId').equals(active.id).toArray())
    return rows
      .filter((s) => s.type !== 'rest' && diffDays(fromDate, s.date) >= 0)
      .sort((a, b) => a.date.localeCompare(b.date))[0]
  },

  /** Który tydzień planu przypada na daną datę. Null, gdy data jest poza planem. */
  async weekIndexOf(date: IsoDate): Promise<number | null> {
    const rows = await planRepo.sessionsOnDate(date)
    return rows[0]?.weekIndex ?? null
  },

  /**
   * Usuwa zaplanowane sesje jednego tygodnia.
   *
   * Po co: tydzień wyjazdu, choroby albo remontu nie jest tygodniem treningu,
   * a plan pokazujący sesje, których nikt nie zrobi, psuje statystykę
   * realizacji — sesje wyglądałyby na pominięte, choć nigdy nie miały się odbyć.
   *
   * Usuwamy MIĘKKO, jak wszystkie dane użytkownika. To istotne właśnie tutaj:
   * log treningowy wskazuje na `plannedSessionId`, więc twarde usunięcie
   * zerwałoby powiązanie z historią. Zalogowane sesje zostają w liczniku
   * `keptLogged` i NIE są usuwane — trening, który się odbył, nie przestaje
   * być faktem tylko dlatego, że reszta tygodnia wypada.
   */
  async deleteWeek(planId: Uuid, weekIndex: number): Promise<DeleteWeekSummary> {
    const sessions = await planRepo.sessionsForWeek(planId, weekIndex)
    if (sessions.length === 0) return { removed: 0, keptLogged: 0 }

    const loggedSessionIds = new Set(
      alive(await db.sessionLogs.toArray())
        .map((log) => log.plannedSessionId)
        .filter((id): id is Uuid => id !== null),
    )

    const now = stamp()
    const toRemove = sessions.filter((session) => !loggedSessionIds.has(session.id))

    if (toRemove.length > 0) {
      await db.plannedSessions.bulkPut(
        toRemove.map((session) => ({ ...session, deletedAt: now, updatedAt: now })),
      )
    }

    return { removed: toRemove.length, keptLogged: sessions.length - toRemove.length }
  },
}

export interface DeleteWeekSummary {
  /** Sesje usunięte miękko. */
  removed: number
  /** Sesje zachowane, bo są już zalogowane. */
  keptLogged: number
}

export interface ResyncSummary {
  /** Sesje przepisane pod nowe ustawienia. */
  updatedSessions: number
  /** Sesje pominięte, bo już je zalogowano. */
  keptLogged: number
  /** Sesje pominięte, bo są w przeszłości. */
  keptPast: number
  warnings: string[]
}

/**
 * Dopasowuje zaplanowane sesje do zmienionego profilu.
 *
 * Nie tworzy nowej wersji planu — przepisuje zawartość sesji NIEWYKONANYCH
 * od podanej daty w przód, zachowując ich identyfikatory. To istotne: log
 * treningowy wskazuje na `plannedSessionId`, więc podmiana rekordów zerwałaby
 * powiązanie z historią.
 *
 * Nietknięte zostają:
 *  - sesje z datą przed `fromDate` (przeszłość jest przeszłością),
 *  - sesje, do których istnieje wpis w logu — nawet jeśli są w przyszłości.
 *
 * Rytm bloków odtwarzamy z zapisanego `blockOffsetWeeks`, żeby korekta
 * ustawień nie przestawiła deloadu na inny tydzień.
 */
export async function resyncPlan(
  profile: Profile,
  fromDate: IsoDate,
): Promise<ResyncSummary | null> {
  const plan = await planRepo.active()
  if (!plan) return null
  /**
   * Brak punktu wyjścia w cardio zatrzymuje korektę tak samo, jak zatrzymuje
   * generowanie: lepiej zostawić plan sprzed zmiany niż przepisać go na
   * dystansach z presetu. Formularz profilu nie pozwala zapisać takiego stanu,
   * więc to zabezpieczenie na wypadek innej drogi zapisu.
   */
  if (missingPlanInputs(profile).length > 0) return null

  const draft = generatePlan({
    profile: withCardioBaselines(profile, await planRepo.achievedCardio(profile, fromDate)),
    startDate: plan.startDate,
    exercises: EXERCISE_CATALOG,
    weeks: plan.weeks,
    knownLoads: await planRepo.achievedLoads(),
    blockOffsetWeeks: plan.blockOffsetWeeks ?? 0,
    // To samo ziarno, co przy generowaniu — korekta profilu nie ma tasować
    // ćwiczeń, tylko dopasować parametry sesji.
    seed: profile.id,
  })

  const stored = alive(await db.plannedSessions.where('planId').equals(plan.id).toArray())
  const byDate = new Map(stored.map((session) => [session.date, session]))

  const loggedSessionIds = new Set(
    alive(await db.sessionLogs.toArray())
      .map((log) => log.plannedSessionId)
      .filter((id): id is Uuid => id !== null),
  )

  const now = stamp()
  const updates: PlannedSession[] = []
  let keptLogged = 0
  let keptPast = 0

  for (const fresh of draft.sessions) {
    const current = byDate.get(fresh.date)
    if (!current) continue

    if (diffDays(fromDate, fresh.date) < 0) {
      keptPast++
      continue
    }
    if (loggedSessionIds.has(current.id)) {
      keptLogged++
      continue
    }

    updates.push({
      ...current,
      type: fresh.type,
      phase: fresh.phase,
      payload: fresh.payload,
      updatedAt: now,
    })
  }

  if (updates.length > 0) {
    await db.plannedSessions.bulkPut(updates)
  }
  await db.trainingPlans.put({ ...plan, profileSnapshot: profile, updatedAt: now })

  return {
    updatedSessions: updates.length,
    keptLogged,
    keptPast,
    warnings: draft.warnings,
  }
}

/**
 * Profil z punktem wyjścia podniesionym o to, co zostało odbyte.
 *
 * Nadpisujemy tylko te dyscypliny, w których log pobił deklarację — reszta
 * zostaje z profilu. Kopia jest lokalna: w bazie profil pozostaje tym, co
 * podała użytkowniczka, a osiągnięcia mieszkają w logu.
 */
function withCardioBaselines(profile: Profile, achieved: AchievedCardio): Profile {
  if (!achieved.run && !achieved.swim) return profile
  return {
    ...profile,
    ...(achieved.run ? { runBaseline: achieved.run } : {}),
    ...(achieved.swim ? { swimBaseline: achieved.swim } : {}),
  }
}

/**
 * Gdzie w rytmie bloków wypada nowy plan.
 *
 * Rytm liczymy z KALENDARZA, a nie z pozycji w poprzednim planie: ile tygodni
 * minęło od jego początku, plus przesunięcie, z jakim tamten plan startował.
 * Dzięki temu rytm 3 + 1 jest ciągły niezależnie od tego, jak krótkie są
 * kolejne plany i czy odnowienie nastąpiło w trakcie, czy po zakończeniu.
 *
 * Poprzednia wersja czytała `currentWeekIndex` i zwracała zero, gdy plan już
 * się skończył — przy dwutygodniowych planach oznaczało to start od tygodnia
 * akumulacji za każdym razem, czyli deload NIGDY. Pomijała też przesunięcie
 * poprzedniego planu, więc rytm gubił się po drugim odnowieniu w trakcie.
 */
function blockOffsetFor(previous: TrainingPlan, startDate: IsoDate): number {
  const weeksElapsed = Math.floor(
    diffDays(startOfWeek(previous.startDate), startOfWeek(startDate)) / 7,
  )
  if (weeksElapsed < 0) return 0
  return (weeksElapsed + (previous.blockOffsetWeeks ?? 0)) % BLOCK_LENGTH_WEEKS
}

// ────────────────────────────────────── Pętla progresji

export interface ExerciseProgression {
  exerciseId: string
  exerciseName: string
  verdict: 'advance' | 'hold' | 'regress'
  suggestedWeightKg: number | null
  reason: string
}

export interface ProgressionSummary {
  targetWeekIndex: number
  sourceWeekIndex: number
  updatedSessions: number
  entries: ExerciseProgression[]
}

/**
 * Przenosi wnioski z zalogowanego tygodnia na obciążenia tygodnia następnego.
 *
 * To domknięcie pętli, bez którego plan jest tylko wydrukiem: obciążenia
 * na kolejny tydzień wynikają z tego, co faktycznie zostało zrobione,
 * a nie z mnożnika w kalendarzu.
 *
 * Sesje kojarzymy po dniu tygodnia — rozkład jest stały przez cały plan,
 * więc „poniedziałkowa siła" z tygodnia N ma swój odpowiednik w N+1.
 */
export async function applyWeekProgression(
  planId: Uuid,
  targetWeekIndex: number,
): Promise<ProgressionSummary> {
  const sourceWeekIndex = targetWeekIndex - 1
  const empty: ProgressionSummary = {
    targetWeekIndex,
    sourceWeekIndex,
    updatedSessions: 0,
    entries: [],
  }
  if (sourceWeekIndex < 0) return empty

  const [sourceSessions, targetSessions] = await Promise.all([
    planRepo.sessionsForWeek(planId, sourceWeekIndex),
    planRepo.sessionsForWeek(planId, targetWeekIndex),
  ])

  const targetByDay = new Map(targetSessions.map((s) => [s.dayOfWeek, s]))
  const entries: ExerciseProgression[] = []
  const updates: PlannedSession[] = []
  const now = stamp()

  for (const source of sourceSessions) {
    if (source.payload.kind !== 'strength') continue
    const target = targetByDay.get(source.dayOfWeek)
    if (!target || target.payload.kind !== 'strength') continue

    const log = alive(
      await db.sessionLogs.where('plannedSessionId').equals(source.id).toArray(),
    )[0]
    if (!log) continue

    const setLogs = alive(await db.setLogs.where('sessionLogId').equals(log.id).toArray())
    const targetPayload = target.payload as StrengthPayload
    let changed = false

    const nextExercises = targetPayload.exercises.map((targetExercise) => {
      const sourceExercise = (source.payload as StrengthPayload).exercises.find(
        (e) => e.exerciseId === targetExercise.exerciseId,
      )
      if (!sourceExercise) return targetExercise

      const logged = setLogs
        .filter((s) => s.exerciseId === targetExercise.exerciseId)
        .sort((a, b) => a.setIndex - b.setIndex)
      if (logged.length === 0) return targetExercise

      const pattern: MovementPattern =
        EXERCISES_BY_ID.get(targetExercise.exerciseId)?.pattern ?? 'isolation'

      const result = evaluateProgression({
        planned: sourceExercise.sets,
        logged,
        pattern,
      })

      entries.push({
        exerciseId: targetExercise.exerciseId,
        exerciseName: EXERCISES_BY_ID.get(targetExercise.exerciseId)?.name ?? targetExercise.exerciseId,
        verdict: result.verdict,
        suggestedWeightKg: result.suggestedWeightKg,
        reason: result.reason,
      })

      changed = true
      return { ...targetExercise, sets: applyProgression(targetExercise.sets, result) }
    })

    if (changed) {
      updates.push({
        ...target,
        payload: { ...targetPayload, exercises: nextExercises },
        updatedAt: now,
      })
    }
  }

  if (updates.length > 0) {
    await db.plannedSessions.bulkPut(updates)
  }

  return { targetWeekIndex, sourceWeekIndex, updatedSessions: updates.length, entries }
}
