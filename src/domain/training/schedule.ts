import type {
  Experience,
  Profile,
  SessionFocus,
  SessionType,
  TrainingEmphasis,
  Weekday,
} from '../types'
import { derivedWeeklySessions } from './sessionTarget'

export type RunVariant = 'easy' | 'intervals'

/** Górna granica sesji w tygodniu — siódmy dzień zostaje wolny (reguła R3). */
export const MAX_TRAINING_DAYS = 6

/**
 * Ile najwyżej sesji siłowych w tygodniu, gdy dostępne jest cardio.
 *
 * Dwie. Reszta dni idzie na bieganie i pływanie, żeby obie dyscypliny
 * wchodziły do planu w KAŻDYM tygodniu — przy większej liczbie sesji siłowych
 * jedna z nich systematycznie wypadała. Bez sprzętu do cardio limit nie
 * obowiązuje: wtedy siła bierze wszystkie dostępne dni.
 */
export const MAX_STRENGTH_DAYS_WITH_CARDIO = 2

export interface ScheduledDay {
  dayOfWeek: Weekday
  type: SessionType
  focus?: SessionFocus
  runVariant?: RunVariant
  /** Dzień wymagający — wejście do reguły „maksymalnie dwa z rzędu". */
  hard: boolean
}

const ALL_WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7]

/** Sesje obciążające nogi. Po nich nie stawiamy mocnego biegu. */
const LEG_HEAVY: readonly SessionFocus[] = ['lower', 'legs', 'glutes', 'full']

/** Ile sesji siłowych ma sens przy danym doświadczeniu. */
const MAX_STRENGTH_DAYS: Record<Experience, number> = {
  beginner: 3,
  intermediate: 4,
  advanced: 5,
}

/**
 * Rozkład tygodnia na typy sesji.
 *
 * Reguły kolizji, których naiwny generator nie ma i dlatego produkuje plany
 * niewykonalne w praktyce:
 *
 *  R1. Mocny bieg nie stoi dzień po sesji obciążającej nogi.
 *  R2. Nie ma trzech wymagających dni z rzędu (tydzień traktujemy cyklicznie —
 *      niedziela sąsiaduje z poniedziałkiem następnego tygodnia).
 *  R3. W tygodniu jest przynajmniej jeden dzień odpoczynku.
 *
 * Rozkład jest stały przez cały plan. To celowe: progresję da się śledzić
 * tylko wtedy, gdy te same ćwiczenia wracają w tym samym dniu tygodnia.
 * Zmienia się obciążenie, nie struktura.
 *
 * Funkcja jest w pełni deterministyczna — nie przyjmuje generatora losowego.
 * Rozstawienie sesji wynika z równomiernego podziału dostępnych dni, a nie
 * z losowania: losowy rozkład bywałby gorszy (dwie sesje nóg pod rząd),
 * a przy regeneracji planu przetasowałby cały tydzień bez powodu.
 * Losowość dotyczy wyłącznie doboru ćwiczeń — patrz `selectForPatterns`.
 */
