import { describe, expect, it } from 'vitest'
import type {
  Exercise,
  MovementPattern,
  PlannedSet,
  Profile,
  SetLog,
  StrengthPayload,
  RunPayload,
  SwimPayload,
} from '../types'
import { EXERCISES } from '@/data/exercises'
import { rngFromSeed } from '../rng'
import { isoWeekday } from '../dates'
import { BLOCK_LENGTH_WEEKS, planLoads, weekLoad } from './mesocycle'
import { availableExercises, isExerciseAvailable, selectForPatterns } from './exercises'
import { isLegHeavyFocus, spreadIndices, weeklySchedule } from './schedule'
import { derivedWeeklySessions } from './sessionTarget'
import { FOCUS_PATTERNS, SCHEMES, estimateMinutes, strengthSession } from './strength'
import { runSession, swimSession } from './cardio'
import {
  DEFAULT_PLAN_WEEKS,
  generatePlan,
  nextTrainingSession,
  verifyWeekdayAlignment,
} from './planGenerator'
import {
  WEIGHT_STEP_KG,
  applyProgression,
  evaluateProgression,
  trainingVolumeKg,
} from './progression'

const NOW = '2026-08-01T10:00:00.000Z'

function profile(patch: Partial<Profile> = {}): Profile {
  return {
    id: 'p1',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    name: 'Test',
    birthYear: 1996,
    sex: 'male',
    heightCm: 180,
    startWeightKg: 80,
    goal: 'maintain',
    activityLevel: 'moderate',
    experience: 'intermediate',
    equipment: ['gym', 'running'],
    availableDays: [1, 3, 5],
    emphasis: 'balanced',
    sessionMinutes: 60,
    diet: { style: 'omnivore', allergens: [], dislikedTags: [], excludedProductIds: [] },
    cooking: { weekdayMinutes: 30, prepStyle: 'daily' },
    injuries: [],
    mealSplit: { breakfast: 0.25, lunch: 0.35, snack: 0.15, dinner: 0.25 },
    kcalOverride: null,
    ...patch,
  }
}

function setLog(reps: number, weightKg: number | null, rpe?: number): SetLog {
  return {
    id: `s-${Math.abs(reps * 31 + (weightKg ?? 0))}-${rpe ?? 0}`,
    sessionLogId: 'sl1',
    exerciseId: 'bench-press',
    setIndex: 0,
    reps,
    weightKg,
    ...(rpe === undefined ? {} : { rpe }),
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
  }
}

function plannedSets(count: number, reps: number, weightKg: number | null = null): PlannedSet[] {
  return Array.from({ length: count }, () => ({ reps, weightKg, targetRpe: 8 }))
}

// ════════════════════════════════════════════════════════════════════
//  Periodyzacja
// ════════════════════════════════════════════════════════════════════

describe('weekLoad — bloki 3 + 1', () => {
  const loads = planLoads(12, 'maintain')

  it('co czwarty tydzień jest deloadem', () => {
    const deloadWeeks = loads.map((l, i) => ({ i, phase: l.phase })).filter((x) => x.phase === 'deload')
    expect(deloadWeeks.map((x) => x.i)).toEqual([3, 7, 11])
  })

  it('objętość rośnie w obrębie bloku i resetuje się po deloadzie', () => {
    expect(loads[0]?.volumeFactor).toBeLessThan(loads[1]?.volumeFactor as number)
    expect(loads[1]?.volumeFactor).toBeLessThan(loads[2]?.volumeFactor as number)
    expect(loads[3]?.volumeFactor).toBeLessThan(loads[2]?.volumeFactor as number)
    expect(loads[4]?.volumeFactor).toBe(loads[0]?.volumeFactor)
  })

  it('deload obniża objętość znacząco, nie kosmetycznie', () => {
    expect(loads[3]?.volumeFactor).toBeLessThanOrEqual(0.7)
  })

  it('intensywność narasta między blokami i nie cofa się po deloadzie', () => {
    // To sedno periodyzacji: objętość się resetuje, ciężary nie.
    expect(loads[4]?.intensityFactor).toBeGreaterThanOrEqual(loads[2]?.intensityFactor as number)
    expect(loads[8]?.intensityFactor).toBeGreaterThan(loads[4]?.intensityFactor as number)
    expect(loads[10]?.intensityFactor).toBeGreaterThan(loads[2]?.intensityFactor as number)
  })

  it('numeruje bloki i tygodnie w bloku', () => {
    expect(loads[0]).toMatchObject({ blockIndex: 0, weekInBlock: 0 })
    expect(loads[5]).toMatchObject({ blockIndex: 1, weekInBlock: 1 })
    expect(loads[11]).toMatchObject({ blockIndex: 2, weekInBlock: BLOCK_LENGTH_WEEKS - 1 })
  })

  it('cel „zawody" wprowadza tapering w dwóch ostatnich tygodniach', () => {
    const event = planLoads(12, 'event')
    expect(event[10]?.phase).toBe('taper')
    expect(event[11]?.phase).toBe('taper')
    expect(event[11]?.volumeFactor).toBeLessThan(event[10]?.volumeFactor as number)
    // Tapering obniża objętość, ale NIE intensywność.
    expect(event[11]?.intensityFactor).toBeGreaterThanOrEqual(1)
  })

  it('odrzuca tydzień poza planem', () => {
    expect(() => weekLoad(12, 12, 'maintain')).toThrow(RangeError)
    expect(() => weekLoad(-1, 12, 'maintain')).toThrow(RangeError)
  })
})

// ════════════════════════════════════════════════════════════════════
//  Filtr ćwiczeń — kontuzje jako warunek konieczny
// ════════════════════════════════════════════════════════════════════

describe('filtr ćwiczeń', () => {
  it('kontuzja kolana wyklucza wszystkie ćwiczenia z przeciwwskazaniem', () => {
    const pool = availableExercises(
      EXERCISES,
      profile({ equipment: ['gym', 'dumbbells', 'home'], injuries: ['knee'] }),
    )
    for (const exercise of pool) {
      expect(exercise.contraindications, exercise.id).not.toContain('knee')
    }
    expect(pool.map((e) => e.id)).not.toContain('back-squat')
    expect(pool.map((e) => e.id)).not.toContain('split-squat')
  })

  it('filtruje po dostępnym sprzęcie', () => {
    const homeOnly = availableExercises(EXERCISES, profile({ equipment: ['home'] }))
    expect(homeOnly.map((e) => e.id)).toContain('pushup')
    expect(homeOnly.map((e) => e.id)).not.toContain('bench-press')
  })

  it('nie proponuje początkującemu ćwiczeń dla zaawansowanych', () => {
    const pool = availableExercises(
      EXERCISES,
      profile({ experience: 'beginner', equipment: ['gym', 'dumbbells', 'home'] }),
    )
    for (const exercise of pool) {
      expect(exercise.minExperience, exercise.id).toBe('beginner')
    }
    expect(pool.map((e) => e.id)).not.toContain('back-squat')
  })

  it('zaawansowany widzi ćwiczenia wszystkich poziomów', () => {
    const advanced = availableExercises(EXERCISES, profile({ experience: 'advanced', equipment: ['gym'] }))
    const beginner = availableExercises(EXERCISES, profile({ experience: 'beginner', equipment: ['gym'] }))
    expect(advanced.length).toBeGreaterThan(beginner.length)
  })

  it('brak sprzętu daje pustą listę', () => {
    expect(isExerciseAvailable(EXERCISES[0] as Exercise, profile({ equipment: [] }))).toBe(false)
  })
})

