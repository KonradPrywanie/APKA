import type {
  Exercise,
  IsoDate,
  MesocyclePhase,
  Profile,
  SessionFocus,
  SessionPayload,
  SessionType,
  Weekday,
} from '../types'
import { addDays, diffDays, isoWeekday, startOfIsoWeek } from '../dates'
import { rngFromSeed } from '../rng'
import { availableExercises, selectForPatterns } from './exercises'
import { weekLoad } from './mesocycle'
import { runSession, swimSession } from './cardio'
import { FOCUS_PATTERNS, strengthSession } from './strength'
import { MAX_TRAINING_DAYS, weeklySchedule } from './schedule'
import { derivedWeeklySessions } from './sessionTarget'

export const DEFAULT_PLAN_WEEKS = 12
const MIN_PLAN_WEEKS = 4
const MAX_PLAN_WEEKS = 24
/** Poniżej tej liczby ćwiczeń sesja przestaje pokrywać wzorce ruchowe. */
const MIN_EXERCISES_PER_FOCUS = 3

export interface SessionDraft {
  weekIndex: number
  dayOfWeek: Weekday
  date: IsoDate
  type: SessionType
  phase: MesocyclePhase
  payload: SessionPayload
}

export interface PlanDraft {
  startDate: IsoDate
  weeks: number
  profileSnapshot: Profile
  sessions: SessionDraft[]
  /** Do pokazania użytkownikowi — np. że sprzęt nie pokrywa jakiegoś wzorca. */
  warnings: string[]
}

export interface GeneratePlanInput {
  profile: Profile
  startDate: IsoDate
  exercises: readonly Exercise[]
  weeks?: number
  seed?: string
  /**
   * Ciężary osiągnięte w poprzednich planach, per `exerciseId`.
   * Bez nich każda regeneracja cofa użytkownika do odgadywania obciążeń.
   */
  knownLoads?: ReadonlyMap<string, number>
  /**
   * Przesunięcie rytmu bloków — zachowuje pozycję w mezocyklu przy regeneracji
   * w środku cyklu. Patrz `weekLoad`.
   */
  blockOffsetWeeks?: number
}

/**
 * Generuje pełny plan treningowy.
 *
 * Dwie decyzje, które wyglądają jak uproszczenia, a są celowe:
 *
 *  1. **Rozkład tygodnia jest stały przez cały plan.** Progresję da się
 *     śledzić tylko wtedy, gdy te same ćwiczenia wracają w tym samym dniu.
 *     Zmienia się obciążenie, nie struktura.
 *  2. **Ćwiczenia dobieramy raz na ukierunkowanie, nie co tydzień.** Rotacja
 *     ćwiczeń co tydzień uniemożliwia porównanie „czy jestem silniejszy".
 *
 * Tygodnie są wyrównane do tygodni ISO (poniedziałek–niedziela). Sesje
 * wypadające przed `startDate` są pomijane, więc pierwszy tygodień może być
 * częściowy — to lepsze niż plan zaczynający się „w połowie tygodnia"
 * i rozjeżdżający się z kalendarzem na kolejne 12 tygodni.
 */