export function weeklySchedule(profile: Profile): ScheduledDay[] {
  const available = [...new Set(profile.availableDays)].sort((a, b) => a - b)
  const canStrength = profile.equipment.some((e) => e === 'gym' || e === 'dumbbells' || e === 'home')
  const canRun = profile.equipment.includes('running')
  const canSwim = profile.equipment.includes('pool')
  const canCardio = canRun || canSwim

  /**
   * Ile dni faktycznie trenujemy.
   *
   * Liczba sesji wynika z poziomu aktywności i doświadczenia (patrz
   * `derivedWeeklySessions`), a nie z osobnego pola w profilu. Gdy wyliczona
   * liczba przekracza liczbę zaznaczonych dni, wygrywa kalendarz.
   * R3 zostawia zawsze przynajmniej jeden dzień wolny.
   */
  const target = derivedWeeklySessions(profile.activityLevel, profile.experience)
  const dayCount = Math.min(available.length, Math.max(1, target), MAX_TRAINING_DAYS)
  // Wybrane dni rozstawiamy równomiernie, a nie bierzemy pierwszych z rzędu.
  const trainingDays = spreadIndices(available.length, dayCount).map(
    (index) => available[index] as Weekday,
  )

  const strengthCount = plannedStrengthCount(
    trainingDays.length,
    profile,
    canStrength,
    canRun,
    canSwim,
  )
  const strengthPositions = new Set(spreadIndices(trainingDays.length, strengthCount))
  const focuses = focusPlan(strengthCount, profile.experience, profile.emphasis)

  const days = new Map<Weekday, ScheduledDay>()
  let focusCursor = 0
  let cardioCursor = 0

  for (const [index, dayOfWeek] of trainingDays.entries()) {
    if (strengthPositions.has(index)) {
      const focus = focuses[focusCursor++] ?? 'full'
      days.set(dayOfWeek, { dayOfWeek, type: 'strength', focus, hard: true })
      continue
    }

    if (!canCardio) {
      days.set(dayOfWeek, { dayOfWeek, type: 'rest', hard: false })
      continue
    }

    /**
     * Pierwszy dzień cardio idzie na BASEN, gdy jest dostępny.
     *
     * Wcześniej licznik startował od zera i warunek brzmiał `% 2 === 1`, więc
     * pierwszy dzień cardio zawsze był bieganiem. Przy jednym dniu cardio
     * w tygodniu — czyli w typowym planie sylwetkowym — pływanie nie wchodziło
     * do planu NIGDY, mimo zaznaczonego basenu.
     *
     * Basen wygrywa pierwszeństwo, bo jest zasobem trudniejszym: wymaga dojazdu
     * i godzin otwarcia. Bieganie da się dołożyć spontanicznie, pływania nie.
     */
    const useSwim = canSwim && (!canRun || cardioCursor % 2 === 0)
    cardioCursor++

    if (useSwim) {
      days.set(dayOfWeek, { dayOfWeek, type: 'swim', hard: false })
    } else {
      const variant = runVariantFor(profile, cardioCursor)
      days.set(dayOfWeek, {
        dayOfWeek,
        type: 'run',
        runVariant: variant,
        hard: variant === 'intervals',
      })
    }
  }

  const schedule = ALL_WEEKDAYS.map(
    (dayOfWeek) => days.get(dayOfWeek) ?? { dayOfWeek, type: 'rest' as SessionType, hard: false },
  )

  applyLegRunConflict(schedule)
  applyHardStreakLimit(schedule)
  return schedule
}

export function isLegHeavyFocus(focus: SessionFocus | undefined): boolean {
  return focus !== undefined && LEG_HEAVY.includes(focus)
}

// ─────────────────────────────────────────────────────── Wewnętrzne

function plannedStrengthCount(
  dayCount: number,
  profile: Profile,
  canStrength: boolean,
  canRun: boolean,
  canSwim: boolean,
): number {
  if (!canStrength) return 0

  // Bez sprzętu do cardio siła bierze wszystkie dni, ograniczona doświadczeniem.
  if (!canRun && !canSwim) {
    return Math.min(dayCount, MAX_STRENGTH_DAYS[profile.experience])
  }

  /**
   * Każda dostępna dyscyplina cardio dostaje własny dzień w KAŻDYM tygodniu.
   * To ma pierwszeństwo nad liczbą sesji siłowych — inaczej przy planie
   * sylwetkowym jedna z dyscyplin wypadała z tygodnia na stałe.
   */
  const cardioDays = (canRun ? 1 : 0) + (canSwim ? 1 : 0)

  const cap =
    profile.goal === 'conditioning' || profile.goal === 'event'
      ? // Przy celach wytrzymałościowych cardio dominuje jeszcze mocniej.
        Math.min(MAX_STRENGTH_DAYS_WITH_CARDIO - 1, MAX_STRENGTH_DAYS[profile.experience])
      : Math.min(MAX_STRENGTH_DAYS_WITH_CARDIO, MAX_STRENGTH_DAYS[profile.experience])

  return Math.max(0, Math.min(cap, dayCount - cardioDays))
}

/**
 * Podział sesji siłowych.
 *
 * Ukierunkowanie zmienia ROZKŁAD OBJĘTOŚCI, nie dobór „damskich" ćwiczeń —
 * przy nacisku na dolną część ciała dostajemy dwie sesje dolne (w tym jedną
 * biodrowo-pośladkową) na jedną górną, a nie inne ruchy.
 */