describe('derivedWeeklySessions', () => {
  it('daje 3–6 sesji dla każdej kombinacji', () => {
    for (const activity of ['sedentary', 'light', 'moderate', 'high', 'veryHigh'] as const) {
      for (const experience of ['beginner', 'intermediate', 'advanced'] as const) {
        const count = derivedWeeklySessions(activity, experience)
        expect(count, `${activity}/${experience}`).toBeGreaterThanOrEqual(3)
        expect(count, `${activity}/${experience}`).toBeLessThanOrEqual(6)
      }
    }
  })

  it('typowe profile dostają 4 albo 5 sesji', () => {
    expect(derivedWeeklySessions('moderate', 'intermediate')).toBe(4)
    expect(derivedWeeklySessions('high', 'intermediate')).toBe(5)
    expect(derivedWeeklySessions('moderate', 'advanced')).toBe(5)
  })

  it('rośnie z aktywnością przy stałym doświadczeniu', () => {
    const levels = ['sedentary', 'light', 'moderate', 'high', 'veryHigh'] as const
    for (const experience of ['beginner', 'intermediate', 'advanced'] as const) {
      for (let i = 1; i < levels.length; i++) {
        expect(
          derivedWeeklySessions(levels[i] as (typeof levels)[number], experience),
          `${experience}: ${levels[i - 1]} → ${levels[i]}`,
        ).toBeGreaterThanOrEqual(
          derivedWeeklySessions(levels[i - 1] as (typeof levels)[number], experience),
        )
      }
    }
  })

  it('rośnie z doświadczeniem przy stałej aktywności', () => {
    for (const activity of ['sedentary', 'light', 'moderate', 'high', 'veryHigh'] as const) {
      expect(derivedWeeklySessions(activity, 'advanced')).toBeGreaterThanOrEqual(
        derivedWeeklySessions(activity, 'beginner'),
      )
    }
  })

  it('jest stała dla danego profilu — nie losowana co tydzień', () => {
    // Struktura tygodnia musi być powtarzalna, bo na niej opiera się progresja.
    const first = derivedWeeklySessions('moderate', 'intermediate')
    for (let i = 0; i < 10; i++) {
      expect(derivedWeeklySessions('moderate', 'intermediate')).toBe(first)
    }
  })
})