export function generatePlan(input: GeneratePlanInput): PlanDraft {
  const { profile, startDate } = input
  const warnings: string[] = []

  const weekStart = startOfIsoWeek(startDate)
  const weeks = resolveWeeks(input, weekStart, warnings)

  const rng = rngFromSeed(input.seed ?? `${profile.id}|${startDate}`)
  const pool = availableExercises(input.exercises, profile)

  if (pool.length === 0) {
    warnings.push(
      'Żadne ćwiczenie nie przechodzi filtra sprzętu, kontuzji i poziomu — ' +
        'plan nie będzie zawierał treningów siłowych.',
    )
  }

  const schedule = weeklySchedule(profile)

  /**
   * Reguła „maksymalnie dwa wymagające dni z rzędu" może odebrać sesję, gdy
   * dostępne dni idą jeden po drugim (np. pon–pt przy pięciu treningach).
   * Ograniczenie jest słuszne, ale przemilczenie go nie: użytkowniczka prosi
   * o pięć sesji i musi wiedzieć, że dostała mniej — i dlaczego.
   */
  const plannedSessions = schedule.filter((day) => day.type !== 'rest').length
  const availableCount = new Set(profile.availableDays).size
  const derived = derivedWeeklySessions(profile.activityLevel, profile.experience)
  const requested = Math.min(derived, availableCount, MAX_TRAINING_DAYS)

  /**
   * Obie dyscypliny cardio zgłoszone, ale w tygodniu zmieściła się jedna.
   * Milczenie wyglądałoby jak zignorowanie zaznaczonego sprzętu.
   */
  const hasRun = schedule.some((day) => day.type === 'run')
  const hasSwim = schedule.some((day) => day.type === 'swim')
  const wantsBoth = profile.equipment.includes('running') && profile.equipment.includes('pool')
  if (wantsBoth && hasRun !== hasSwim) {
    const missing = hasSwim ? 'bieganie' : 'pływanie'
    warnings.push(
      `W tygodniu zmieścił się jeden dzień cardio, więc ${missing} nie weszło do planu. ` +
        'Zaznacz więcej dni, w które możesz trenować.',
    )
  }

  if (plannedSessions < requested) {
    warnings.push(
      `Zaplanowano ${plannedSessions} z ${requested} sesji w tygodniu. Wybrane dni ` +
        'następują po sobie, a plan nie stawia trzech wymagających treningów z rzędu — ' +
        'zaznacz dni rozłożone bardziej równomiernie.',
    )
  }

  if (availableCount < derived) {
    warnings.push(
      `Twój poziom aktywności i doświadczenia daje ${derived} sesji w tygodniu, ale ` +
        `zaznaczyłaś ${availableCount} dni. Plan wykorzysta tyle, ile jest.`,
    )
  }

  // Dobór ćwiczeń raz na ukierunkowanie — patrz uwaga w opisie funkcji.
  const focusExercises = new Map<SessionFocus, Exercise[]>()
  for (const day of schedule) {
    if (day.type !== 'strength' || !day.focus || focusExercises.has(day.focus)) continue
    const selected = selectForPatterns(pool, FOCUS_PATTERNS[day.focus], rng)
    focusExercises.set(day.focus, selected)
    if (selected.length < MIN_EXERCISES_PER_FOCUS) {
      warnings.push(
        `Sesja „${day.focus}" ma tylko ${selected.length} ćwiczeń — ` +
          'dostępny sprzęt lub kontuzje nie pokrywają wszystkich wzorców ruchowych.',
      )
    }
  }

  const sessions: SessionDraft[] = []

  for (let weekIndex = 0; weekIndex < weeks; weekIndex++) {
    const load = weekLoad(weekIndex, weeks, profile.goal, input.blockOffsetWeeks ?? 0)

    for (const day of schedule) {
      const date = addDays(weekStart, weekIndex * 7 + (day.dayOfWeek - 1))
      // Pierwszy tygodień planu może być częściowy.
      if (diffDays(startDate, date) < 0) continue

      let payload: SessionPayload
      let type: SessionType = day.type

      if (day.type === 'strength' && day.focus) {
        const exercises = focusExercises.get(day.focus) ?? []
        if (exercises.length === 0) {
          type = 'rest'
          payload = { kind: 'rest', note: 'Brak dostępnych ćwiczeń dla tej sesji' }
        } else {
          payload = strengthSession(
            day.focus,
            exercises,
            load,
            profile.experience,
            profile.sessionMinutes,
            input.knownLoads,
          )
        }
      } else if (day.type === 'run') {
        payload = runSession(
          profile.experience,
          load,
          day.runVariant ?? 'easy',
          profile.runBaseline,
        )
      } else if (day.type === 'swim') {
        payload = swimSession(profile.experience, load, profile.swimBaseline)
      } else {
        payload = { kind: 'rest', note: restNoteFor(load.phase) }
      }

      sessions.push({
        weekIndex,
        dayOfWeek: day.dayOfWeek,
        date,
        type,
        phase: load.phase,
        payload,
      })
    }
  }

  return { startDate, weeks, profileSnapshot: profile, sessions, warnings }
}