function focusPlan(
  count: number,
  experience: Experience,
  emphasis: TrainingEmphasis = 'balanced',
): SessionFocus[] {
  if (count <= 0) return []

  // Jedna sesja w tygodniu musi objąć całe ciało, niezależnie od nacisku.
  if (count === 1) return ['full']

  if (emphasis === 'lowerBody') {
    // Przy dwóch sesjach nacisk objawia się TYM, że dzień dolny jest dniem
    // biodrowo-pośladkowym — a nie odebraniem sesji górnej.
    if (count === 2) return ['glutes', 'upper']
    if (count === 3) return ['lower', 'upper', 'glutes']
    if (count === 4) return ['lower', 'upper', 'glutes', 'full']
    return ['lower', 'upper', 'glutes', 'upper', 'full']
  }

  if (emphasis === 'upperBody') {
    if (count === 2) return ['upper', 'lower']
    if (count === 3) return ['push', 'pull', 'lower']
    if (count === 4) return ['push', 'pull', 'lower', 'upper']
    return ['push', 'pull', 'lower', 'upper', 'full']
  }

  if (count === 2) return ['full', 'full']
  if (count === 3) {
    // Początkujący zyskują więcej na częstotliwości niż na podziale.
    return experience === 'beginner' ? ['full', 'full', 'full'] : ['push', 'pull', 'legs']
  }
  if (count === 4) return ['upper', 'lower', 'upper', 'lower']
  return ['push', 'pull', 'legs', 'upper', 'lower']
}

function runVariantFor(profile: Profile, cardioCursor: number): RunVariant {
  // Interwały dla początkującego to droga do kontuzji — zawsze bieg spokojny.
  if (profile.experience === 'beginner') return 'easy'
  // Interwały to bieg o wysokim wpływie — przy ograniczeniu dna miednicy
  // odpada, tak samo jak ćwiczenia z mocnym parciem tłoczni brzusznej.
  if (profile.injuries.includes('pelvicFloor')) return 'easy'
  const wantsSpeed = profile.goal === 'conditioning' || profile.goal === 'event'
  if (wantsSpeed) return cardioCursor % 2 === 1 ? 'intervals' : 'easy'
  // Przy celach sylwetkowych interwały rzadziej — nie kanibalizują regeneracji.
  return cardioCursor % 4 === 1 ? 'intervals' : 'easy'
}

/**
 * Rozkłada `k` pozycji po `n` dniach tak, żeby odstępy były możliwie równe.
 * Bez tego trzy sesje siłowe wylądowałyby w poniedziałek, wtorek i środę.
 */
export function spreadIndices(n: number, k: number): number[] {
  if (k <= 0 || n <= 0) return []
  if (k >= n) return Array.from({ length: n }, (_, i) => i)
  if (k === 1) return [Math.floor((n - 1) / 2)]

  const out: number[] = []
  for (let i = 0; i < k; i++) {
    let index = Math.round((i * (n - 1)) / (k - 1))
    while (out.includes(index)) index = (index + 1) % n
    out.push(index)
  }
  return out.sort((a, b) => a - b)
}

/** R1: mocny bieg dzień po dniu nóg → degradacja do biegu spokojnego. */
function applyLegRunConflict(schedule: ScheduledDay[]): void {
  for (let i = 0; i < schedule.length; i++) {
    const day = schedule[i] as ScheduledDay
    if (day.type !== 'run' || day.runVariant !== 'intervals') continue

    const previous = schedule[(i - 1 + schedule.length) % schedule.length] as ScheduledDay
    if (previous.type === 'strength' && isLegHeavyFocus(previous.focus)) {
      day.runVariant = 'easy'
      day.hard = false
    }
  }
}

/**
 * R2: nie ma trzech wymagających dni z rzędu.
 *
 * Najpierw próbujemy degradacji (interwały → bieg spokojny), bo nie kosztuje
 * sesji. Gdy to nie wystarczy — środkowy dzień pasma zamieniamy na odpoczynek.
 * Trzy ciężkie dni pod rząd są gorsze niż jedna sesja mniej.
 */
function applyHardStreakLimit(schedule: ScheduledDay[]): void {
  const size = schedule.length

  for (let guard = 0; guard < size * 2; guard++) {
    const streakStart = findHardStreakStart(schedule)
    if (streakStart === null) return

    const middle = schedule[(streakStart + 1) % size] as ScheduledDay
    if (middle.type === 'run' && middle.runVariant === 'intervals') {
      middle.runVariant = 'easy'
      middle.hard = false
      continue
    }

    middle.type = 'rest'
    middle.hard = false
    delete middle.focus
    delete middle.runVariant
  }
}

/** Zwraca indeks początku pierwszego pasma trzech wymagających dni (cyklicznie). */
function findHardStreakStart(schedule: readonly ScheduledDay[]): number | null {
  const size = schedule.length
  for (let i = 0; i < size; i++) {
    const a = schedule[i] as ScheduledDay
    const b = schedule[(i + 1) % size] as ScheduledDay
    const c = schedule[(i + 2) % size] as ScheduledDay
    if (a.hard && b.hard && c.hard) return i
  }
  return null
}