describe('spójność katalogu ćwiczeń', () => {
  it('każda pozycja szablonu ma pokrycie w katalogu — także z filtrem mięśni', () => {
    // Regresja 1: brakowało wzorca `isolation`, więc sesje push/pull wychodziły
    // o jedno ćwiczenie krótsze, niż zakładał szablon — i nic tego nie zgłaszało.
    // Regresja 2: `isolation` bez filtru mięśni wstawiał biceps do sesji push.
    const pool = availableExercises(
      EXERCISES,
      profile({ experience: 'advanced', equipment: ['gym', 'dumbbells', 'home'] }),
    )

    for (const [focus, specs] of Object.entries(FOCUS_PATTERNS)) {
      for (const spec of specs) {
        const slot = typeof spec === 'string' ? { pattern: spec } : spec
        const matching = pool.filter((e) => {
          if (e.pattern !== slot.pattern) return false
          if (!('muscles' in slot) || !slot.muscles) return true
          const engaged = [...e.primary, ...(e.secondary ?? [])]
          return slot.muscles.some((m) => engaged.includes(m))
        })
        expect(
          matching.length,
          `sesja ${focus}: brak ćwiczenia dla ${JSON.stringify(spec)}`,
        ).toBeGreaterThan(0)
      }
    }
  })

  it('izolacja w sesji push nie angażuje bicepsa, a w pull nie angażuje tricepsa', () => {
    const pool = availableExercises(
      EXERCISES,
      profile({ experience: 'advanced', equipment: ['gym', 'dumbbells', 'home'] }),
    )

    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      const push = selectForPatterns(pool, FOCUS_PATTERNS.push, rngFromSeed(`push-${seed}`))
      for (const exercise of push) {
        if (exercise.pattern !== 'isolation') continue
        expect(exercise.primary, exercise.id).not.toContain('biceps')
      }

      const pull = selectForPatterns(pool, FOCUS_PATTERNS.pull, rngFromSeed(`pull-${seed}`))
      for (const exercise of pull) {
        if (exercise.pattern !== 'isolation') continue
        // Tylko triceps. Barki NIE są tu błędem: przyciąganie liny do twarzy
        // angażuje tylną część barku i plecy — to ćwiczenie z dnia ciągnięcia.
        expect(exercise.primary, exercise.id).not.toContain('triceps')
      }
    }
  })

  it('każdy szablon da się w pełni obsadzić przy pełnym sprzęcie i bez kontuzji', () => {
    const pool = availableExercises(
      EXERCISES,
      profile({ experience: 'advanced', equipment: ['gym', 'dumbbells', 'home'] }),
    )
    for (const [focus, patterns] of Object.entries(FOCUS_PATTERNS)) {
      const picked = selectForPatterns(pool, patterns, rngFromSeed(focus))
      expect(picked.length, `sesja ${focus}`).toBe(patterns.length)
    }
  })

  it('identyfikatory ćwiczeń są unikalne', () => {
    const ids = EXERCISES.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('selectForPatterns', () => {
  const pool = availableExercises(EXERCISES, profile({ equipment: ['gym', 'dumbbells', 'home'] }))

  it('dobiera po jednym ćwiczeniu na wzorzec', () => {
    const patterns: MovementPattern[] = ['squat', 'hinge', 'horizontalPush', 'core']
    const picked = selectForPatterns(pool, patterns, rngFromSeed('a'))
    expect(picked).toHaveLength(4)
    expect(picked.map((e) => e.pattern)).toEqual(patterns)
  })

  it('powtórzony wzorzec dostaje inne ćwiczenie', () => {
    const picked = selectForPatterns(pool, ['squat', 'squat'], rngFromSeed('b'))
    expect(picked).toHaveLength(2)
    expect(picked[0]?.id).not.toBe(picked[1]?.id)
  })

  it('pomija wzorce bez dostępnego ćwiczenia', () => {
    // Sam bieg nie daje żadnego ćwiczenia siłowego.
    const empty = selectForPatterns([], ['squat', 'core'], rngFromSeed('c'))
    expect(empty).toHaveLength(0)
  })

  it('jest deterministyczny dla tego samego ziarna', () => {
    const a = selectForPatterns(pool, ['squat', 'hinge', 'core'], rngFromSeed('seed'))
    const b = selectForPatterns(pool, ['squat', 'hinge', 'core'], rngFromSeed('seed'))
    expect(a.map((e) => e.id)).toEqual(b.map((e) => e.id))
  })
})

// ════════════════════════════════════════════════════════════════════
//  Rozkład tygodnia i reguły kolizji
// ════════════════════════════════════════════════════════════════════

describe('spreadIndices', () => {
  it('rozkłada równomiernie', () => {
    expect(spreadIndices(4, 2)).toEqual([0, 3])
    expect(spreadIndices(5, 3)).toEqual([0, 2, 4])
    expect(spreadIndices(7, 3)).toEqual([0, 3, 6])
  })

  it('gdy pozycji jest tyle co dni, bierze wszystkie', () => {
    expect(spreadIndices(3, 3)).toEqual([0, 1, 2])
    expect(spreadIndices(3, 5)).toEqual([0, 1, 2])
  })

  it('jedną pozycję stawia w środku', () => {
    expect(spreadIndices(5, 1)).toEqual([2])
  })

  it('nie zwraca duplikatów', () => {
    for (let n = 1; n <= 7; n++) {
      for (let k = 0; k <= n; k++) {
        const result = spreadIndices(n, k)
        expect(new Set(result).size, `n=${n} k=${k}`).toBe(result.length)
      }
    }
  })
})

describe('weeklySchedule', () => {
  function scheduleFor(patch: Partial<Profile> = {}) {
    return weeklySchedule(profile(patch))
  }

  it('jest deterministyczny — te same dane dają ten sam rozkład', () => {
    expect(scheduleFor()).toEqual(scheduleFor())
  })

  it('zwraca wpis na każdy dzień tygodnia', () => {
    const schedule = scheduleFor()
    expect(schedule).toHaveLength(7)
    expect(schedule.map((d) => d.dayOfWeek)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('dni niedostępne są dniami odpoczynku', () => {
    const schedule = scheduleFor({ availableDays: [1, 3, 5] })
    for (const day of schedule) {
      if (![1, 3, 5].includes(day.dayOfWeek)) {
        expect(day.type, `dzień ${day.dayOfWeek}`).toBe('rest')
      }
    }
  })

  it('nie przekracza limitu sesji siłowych dla poziomu', () => {
    const beginner = scheduleFor({ experience: 'beginner', availableDays: [1, 2, 3, 4, 5, 6] })
    const strengthDays = beginner.filter((d) => d.type === 'strength')
    expect(strengthDays.length).toBeLessThanOrEqual(3)
  })

  it('REGUŁA: nie ma trzech wymagających dni z rzędu (tydzień cyklicznie)', () => {
    const variants: Partial<Profile>[] = [
      { availableDays: [1, 2, 3, 4, 5] },
      { availableDays: [1, 2, 3, 4, 5, 6, 7] },
      { availableDays: [1, 2, 3, 4, 5, 6], experience: 'advanced' },
      { availableDays: [1, 2, 3], goal: 'conditioning', equipment: ['gym', 'running', 'pool'] },
      { availableDays: [2, 3, 4, 5, 6], goal: 'cut', experience: 'advanced' },
      { availableDays: [1, 2, 4, 5, 6, 7], goal: 'event', experience: 'advanced' },
    ]

    for (const patch of variants) {
      const schedule = scheduleFor(patch)
      for (let i = 0; i < 7; i++) {
        const a = schedule[i]
        const b = schedule[(i + 1) % 7]
        const c = schedule[(i + 2) % 7]
        expect(
          a?.hard && b?.hard && c?.hard,
          `${JSON.stringify(patch)} → dni ${a?.dayOfWeek}/${b?.dayOfWeek}/${c?.dayOfWeek}`,
        ).toBeFalsy()
      }
    }
  })

  it('REGUŁA: mocny bieg nie stoi dzień po sesji obciążającej nogi', () => {
    const variants: Partial<Profile>[] = [
      { availableDays: [1, 2, 3, 4, 5] },
      { availableDays: [1, 2, 3, 4, 5, 6], experience: 'advanced' },
      { availableDays: [1, 2, 3, 4, 5], goal: 'conditioning', experience: 'advanced' },
    ]

    for (const patch of variants) {
      const schedule = scheduleFor(patch)
      for (let i = 0; i < 7; i++) {
        const day = schedule[i]
        if (day?.type !== 'run' || day.runVariant !== 'intervals') continue
        const previous = schedule[(i - 1 + 7) % 7]
        const violation = previous?.type === 'strength' && isLegHeavyFocus(previous.focus)
        expect(violation, `${JSON.stringify(patch)} → dzień ${day.dayOfWeek}`).toBe(false)
      }
    }
  })

  it('REGUŁA: siedem dostępnych dni zostawia dzień odpoczynku', () => {
    const schedule = scheduleFor({ availableDays: [1, 2, 3, 4, 5, 6, 7] })
    expect(schedule.filter((d) => d.type === 'rest').length).toBeGreaterThanOrEqual(1)
  })

  it('liczbę sesji bierze z aktywności i doświadczenia, nie z osobnego pola', () => {
    // Wolna cały tydzień; liczba treningów wynika z profilu.
    const week = [1, 2, 3, 4, 5, 6, 7] as Profile['availableDays']

    const moderate = scheduleFor({
      availableDays: week,
      activityLevel: 'moderate',
      experience: 'intermediate',
    })
    expect(moderate.filter((d) => d.type !== 'rest')).toHaveLength(
      derivedWeeklySessions('moderate', 'intermediate'),
    )

    const high = scheduleFor({
      availableDays: week,
      activityLevel: 'high',
      experience: 'intermediate',
    })
    expect(high.filter((d) => d.type !== 'rest')).toHaveLength(
      derivedWeeklySessions('high', 'intermediate'),
    )

    // Wyższa aktywność daje więcej sesji — czasem 4, czasem 5.
    expect(high.filter((d) => d.type !== 'rest').length).toBeGreaterThan(
      moderate.filter((d) => d.type !== 'rest').length,
    )
  })

  it('gdy wyliczona liczba przekracza dostępne dni, wygrywa kalendarz', () => {
    const schedule = scheduleFor({
      availableDays: [1, 4],
      activityLevel: 'veryHigh',
      experience: 'advanced',
    })
    expect(schedule.filter((d) => d.type !== 'rest')).toHaveLength(2)
  })

  it('rozstawia wybrane dni równomiernie, nie bierze pierwszych z rzędu', () => {
    const schedule = scheduleFor({
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      activityLevel: 'sedentary',
      experience: 'beginner', // 3 sesje
    })
    const trainingDays = schedule.filter((d) => d.type !== 'rest').map((d) => d.dayOfWeek)
    expect(trainingDays).toEqual([1, 4, 7])
  })

  it('nigdy nie planuje siedmiu dni treningowych', () => {
    const schedule = scheduleFor({
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      activityLevel: 'veryHigh',
      experience: 'advanced', // 6 sesji
    })
    expect(schedule.filter((d) => d.type !== 'rest').length).toBeLessThanOrEqual(6)
    expect(schedule.filter((d) => d.type === 'rest').length).toBeGreaterThanOrEqual(1)
  })

  it('KRYTYCZNE: siłownia dostaje najwyżej dwie sesje, gdy jest cardio', () => {
    // Reszta dni idzie na bieganie i pływanie, żeby obie dyscypliny wchodziły
    // w każdym tygodniu.
    for (const activityLevel of ['moderate', 'high', 'veryHigh'] as const) {
      for (const experience of ['beginner', 'intermediate', 'advanced'] as const) {
        const schedule = scheduleFor({
          availableDays: [1, 2, 3, 4, 5, 6],
          activityLevel,
          experience,
          equipment: ['gym', 'dumbbells', 'home', 'running', 'pool'],
        })
        expect(
          schedule.filter((d) => d.type === 'strength').length,
          `${activityLevel}/${experience}`,
        ).toBeLessThanOrEqual(2)
      }
    }
  })

  it('KRYTYCZNE: bieganie i basen wchodzą w KAŻDYM tygodniu', () => {
    for (const activityLevel of ['sedentary', 'light', 'moderate', 'high', 'veryHigh'] as const) {
      for (const experience of ['beginner', 'intermediate', 'advanced'] as const) {
        for (const goal of ['cut', 'maintain', 'bulk', 'conditioning'] as const) {
          const schedule = scheduleFor({
            availableDays: [1, 2, 3, 4, 5, 6],
            activityLevel,
            experience,
            goal,
            equipment: ['gym', 'dumbbells', 'home', 'running', 'pool'],
          })
          const label = `${activityLevel}/${experience}/${goal}`
          expect(schedule.filter((d) => d.type === 'run').length, label).toBeGreaterThanOrEqual(1)
          expect(schedule.filter((d) => d.type === 'swim').length, label).toBeGreaterThanOrEqual(1)
        }
      }
    }
  })

  it('nacisk na dolną część daje sesję biodrowo-pośladkową także przy dwóch sesjach', () => {
    // Przy limicie dwóch sesji siłowych nacisk objawia się tym, że dzień dolny
    // JEST dniem biodrowo-pośladkowym — nie odebraniem sesji górnej.
    const schedule = scheduleFor({
      emphasis: 'lowerBody',
      availableDays: [1, 2, 4, 5],
      equipment: ['gym', 'dumbbells', 'home', 'running', 'pool'],
    })
    const focuses = schedule.filter((d) => d.type === 'strength').map((d) => d.focus)
    expect(focuses).toHaveLength(2)
    expect(focuses).toContain('glutes')
    expect(focuses).toContain('upper')
  })

  it('nacisk na górną część nie daje sesji pośladkowej', () => {
    const schedule = scheduleFor({
      emphasis: 'upperBody',
      availableDays: [1, 2, 4, 5],
      equipment: ['gym', 'dumbbells', 'home', 'running', 'pool'],
    })
    const focuses = schedule.filter((d) => d.type === 'strength').map((d) => d.focus)
    expect(focuses).toContain('upper')
    expect(focuses).not.toContain('glutes')
  })

  it('ograniczenie dna miednicy wyklucza interwały biegowe', () => {
    // Interwały to bieg o wysokim wpływie.
    const schedule = scheduleFor({
      injuries: ['pelvicFloor'],
      experience: 'advanced',
      activityLevel: 'veryHigh',
      goal: 'conditioning',
      availableDays: [1, 2, 3, 4, 5],
      equipment: ['gym', 'running'],
    })
    for (const day of schedule) {
      if (day.type === 'run') expect(day.runVariant).toBe('easy')
    }
  })

  it('cel „kondycja" daje więcej cardio niż siłowni', () => {
    const schedule = scheduleFor({
      goal: 'conditioning',
      availableDays: [1, 2, 3, 4, 5],
      equipment: ['gym', 'running', 'pool'],
    })
    const strength = schedule.filter((d) => d.type === 'strength').length
    const cardio = schedule.filter((d) => d.type === 'run' || d.type === 'swim').length
    expect(cardio).toBeGreaterThan(strength)
  })

  it('mając sprzęt do cardio, zawsze dostaje przynajmniej jeden dzień cardio', () => {
    const variants: Partial<Profile>[] = [
      { availableDays: [1, 2, 4, 5], goal: 'cut', experience: 'intermediate' },
      { availableDays: [1, 2, 3, 4, 5], goal: 'bulk', experience: 'advanced' },
      { availableDays: [1, 2, 3, 4, 5, 6], goal: 'maintain', experience: 'advanced' },
      { availableDays: [1, 3, 5], goal: 'cut', experience: 'beginner' },
    ]

    for (const patch of variants) {
      const schedule = scheduleFor({ equipment: ['gym', 'running'], ...patch })
      const cardio = schedule.filter((d) => d.type === 'run' || d.type === 'swim')
      expect(cardio.length, JSON.stringify(patch)).toBeGreaterThanOrEqual(1)
    }
  })

  it('przy dwóch dniach cardio ma pierwszeństwo nad drugą sesją siłową', () => {
    // Gwarancja cardio w każdym tygodniu jest silniejsza niż druga sesja siłowa.
    const schedule = scheduleFor({ availableDays: [2, 5], equipment: ['gym', 'running'] })
    expect(schedule.filter((d) => d.type === 'strength')).toHaveLength(1)
    expect(schedule.filter((d) => d.type === 'run')).toHaveLength(1)
  })

  it('bez sprzętu do cardio wszystkie dni idą na siłownię', () => {
    const schedule = scheduleFor({ equipment: ['gym'], availableDays: [1, 3, 5] })
    const trainingDays = schedule.filter((d) => d.type !== 'rest')
    expect(trainingDays.every((d) => d.type === 'strength')).toBe(true)
  })

  it('mając basen i bieganie, przeplata dyscypliny', () => {
    const schedule = scheduleFor({
      goal: 'conditioning',
      equipment: ['running', 'pool'],
      availableDays: [1, 2, 3, 4],
    })
    const types = new Set(schedule.filter((d) => d.type !== 'rest').map((d) => d.type))
    expect(types.has('run')).toBe(true)
    expect(types.has('swim')).toBe(true)
  })

  it('REGRESJA: basen wchodzi do planu także przy celu sylwetkowym', () => {
    // Wcześniej licznik cardio startował od zera przy warunku `% 2 === 1`,
    // więc pierwszy dzień cardio ZAWSZE był bieganiem — a przy jednym dniu
    // cardio pływanie nie wchodziło nigdy, mimo zaznaczonego basenu.
    for (const goal of ['cut', 'maintain', 'bulk'] as const) {
      for (const days of [[1, 3, 5], [1, 2, 4, 5], [1, 2, 3, 5, 6]]) {
        const schedule = scheduleFor({
          goal,
          equipment: ['gym', 'running', 'pool'],
          availableDays: days as Profile['availableDays'],
        })
        const swims = schedule.filter((d) => d.type === 'swim').length
        expect(swims, `${goal}, dni ${days.join(',')}`).toBeGreaterThanOrEqual(1)
      }
    }
  })

  it('typowy tydzień to 2 siłownia + bieg + basen', () => {
    // To układ, o który poprosiła użytkowniczka.
    const schedule = scheduleFor({
      goal: 'cut',
      equipment: ['gym', 'dumbbells', 'home', 'running', 'pool'],
      availableDays: [1, 2, 4, 5],
      activityLevel: 'moderate',
      experience: 'intermediate', // 4 sesje
    })
    expect(schedule.filter((d) => d.type === 'strength')).toHaveLength(2)
    expect(schedule.filter((d) => d.type === 'run')).toHaveLength(1)
    expect(schedule.filter((d) => d.type === 'swim')).toHaveLength(1)
    expect(schedule.filter((d) => d.type === 'rest')).toHaveLength(3)
  })

  it('piąta sesja idzie na cardio, nie na trzecią siłownię', () => {
    const schedule = scheduleFor({
      goal: 'cut',
      equipment: ['gym', 'dumbbells', 'home', 'running', 'pool'],
      availableDays: [1, 2, 3, 5, 6],
      activityLevel: 'high',
      experience: 'intermediate', // 5 sesji
    })
    expect(schedule.filter((d) => d.type === 'strength')).toHaveLength(2)
    expect(schedule.filter((d) => d.type === 'run' || d.type === 'swim')).toHaveLength(3)
  })

  it('sam basen bez biegania daje wyłącznie pływanie', () => {
    const schedule = scheduleFor({
      goal: 'cut',
      equipment: ['gym', 'pool'],
      availableDays: [1, 3, 5],
    })
    expect(schedule.filter((d) => d.type === 'run')).toHaveLength(0)
    expect(schedule.filter((d) => d.type === 'swim').length).toBeGreaterThanOrEqual(1)
    expect(schedule.filter((d) => d.type === 'strength')).toHaveLength(2)
  })

  it('początkującemu nie planuje interwałów', () => {
    const schedule = scheduleFor({
      experience: 'beginner',
      availableDays: [1, 2, 3, 4, 5],
      equipment: ['home', 'running'],
    })
    for (const day of schedule) {
      if (day.type === 'run') expect(day.runVariant).toBe('easy')
    }
  })
})

// ════════════════════════════════════════════════════════════════════
//  Sesje siłowe
// ════════════════════════════════════════════════════════════════════

describe('strengthSession', () => {
  const pool = availableExercises(EXERCISES, profile({ equipment: ['gym', 'dumbbells', 'home'] }))
  const picked = selectForPatterns(pool, ['squat', 'hinge', 'horizontalPush', 'core'], rngFromSeed('s'))

  it('liczba serii idzie za objętością tygodnia', () => {
    const light = strengthSession('full', picked, weekLoad(0, 12, 'maintain'), 'intermediate', 90)
    const heavy = strengthSession('full', picked, weekLoad(2, 12, 'maintain'), 'intermediate', 90)
    const deload = strengthSession('full', picked, weekLoad(3, 12, 'maintain'), 'intermediate', 90)

    expect(heavy.exercises[0]?.sets.length).toBeGreaterThanOrEqual(
      light.exercises[0]?.sets.length as number,
    )
    expect(deload.exercises[0]?.sets.length).toBeLessThan(heavy.exercises[0]?.sets.length as number)
  })

  it('RPE rośnie z intensywnością i spada na deloadzie', () => {
    const week0 = strengthSession('full', picked, weekLoad(0, 12, 'maintain'), 'intermediate', 90)
    const week10 = strengthSession('full', picked, weekLoad(10, 12, 'maintain'), 'intermediate', 90)
    const deload = strengthSession('full', picked, weekLoad(3, 12, 'maintain'), 'intermediate', 90)

    const rpe = (s: StrengthPayload) => s.exercises[0]?.sets[0]?.targetRpe as number
    expect(rpe(week10)).toBeGreaterThan(rpe(week0))
    expect(rpe(deload)).toBeLessThan(rpe(week0))
  })

  it('RPE nigdy nie przekracza 9,5', () => {
    for (let week = 0; week < 24; week++) {
      const session = strengthSession('full', picked, weekLoad(week, 24, 'maintain'), 'advanced', 120)
      for (const exercise of session.exercises) {
        for (const set of exercise.sets) {
          expect(set.targetRpe).toBeLessThanOrEqual(9.5)
        }
      }
    }
  })

  it('dociska sesję do budżetu czasowego', () => {
    const short = strengthSession('full', picked, weekLoad(2, 12, 'maintain'), 'advanced', 30)
    const long = strengthSession('full', picked, weekLoad(2, 12, 'maintain'), 'advanced', 120)
    expect(short.estimatedMinutes).toBeLessThan(long.estimatedMinutes)
    expect(short.exercises.length).toBeLessThanOrEqual(long.exercises.length)
  })

  it('nigdy nie schodzi poniżej trzech ćwiczeń ani dwóch serii', () => {
    const minimal = strengthSession('full', picked, weekLoad(0, 12, 'maintain'), 'advanced', 10)
    expect(minimal.exercises.length).toBeGreaterThanOrEqual(3)
    for (const exercise of minimal.exercises) {
      expect(exercise.sets.length).toBeGreaterThanOrEqual(2)
    }
  })

  it('ciężar zostaje nieznany — wypełni go progresja z logów', () => {
    const session = strengthSession('full', picked, weekLoad(0, 12, 'maintain'), 'intermediate', 90)
    for (const exercise of session.exercises) {
      for (const set of exercise.sets) {
        expect(set.weightKg).toBeNull()
      }
    }
  })

  it('powtórzenia i przerwy zgadzają się ze schematem poziomu', () => {
    const session = strengthSession('full', picked, weekLoad(0, 12, 'maintain'), 'beginner', 120)
    expect(session.exercises[0]?.sets[0]?.reps).toBe(SCHEMES.beginner.reps)
    expect(session.exercises[0]?.restSec).toBe(SCHEMES.beginner.restSec)
  })

  it('estimateMinutes uwzględnia rozgrzewkę', () => {
    expect(estimateMinutes([])).toBeGreaterThan(0)
  })
})

// ════════════════════════════════════════════════════════════════════
//  Cardio
// ════════════════════════════════════════════════════════════════════

describe('runSession', () => {
  it('bieg spokojny to strefa 2 bez interwałów', () => {
    const easy = runSession('intermediate', weekLoad(0, 12, 'maintain'), 'easy')
    expect(easy.zone).toBe(2)
    expect(easy.intervals).toBeNull()
  })

  it('interwały to strefa 4 z opisem odcinków', () => {
    const intervals = runSession('intermediate', weekLoad(0, 12, 'maintain'), 'intervals')
    expect(intervals.zone).toBe(4)
    expect(intervals.intervals).toMatch(/\d+×400 m/)
    expect(intervals.targetPaceSecPerKm).toBeLessThan(
      runSession('intermediate', weekLoad(0, 12, 'maintain'), 'easy').targetPaceSecPerKm,
    )
  })

  it('dystanse są zaokrąglone do 100 m', () => {
    for (let week = 0; week < 12; week++) {
      for (const variant of ['easy', 'intervals'] as const) {
        const session = runSession('advanced', weekLoad(week, 12, 'maintain'), variant)
        expect(session.distanceM % 100, `tydzień ${week} ${variant}`).toBe(0)
      }
    }
  })

  it('deload skraca bieg', () => {
    const hard = runSession('intermediate', weekLoad(2, 12, 'maintain'), 'easy')
    const deload = runSession('intermediate', weekLoad(3, 12, 'maintain'), 'easy')
    expect(deload.distanceM).toBeLessThan(hard.distanceM)
  })

  it('dystans narasta między blokami', () => {
    const block0 = runSession('intermediate', weekLoad(0, 12, 'maintain'), 'easy')
    const block2 = runSession('intermediate', weekLoad(8, 12, 'maintain'), 'easy')
    expect(block2.distanceM).toBeGreaterThan(block0.distanceM)
  })

  it('tempo poprawia się przy wyższej intensywności (mniej sekund na km)', () => {
    const early = runSession('intermediate', weekLoad(0, 12, 'maintain'), 'easy')
    const late = runSession('intermediate', weekLoad(10, 12, 'maintain'), 'easy')
    expect(late.targetPaceSecPerKm).toBeLessThan(early.targetPaceSecPerKm)
  })

  it('czas trwania zgadza się z dystansem i tempem', () => {
    const easy = runSession('advanced', weekLoad(0, 12, 'maintain'), 'easy')
    expect(easy.durationSec).toBe(Math.round((easy.distanceM / 1000) * easy.targetPaceSecPerKm))
  })

  it('początkujący biega krócej niż zaawansowany', () => {
    const load = weekLoad(0, 12, 'maintain')
    expect(runSession('beginner', load, 'easy').distanceM).toBeLessThan(
      runSession('advanced', load, 'easy').distanceM,
    )
  })
})

describe('runSession z punktem wyjścia użytkowniczki', () => {
  const load = weekLoad(0, 12, 'maintain')
  // Biega 5 km w tempie 6:30/km.
  const baseline = { distanceM: 5000, paceSecPerKm: 390 }

  it('bierze dystans z podanych danych, nie z presetu doświadczenia', () => {
    const withBaseline = runSession('advanced', load, 'easy', baseline)
    const preset = runSession('advanced', load, 'easy')
    expect(withBaseline.distanceM).toBe(5000)
    expect(withBaseline.distanceM).not.toBe(preset.distanceM)
  })

  it('bieg spokojny jest WOLNIEJSZY od podanego tempa', () => {
    // Podane tempo to tempo z wysiłkiem. Strefa 2 musi być od niego wolniejsza,
    // inaczej „spokojny" bieg byłby co tydzień biegiem na czas.
    const easy = runSession('intermediate', load, 'easy', baseline)
    expect(easy.targetPaceSecPerKm).toBeGreaterThan(baseline.paceSecPerKm)
    expect(easy.zone).toBe(2)
  })

  it('interwały są SZYBSZE od podanego tempa', () => {
    const intervals = runSession('intermediate', load, 'intervals', baseline)
    expect(intervals.targetPaceSecPerKm).toBeLessThan(baseline.paceSecPerKm)
    expect(intervals.zone).toBe(4)
  })

  it('tempo poprawia się w kolejnych blokach', () => {
    const early = runSession('intermediate', weekLoad(0, 12, 'maintain'), 'easy', baseline)
    const late = runSession('intermediate', weekLoad(10, 12, 'maintain'), 'easy', baseline)
    expect(late.targetPaceSecPerKm).toBeLessThan(early.targetPaceSecPerKm)
  })
})

describe('swimSession z punktem wyjścia użytkowniczki', () => {
  const load = weekLoad(0, 12, 'maintain')
  // Przepływa 10 długości basenu 25 m = 250 m ciągiem, klasykiem.
  const baseline = { laps: 10, poolLengthM: 25 as const, stroke: 'breaststroke' as const }

  it('dystans sesji wynika z tego, ile przepływa ciągiem', () => {
    const session = swimSession('beginner', load, baseline)
    // Praca w seriach pozwala pokryć więcej niż bez przerwy.
    expect(session.distanceM).toBeGreaterThan(250)
    expect(session.distanceM % 50).toBe(0)
  })

  it('używa stylu, który podała — nie zgaduje z doświadczenia', () => {
    expect(swimSession('advanced', load, baseline).stroke).toBe('breaststroke')
    // Bez danych wraca do presetu.
    expect(swimSession('advanced', load).stroke).toBe('freestyle')
  })

  it('serie to długości „tam i z powrotem"', () => {
    const session = swimSession('intermediate', load, baseline)
    expect(session.sets).toBe(Math.round(session.distanceM / (baseline.poolLengthM * 2)))
  })

  it('basen 50 m daje dwa razy większy dystans przy tej samej liczbie długości', () => {
    const short = swimSession('intermediate', load, { ...baseline, poolLengthM: 25 })
    const long = swimSession('intermediate', load, { ...baseline, poolLengthM: 50 })
    expect(long.distanceM).toBeGreaterThan(short.distanceM * 1.8)
  })

  it('deload skraca dystans także przy własnych danych', () => {
    expect(swimSession('intermediate', weekLoad(3, 12, 'maintain'), baseline).distanceM).toBeLessThan(
      swimSession('intermediate', weekLoad(2, 12, 'maintain'), baseline).distanceM,
    )
  })
})

describe('swimSession', () => {
  it('dystans jest wielokrotnością długości basenu', () => {
    // Wielokrotność długości basenu, nie okrągłych 50 m: w basenie 25 m
    // dystans 825 m jest wykonalny, a wymuszanie kroku 50 m nie ma sensu.
    for (let week = 0; week < 12; week++) {
      const short = swimSession('intermediate', weekLoad(week, 12, 'maintain'), {
        laps: 20,
        poolLengthM: 25,
        stroke: 'freestyle',
      })
      expect(short.distanceM % 25, `25 m, tydzień ${week}`).toBe(0)

      const long = swimSession('intermediate', weekLoad(week, 12, 'maintain'), {
        laps: 10,
        poolLengthM: 50,
        stroke: 'freestyle',
      })
      expect(long.distanceM % 50, `50 m, tydzień ${week}`).toBe(0)
    }
  })

  it('początkujący dostaje dowolny styl, wyżej kraul', () => {
    const load = weekLoad(0, 12, 'maintain')
    expect(swimSession('beginner', load).stroke).toBe('any')
    expect(swimSession('advanced', load).stroke).toBe('freestyle')
  })

  it('deload skraca dystans', () => {
    expect(swimSession('intermediate', weekLoad(3, 12, 'maintain')).distanceM).toBeLessThan(
      swimSession('intermediate', weekLoad(2, 12, 'maintain')).distanceM,
    )
  })

  it('liczba serii mieści się w rozsądnym zakresie', () => {
    for (const experience of ['beginner', 'intermediate', 'advanced'] as const) {
      for (let week = 0; week < 12; week++) {
        const session = swimSession(experience, weekLoad(week, 12, 'maintain'))
        expect(session.sets, `${experience} tydzień ${week}`).toBeGreaterThanOrEqual(4)
        expect(session.sets, `${experience} tydzień ${week}`).toBeLessThanOrEqual(16)
      }
    }
  })

  it('KRYTYCZNE: dystans dzieli się na serie bez reszty, w całych długościach', () => {
    // Dwie regresje naraz: (1) przycięcie serii dawało „2200 m, 20 serii
    // po 50 m" = 1000 m; (2) dzielenie zaokrąglonego dystansu dawało 170 m
    // na serię, czyli 6,8 długości basenu — odcinek niewykonalny.
    for (const poolLengthM of [25, 50] as const) {
      for (const laps of [6, 10, 20, 40]) {
        for (let week = 0; week < 12; week++) {
          const session = swimSession('intermediate', weekLoad(week, 12, 'maintain'), {
            laps,
            poolLengthM,
            stroke: 'freestyle',
          })
          const label = `basen ${poolLengthM} m, ${laps} dł., tydzień ${week}`
          const perSet = session.distanceM / session.sets
          expect(Number.isInteger(perSet), `${label}: ${perSet} m na serię`).toBe(true)
          expect(perSet % poolLengthM, `${label}: ${perSet} m na serię`).toBe(0)
          expect(session.sets, label).toBeGreaterThanOrEqual(4)
          expect(session.sets, label).toBeLessThanOrEqual(16)
        }
      }
    }
  })
})

// ════════════════════════════════════════════════════════════════════
//  Generator planu
// ════════════════════════════════════════════════════════════════════

describe('generatePlan', () => {
  // 2026-08-01 to SOBOTA, czyli pierwszy dzień tygodnia w tej aplikacji —
  // plan nie ma wtedy częściowego pierwszego tygodnia.
  const START = '2026-08-01'

  function plan(patch: Partial<Profile> = {}, weeks?: number) {
    return generatePlan({
      profile: profile({ equipment: ['gym', 'dumbbells', 'home', 'running'], ...patch }),
      startDate: START,
      exercises: EXERCISES,
      ...(weeks === undefined ? {} : { weeks }),
      seed: 'plan-test',
    })
  }

  it('domyślnie generuje dwa pełne tygodnie', () => {
    // Dwa tygodnie, bo dalsze i tak wynikają z tego, co zostanie zalogowane —
    // dłuższy horyzont byłby wydrukiem założeń, nie planem.
    const result = plan()
    expect(DEFAULT_PLAN_WEEKS).toBe(2)
    expect(result.weeks).toBe(DEFAULT_PLAN_WEEKS)
    expect(result.sessions).toHaveLength(DEFAULT_PLAN_WEEKS * 7)
  })

  it('pierwszym dniem tygodnia planu jest sobota', () => {
    const result = plan({}, 4)
    for (const weekIndex of [0, 1, 2, 3]) {
      const week = result.sessions.filter((s) => s.weekIndex === weekIndex)
      const first = week.reduce((earliest, s) => (s.date < earliest.date ? s : earliest), week[0]!)
      expect(isoWeekday(first.date), `tydzień ${weekIndex}`).toBe(6)
    }
  })

  it('dzień tygodnia każdej sesji zgadza się z jej datą', () => {
    const result = plan()
    expect(verifyWeekdayAlignment(result)).toBe(true)
    for (const session of result.sessions) {
      expect(isoWeekday(session.date)).toBe(session.dayOfWeek)
    }
  })

  it('nie tworzy sesji przed datą startu', () => {
    // Środa — pierwszy tydzień musi być częściowy.
    const partial = generatePlan({
      profile: profile({ equipment: ['gym', 'running'], availableDays: [1, 3, 5] }),
      startDate: '2026-08-05',
      exercises: EXERCISES,
      seed: 'partial',
    })
    expect(partial.sessions.every((s) => s.date >= '2026-08-05')).toBe(true)
    expect(partial.sessions.length).toBeLessThan(DEFAULT_PLAN_WEEKS * 7)
  })

  it('zawiera tygodnie deloadu', () => {
    // Deload wypada w co czwartym tygodniu, więc widać go dopiero na planie
    // dłuższym niż domyślne dwa tygodnie. W planach dwutygodniowych rytm
    // podtrzymuje `blockOffsetWeeks` przy odnowieniu — patrz `planRepo`.
    const phases = new Set(plan({}, 12).sessions.map((s) => s.phase))
    expect(phases.has('accumulation')).toBe(true)
    expect(phases.has('deload')).toBe(true)
  })

  it('KRYTYCZNE: ograniczenie dna miednicy wyklucza ćwiczenia z parciem tłoczni', () => {
    const result = plan({
      injuries: ['pelvicFloor'],
      equipment: ['gym', 'dumbbells', 'home'],
      emphasis: 'lowerBody',
      availableDays: [1, 2, 4, 5],
    })

    const usedIds = new Set<string>()
    for (const session of result.sessions) {
      if (session.payload.kind !== 'strength') continue
      for (const exercise of session.payload.exercises) usedIds.add(exercise.exerciseId)
    }
    expect(usedIds.size).toBeGreaterThan(0)

    for (const id of usedIds) {
      const exercise = EXERCISES.find((e) => e.id === id)
      expect(exercise?.contraindications, id).not.toContain('pelvicFloor')
    }
    // Mimo wykluczeń sesja biodrowo-pośladkowa nadal ma z czego się złożyć.
    expect(usedIds.has('hip-thrust') || usedIds.has('glute-bridge')).toBe(true)
  })

  it('sesja biodrowo-pośladkowa ma pełny zestaw wzorców', () => {
    const result = plan({
      emphasis: 'lowerBody',
      equipment: ['gym', 'dumbbells', 'home'],
      availableDays: [1, 2, 4, 5],
    })
    const glutesSession = result.sessions.find(
      (s) => s.payload.kind === 'strength' && (s.payload as StrengthPayload).focus === 'glutes',
    )
    expect(glutesSession).toBeDefined()
    const payload = glutesSession?.payload as StrengthPayload
    expect(payload.exercises.length).toBeGreaterThanOrEqual(4)
    // Musi zawierać izolację pośladków, nie tylko duże ruchy.
    const hasGluteIsolation = payload.exercises.some((e) => {
      const meta = EXERCISES.find((x) => x.id === e.exerciseId)
      return meta?.pattern === 'isolation' && meta.primary.includes('glutes')
    })
    expect(hasGluteIsolation).toBe(true)
  })

  it('KRYTYCZNE: nie używa ćwiczenia z przeciwwskazaniem do zgłoszonej kontuzji', () => {
    const injuries = ['knee', 'lowerBack'] as const
    const result = plan({ injuries: [...injuries], equipment: ['gym', 'dumbbells', 'home'] })

    const usedIds = new Set<string>()
    for (const session of result.sessions) {
      if (session.payload.kind !== 'strength') continue
      for (const exercise of session.payload.exercises) usedIds.add(exercise.exerciseId)
    }
    expect(usedIds.size).toBeGreaterThan(0)

    for (const id of usedIds) {
      const exercise = EXERCISES.find((e) => e.id === id)
      expect(exercise, id).toBeDefined()
      for (const injury of injuries) {
        expect(exercise?.contraindications, `${id} vs ${injury}`).not.toContain(injury)
      }
    }
  })

  it('ostrzega, gdy sprzęt i kontuzje nie pokrywają wzorców ruchowych', () => {
    // Sam dom plus kontuzje nadgarstka, barku, kolana i stawu skokowego
    // kasują wszystkie warianty pchania, ciągnięcia poziomego i przysiadu.
    const result = plan({
      injuries: ['wrist', 'shoulder', 'knee', 'ankle'],
      equipment: ['home'],
    })
    expect(result.warnings.length).toBeGreaterThan(0)
  })

  it('ostrzega, gdy reguła odstępów odebrała zaplanowaną sesję', () => {
    // Pięć dni pod rząd bez sprzętu cardio: reguła „max 2 ciężkie z rzędu"
    // musi odebrać sesje — i powiedzieć o tym wprost.
    const result = plan({
      availableDays: [1, 2, 3, 4, 5],
      activityLevel: 'high',
      experience: 'intermediate', // 5 sesji
      equipment: ['gym', 'dumbbells', 'home'],
    })
    expect(result.warnings.join(' ')).toMatch(/Zaplanowano \d+ z 5 sesji/)
  })

  it('nie ostrzega o cardio, gdy obie dyscypliny weszły', () => {
    const result = plan({
      equipment: ['gym', 'dumbbells', 'home', 'running', 'pool'],
      availableDays: [1, 2, 4, 5],
    })
    expect(result.warnings.join(' ')).not.toMatch(/nie weszło do planu/)
  })

  it('ostrzega, gdy zaznaczonych dni jest mniej niż wyliczonych sesji', () => {
    const result = plan({
      availableDays: [1, 4],
      activityLevel: 'veryHigh',
      experience: 'advanced', // 6 sesji
      equipment: ['gym', 'dumbbells', 'home', 'running'],
    })
    expect(result.warnings.join(' ')).toMatch(/daje 6 sesji w tygodniu, ale zaznaczyłaś 2 dni/)
  })

  it('nie ostrzega, gdy wszystkie zaplanowane sesje weszły do planu', () => {
    const result = plan({
      availableDays: [1, 2, 4, 5],
      equipment: ['gym', 'dumbbells', 'home', 'running'],
    })
    expect(result.warnings.join(' ')).not.toMatch(/Zaplanowano/)
  })

  it('bez dostępnych ćwiczeń zamienia sesje siłowe na odpoczynek i ostrzega', () => {
    const result = generatePlan({
      profile: profile({ equipment: ['running'], availableDays: [1, 3, 5] }),
      startDate: START,
      exercises: EXERCISES,
      seed: 'no-gear',
    })
    expect(result.sessions.some((s) => s.type === 'strength')).toBe(false)
    expect(result.sessions.some((s) => s.type === 'run')).toBe(true)
  })

  it('struktura tygodnia jest stała przez cały plan', () => {
    // Bez tego nie da się śledzić progresji na tych samych ćwiczeniach.
    const result = plan({}, 12)
    const week0 = result.sessions.filter((s) => s.weekIndex === 0)
    const week5 = result.sessions.filter((s) => s.weekIndex === 5)
    expect(week5.map((s) => `${s.dayOfWeek}:${s.type}`)).toEqual(
      week0.map((s) => `${s.dayOfWeek}:${s.type}`),
    )
  })

  it('te same ćwiczenia wracają w kolejnych tygodniach', () => {
    const result = plan({}, 12)
    const idsFor = (week: number) =>
      result.sessions
        .filter((s) => s.weekIndex === week && s.payload.kind === 'strength')
        .flatMap((s) => (s.payload as StrengthPayload).exercises.map((e) => e.exerciseId))
    expect(idsFor(4)).toEqual(idsFor(0))
  })

  it('cel „zawody" liczy długość planu wstecz od daty startu', () => {
    const result = generatePlan({
      profile: profile({
        goal: 'event',
        eventDate: '2026-10-05', // 65 dni od soboty 2026-08-01 → 10 tygodni
        equipment: ['gym', 'running'],
      }),
      startDate: START,
      exercises: EXERCISES,
      seed: 'event',
    })
    expect(result.weeks).toBe(10)
    const lastWeekPhases = result.sessions
      .filter((s) => s.weekIndex === result.weeks - 1)
      .map((s) => s.phase)
    expect(new Set(lastWeekPhases)).toEqual(new Set(['taper']))
  })

  it('ostrzega o dacie zawodów w przeszłości', () => {
    const result = generatePlan({
      profile: profile({ goal: 'event', eventDate: '2026-01-01', equipment: ['gym'] }),
      startDate: START,
      exercises: EXERCISES,
      seed: 'past-event',
    })
    expect(result.weeks).toBe(DEFAULT_PLAN_WEEKS)
    expect(result.warnings.join(' ')).toContain('przeszłości')
  })

  it('jest deterministyczny dla tego samego ziarna', () => {
    const a = plan()
    const b = plan()
    expect(JSON.stringify(a.sessions)).toBe(JSON.stringify(b.sessions))
  })

  it('nextTrainingSession pomija dni odpoczynku', () => {
    const result = plan({ availableDays: [1, 3, 5] })
    // 2026-08-04 to wtorek — dzień wolny w tym rozkładzie.
    const next = nextTrainingSession(result, '2026-08-04')
    expect(next).not.toBeNull()
    expect(next?.type).not.toBe('rest')
    expect(next?.date).toBe('2026-08-05')
  })

  it('sesje cardio mają poprawny typ payloadu', () => {
    const result = plan({ equipment: ['gym', 'running', 'pool'], goal: 'conditioning' })
    for (const session of result.sessions) {
      if (session.type === 'run') expect((session.payload as RunPayload).kind).toBe('run')
      if (session.type === 'swim') expect((session.payload as SwimPayload).kind).toBe('swim')
      if (session.type === 'rest') expect(session.payload.kind).toBe('rest')
    }
  })
})

// ════════════════════════════════════════════════════════════════════
//  Progresja z danych
// ════════════════════════════════════════════════════════════════════

describe('evaluateProgression', () => {
  it('plan wykonany przy RPE ≤ 8 → dokładamy obciążenie', () => {
    const result = evaluateProgression({
      planned: plannedSets(4, 8, 80),
      logged: [setLog(8, 80, 7), setLog(8, 80, 7.5), setLog(8, 80, 8), setLog(8, 80, 8)],
      pattern: 'horizontalPush',
    })
    expect(result.verdict).toBe('advance')
    expect(result.suggestedWeightKg).toBe(82.5)
  })

  it('dolne partie dostają skok procentowy, nie stały', () => {
    const result = evaluateProgression({
      planned: plannedSets(4, 6, 140),
      logged: [setLog(6, 140, 7), setLog(6, 140, 7), setLog(6, 140, 8), setLog(6, 140, 8)],
      pattern: 'squat',
    })
    // 5% z 140 kg = 7 kg → zaokrąglone do 7,5 kg
    expect(result.verdict).toBe('advance')
    expect(result.suggestedWeightKg).toBe(147.5)
  })

  it('plan wykonany, ale przy zbyt wysokim RPE → powtarzamy tydzień', () => {
    const result = evaluateProgression({
      planned: plannedSets(4, 8, 80),
      logged: [setLog(8, 80, 9), setLog(8, 80, 9.5), setLog(8, 80, 9.5), setLog(8, 80, 10)],
      pattern: 'horizontalPush',
    })
    expect(result.verdict).toBe('hold')
    expect(result.suggestedWeightKg).toBe(80)
  })

  it('niepełna liczba serii → powtarzamy tydzień', () => {
    const result = evaluateProgression({
      planned: plannedSets(4, 8, 80),
      logged: [setLog(8, 80, 7), setLog(8, 80, 7)],
      pattern: 'horizontalPush',
    })
    expect(result.verdict).toBe('hold')
    expect(result.reason).toContain('2 z 4')
  })

  it('powtórzenia poniżej zakresu → cofamy obciążenie', () => {
    const result = evaluateProgression({
      planned: plannedSets(4, 8, 100),
      logged: [setLog(8, 100, 9), setLog(6, 100, 10), setLog(4, 100, 10), setLog(4, 100, 10)],
      pattern: 'horizontalPush',
    })
    expect(result.verdict).toBe('regress')
    expect(result.suggestedWeightKg).toBe(90)
  })

  it('brak logów → nic nie zmieniamy', () => {
    const result = evaluateProgression({
      planned: plannedSets(4, 8, 80),
      logged: [],
      pattern: 'squat',
    })
    expect(result.verdict).toBe('hold')
    expect(result.suggestedWeightKg).toBeNull()
  })

  it('brak RPE w logach nie blokuje progresji', () => {
    const result = evaluateProgression({
      planned: plannedSets(3, 10, 60),
      logged: [setLog(10, 60), setLog(10, 60), setLog(10, 60)],
      pattern: 'horizontalPull',
    })
    expect(result.verdict).toBe('advance')
    expect(result.suggestedWeightKg).toBe(62.5)
  })

  it('masa własna: progresja idzie w powtórzenia, nie w kilogramy', () => {
    const result = evaluateProgression({
      planned: plannedSets(3, 12, null),
      logged: [setLog(12, null, 7), setLog(12, null, 7), setLog(12, null, 8)],
      pattern: 'core',
    })
    expect(result.verdict).toBe('advance')
    expect(result.suggestedWeightKg).toBeNull()

    const next = applyProgression(plannedSets(3, 12, null), result)
    expect(next.every((s) => s.reps === 13)).toBe(true)
    expect(next.every((s) => s.weightKg === null)).toBe(true)
  })

  it('sugerowany ciężar jest zawsze wielokrotnością kroku', () => {
    for (const weight of [37, 52.5, 61, 103, 137]) {
      const result = evaluateProgression({
        planned: plannedSets(3, 8, weight),
        logged: [setLog(8, weight, 7), setLog(8, weight, 7), setLog(8, weight, 7)],
        pattern: 'squat',
      })
      const suggested = result.suggestedWeightKg as number
      expect(suggested % WEIGHT_STEP_KG, `${weight} kg → ${suggested}`).toBe(0)
    }
  })

  it('applyProgression nakłada ciężar na wszystkie serie', () => {
    const result = evaluateProgression({
      planned: plannedSets(4, 8, 80),
      logged: [setLog(8, 80, 7), setLog(8, 80, 7), setLog(8, 80, 7), setLog(8, 80, 7)],
      pattern: 'horizontalPush',
    })
    const next = applyProgression(plannedSets(4, 8, 80), result)
    expect(next.every((s) => s.weightKg === 82.5)).toBe(true)
  })
})

describe('trainingVolumeKg', () => {
  it('sumuje ciężar × powtórzenia', () => {
    expect(trainingVolumeKg([setLog(8, 80), setLog(8, 80), setLog(6, 90)])).toBe(8 * 80 * 2 + 6 * 90)
  })

  it('ćwiczenia z masą własną nie wnoszą objętości w kilogramach', () => {
    expect(trainingVolumeKg([setLog(12, null), setLog(12, null)])).toBe(0)
  })
})