/**
 * Długość planu.
 *
 * Dla celu „przygotowanie do zawodów" liczymy WSTECZ od daty startu, żeby
 * tapering wypadł dokładnie przed zawodami. Pozostałe cele dostają 12 tygodni.
 */
function resolveWeeks(input: GeneratePlanInput, weekStart: IsoDate, warnings: string[]): number {
  const { profile } = input

  if (profile.goal === 'event' && profile.eventDate) {
    const days = diffDays(weekStart, profile.eventDate)
    if (days <= 0) {
      warnings.push('Data zawodów jest w przeszłości — plan wygenerowano na 12 tygodni.')
      return DEFAULT_PLAN_WEEKS
    }
    const raw = Math.ceil(days / 7)
    const clamped = Math.min(MAX_PLAN_WEEKS, Math.max(MIN_PLAN_WEEKS, raw))
    if (clamped !== raw) {
      warnings.push(
        `Do zawodów jest ${raw} tygodni — plan ograniczono do ${clamped} ` +
          `(zakres ${MIN_PLAN_WEEKS}–${MAX_PLAN_WEEKS}).`,
      )
    }
    return clamped
  }

  return input.weeks ?? DEFAULT_PLAN_WEEKS
}

function restNoteFor(phase: MesocyclePhase): string {
  if (phase === 'deload') return 'Tydzień deloadu — odpoczynek jest częścią planu.'
  if (phase === 'taper') return 'Tapering przed zawodami — priorytetem jest regeneracja.'
  return 'Dzień wolny.'
}

/** Sesje z konkretnego dnia — do dashboardu. */
export function sessionsOnDate(plan: PlanDraft, date: IsoDate): SessionDraft[] {
  return plan.sessions.filter((s) => s.date === date)
}

/** Najbliższa sesja treningowa od podanej daty (bez dni odpoczynku). */
export function nextTrainingSession(plan: PlanDraft, fromDate: IsoDate): SessionDraft | null {
  const upcoming = plan.sessions
    .filter((s) => s.type !== 'rest' && diffDays(fromDate, s.date) >= 0)
    .sort((a, b) => a.date.localeCompare(b.date))
  return upcoming[0] ?? null
}

/** Dzień tygodnia sesji zgadza się z jej datą — niezmiennik planu. */
export function verifyWeekdayAlignment(plan: PlanDraft): boolean {
  return plan.sessions.every((s) => isoWeekday(s.date) === s.dayOfWeek)
}

export interface PlanTimeline {
  /** Poniedziałek tygodnia, w którym plan się zaczyna. */
  weekStart: IsoDate
  lastDate: IsoDate
  /** Numer tygodnia planu dla podanej daty. Null poza zakresem planu. */
  currentWeekIndex: number | null
  /** Data jest za ostatnim dniem planu. */
  isFinished: boolean
  /** Data jest przed początkiem planu. */
  notStarted: boolean
  /** Dni do końca planu; ujemne, gdy plan już się skończył. */
  daysRemaining: number
  /** Trwa ostatni tydzień planu. */
  isFinalWeek: boolean
}

/**
 * Kalendarz planu.
 *
 * Bez tego plan po ostatnim tygodniu kończył się w ciszy: zapytania o sesje
 * zwracały pustą listę, a ekran „Dziś" pokazywał puste miejsce zamiast
 * propozycji odnowienia. Czysta funkcja, żeby dała się przetestować bez bazy.
 */
export function planTimeline(startDate: IsoDate, weeks: number, today: IsoDate): PlanTimeline {
  const weekStart = startOfIsoWeek(startDate)
  const lastDate = addDays(weekStart, weeks * 7 - 1)
  const daysFromStart = diffDays(weekStart, today)
  const daysRemaining = diffDays(today, lastDate)

  const notStarted = diffDays(today, startDate) > 0
  const isFinished = daysRemaining < 0
  const inRange = !notStarted && !isFinished

  return {
    weekStart,
    lastDate,
    currentWeekIndex: inRange ? Math.floor(daysFromStart / 7) : null,
    isFinished,
    notStarted,
    daysRemaining,
    isFinalWeek: inRange && Math.floor(daysFromStart / 7) === weeks - 1,
  }
}
