import { describe, expect, it } from 'vitest'
import type { Exercise, SessionLog, SessionStatus, SetLog } from '../types'
import { EXERCISES } from '@/data/exercises'
import { rngFromSeed } from '../rng'
import { latestWorkingLoads, toWeightMap } from './history'
import { weekLoad } from './mesocycle'
import { selectForPatterns } from './exercises'
import { strengthSession } from './strength'
import { planTimeline } from './planGenerator'
import { WEIGHT_STEP_KG } from './progression'

const NOW = '2026-08-01T10:00:00.000Z'

function log(
  id: string,
  date: string,
  status: SessionStatus = 'done',
  deleted = false,
): SessionLog {
  return {
    id,
    plannedSessionId: null,
    date,
    type: 'strength',
    status,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: deleted ? NOW : null,
  }
}

function set(
  sessionLogId: string,
  exerciseId: string,
  setIndex: number,
  reps: number,
  weightKg: number | null,
  deleted = false,
): SetLog {
  return {
    id: `${sessionLogId}-${exerciseId}-${setIndex}`,
    sessionLogId,
    exerciseId,
    setIndex,
    reps,
    weightKg,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: deleted ? NOW : null,
  }
}

// ════════════════════════════════════════════════════════════════════
//  Odczyt dorobku z logu
// ════════════════════════════════════════════════════════════════════

describe('latestWorkingLoads', () => {
  it('bierze najcięższą serię z najnowszej sesji', () => {
    const logs = [log('l1', '2026-08-03'), log('l2', '2026-08-10')]
    const sets = [
      set('l1', 'bench-press', 0, 8, 100), // starsza sesja, cięższa
      set('l2', 'bench-press', 0, 8, 80),
      set('l2', 'bench-press', 1, 6, 85), // najnowsza sesja, najcięższa w niej
    ]

    const loads = latestWorkingLoads(logs, sets)
    // Rekord życiowy sprzed tygodnia nie jest ciężarem, od którego da się dziś zacząć.
    expect(loads.get('bench-press')?.weightKg).toBe(85)
    expect(loads.get('bench-press')?.date).toBe('2026-08-10')
    expect(loads.get('bench-press')?.reps).toBe(6)
  })

  it('rozdziela ćwiczenia niezależnie', () => {
    const logs = [log('l1', '2026-08-03'), log('l2', '2026-08-10')]
    const sets = [
      set('l1', 'back-squat', 0, 5, 140),
      set('l2', 'bench-press', 0, 8, 85),
    ]
    const loads = latestWorkingLoads(logs, sets)
    expect(loads.get('back-squat')?.weightKg).toBe(140)
    expect(loads.get('bench-press')?.weightKg).toBe(85)
  })

  it('pomija sesje oznaczone jako pominięte — nie odbyły się', () => {
    const logs = [log('l1', '2026-08-03'), log('l2', '2026-08-10', 'skipped')]
    const sets = [set('l1', 'bench-press', 0, 8, 80), set('l2', 'bench-press', 0, 8, 200)]
    expect(latestWorkingLoads(logs, sets).get('bench-press')?.weightKg).toBe(80)
  })

  it('uwzględnia sesje częściowo wykonane', () => {
    const logs = [log('l1', '2026-08-10', 'partial')]
    const sets = [set('l1', 'bench-press', 0, 6, 80)]
    expect(latestWorkingLoads(logs, sets).get('bench-press')?.weightKg).toBe(80)
  })

  it('pomija wycofane logi i wycofane serie', () => {
    const logs = [log('l1', '2026-08-03'), log('l2', '2026-08-10', 'done', true)]
    const sets = [
      set('l1', 'bench-press', 0, 8, 80),
      set('l2', 'bench-press', 0, 8, 200), // log wycofany
      set('l1', 'back-squat', 0, 5, 150, true), // seria wycofana
    ]
    const loads = latestWorkingLoads(logs, sets)
    expect(loads.get('bench-press')?.weightKg).toBe(80)
    expect(loads.has('back-squat')).toBe(false)
  })

  it('pomija ćwiczenia z masą własną', () => {
    const logs = [log('l1', '2026-08-10')]
    const sets = [set('l1', 'plank', 0, 30, null), set('l1', 'pushup', 0, 20, 0)]
    expect(latestWorkingLoads(logs, sets).size).toBe(0)
  })

  it('pomija serie bez pasującego logu', () => {
    const sets = [set('sierotka', 'bench-press', 0, 8, 80)]
    expect(latestWorkingLoads([], sets).size).toBe(0)
  })

  it('pusta historia daje pustą mapę', () => {
    expect(latestWorkingLoads([], []).size).toBe(0)
    expect(toWeightMap(new Map()).size).toBe(0)
  })

  it('toWeightMap zostawia sam ciężar', () => {
    const logs = [log('l1', '2026-08-10')]
    const sets = [set('l1', 'bench-press', 0, 8, 85)]
    expect(toWeightMap(latestWorkingLoads(logs, sets))).toEqual(new Map([['bench-press', 85]]))
  })
})

// ════════════════════════════════════════════════════════════════════
//  Zachowanie pozycji w mezocyklu
// ════════════════════════════════════════════════════════════════════

describe('weekLoad z przesunięciem bloków', () => {
  it('bez przesunięcia zachowuje dotychczasowe zachowanie', () => {
    expect(weekLoad(0, 12, 'maintain', 0)).toEqual(weekLoad(0, 12, 'maintain'))
  })

  it('przesunięcie 2 sprawia, że plan startuje w trzecim tygodniu akumulacji', () => {
    const first = weekLoad(0, 12, 'maintain', 2)
    expect(first.phase).toBe('accumulation')
    expect(first.weekInBlock).toBe(2)
    // Ten sam profil obciążenia, co tydzień 2 planu bez przesunięcia.
    expect(first.volumeFactor).toBe(weekLoad(2, 12, 'maintain').volumeFactor)
  })

  it('deload wypada w swoim terminie, nie trzy tygodnie później', () => {
    // Regeneracja w tygodniu 2 cyklu: deload ma przyjść już w kolejnym tygodniu.
    expect(weekLoad(1, 12, 'maintain', 2).phase).toBe('deload')
    // Bez przesunięcia deload byłby dopiero w tygodniu 3 nowego planu.
    expect(weekLoad(1, 12, 'maintain', 0).phase).toBe('accumulation')
  })

  it('rytm bloków biegnie dalej po deloadzie', () => {
    const afterDeload = weekLoad(2, 12, 'maintain', 2)
    expect(afterDeload.phase).toBe('accumulation')
    expect(afterDeload.blockIndex).toBe(1)
    expect(afterDeload.weekInBlock).toBe(0)
  })

  it('tapering liczy się od KOŃCA planu, nie od rytmu bloków', () => {
    // Inaczej przesunięcie mogłoby wypchnąć tapering poza plan.
    for (const offset of [0, 1, 2, 3]) {
      expect(weekLoad(10, 12, 'event', offset).phase).toBe('taper')
      expect(weekLoad(11, 12, 'event', offset).phase).toBe('taper')
      expect(weekLoad(9, 12, 'event', offset).phase).not.toBe('taper')
    }
  })
})

// ════════════════════════════════════════════════════════════════════
//  Zasilanie ciężarów w sesji
// ════════════════════════════════════════════════════════════════════

describe('strengthSession z ciężarami z historii', () => {
  const pool: Exercise[] = EXERCISES.filter((e) =>
    ['bench-press', 'back-squat', 'dumbbell-row', 'plank'].includes(e.id),
  )
  const picked = selectForPatterns(
    pool,
    ['horizontalPush', 'squat', 'horizontalPull', 'core'],
    rngFromSeed('seed'),
  )

  it('bez historii ciężar zostaje nieznany', () => {
    const session = strengthSession('full', picked, weekLoad(0, 12, 'maintain'), 'intermediate', 120)
    for (const exercise of session.exercises) {
      for (const s of exercise.sets) expect(s.weightKg).toBeNull()
    }
  })

  it('sadza ciężar z historii jako punkt startowy', () => {
    const known = new Map([
      ['bench-press', 85],
      ['back-squat', 140],
    ])
    const session = strengthSession(
      'full',
      picked,
      weekLoad(0, 12, 'maintain'),
      'intermediate',
      120,
      known,
    )
    const weightOf = (id: string) =>
      session.exercises.find((e) => e.exerciseId === id)?.sets[0]?.weightKg

    expect(weightOf('bench-press')).toBe(85)
    expect(weightOf('back-squat')).toBe(140)
    // Ćwiczenia bez historii zostają nieznane — nie zgadujemy.
    expect(weightOf('plank')).toBeNull()
  })

  it('ten sam ciężar trafia do wszystkich tygodni akumulacji', () => {
    // Plan nie zgaduje, o ile użytkownik urośnie — podniesie to progresja
    // z faktycznie zalogowanych serii.
    const known = new Map([['bench-press', 85]])
    for (const week of [0, 1, 2, 4, 8]) {
      const session = strengthSession(
        'full',
        picked,
        weekLoad(week, 12, 'maintain'),
        'intermediate',
        120,
        known,
      )
      const weight = session.exercises.find((e) => e.exerciseId === 'bench-press')?.sets[0]?.weightKg
      expect(weight, `tydzień ${week}`).toBe(85)
    }
  })

  it('deload obniża obciążenie o 10%, zaokrąglone do kroku', () => {
    const known = new Map([
      ['bench-press', 100],
      ['back-squat', 82.5],
    ])
    const deload = strengthSession(
      'full',
      picked,
      weekLoad(3, 12, 'maintain'),
      'intermediate',
      120,
      known,
    )
    const weightOf = (id: string) =>
      deload.exercises.find((e) => e.exerciseId === id)?.sets[0]?.weightKg

    expect(weightOf('bench-press')).toBe(90)
    // 82,5 × 0,9 = 74,25 → 75
    expect(weightOf('back-squat')).toBe(75)
    for (const exercise of deload.exercises) {
      for (const s of exercise.sets) {
        if (s.weightKg !== null) expect(s.weightKg % WEIGHT_STEP_KG).toBe(0)
      }
    }
  })

  it('tapering utrzymuje obciążenie — obniża się objętość, nie ciężar', () => {
    const known = new Map([['bench-press', 100]])
    const taper = strengthSession(
      'full',
      picked,
      weekLoad(11, 12, 'event'),
      'intermediate',
      120,
      known,
    )
    expect(taper.exercises.find((e) => e.exerciseId === 'bench-press')?.sets[0]?.weightKg).toBe(100)
  })

  it('ignoruje ciężary niedodatnie', () => {
    const session = strengthSession(
      'full',
      picked,
      weekLoad(0, 12, 'maintain'),
      'intermediate',
      120,
      new Map([['bench-press', 0]]),
    )
    expect(session.exercises.find((e) => e.exerciseId === 'bench-press')?.sets[0]?.weightKg).toBeNull()
  })

  it('ciężar trafia do każdej serii, nie tylko pierwszej', () => {
    const session = strengthSession(
      'full',
      picked,
      weekLoad(0, 12, 'maintain'),
      'intermediate',
      120,
      new Map([['bench-press', 85]]),
    )
    const sets = session.exercises.find((e) => e.exerciseId === 'bench-press')?.sets ?? []
    expect(sets.length).toBeGreaterThan(1)
    expect(sets.every((s) => s.weightKg === 85)).toBe(true)
  })
})

// ════════════════════════════════════════════════════════════════════
//  Kalendarz planu
// ════════════════════════════════════════════════════════════════════

describe('planTimeline', () => {
  // Start w środę — plan jest wyrównany do tygodni ISO, więc liczy się
  // od poniedziałku 2026-08-03. Ostatni dzień: +83 dni = 2026-10-25.
  const START = '2026-08-05'
  const WEEKS = 12

  it('wyrównuje początek do tygodnia ISO i liczy ostatni dzień', () => {
    const timeline = planTimeline(START, WEEKS, START)
    expect(timeline.weekStart).toBe('2026-08-03')
    expect(timeline.lastDate).toBe('2026-10-25')
  })

  it('wskazuje bieżący tydzień planu', () => {
    expect(planTimeline(START, WEEKS, '2026-08-05').currentWeekIndex).toBe(0)
    expect(planTimeline(START, WEEKS, '2026-08-10').currentWeekIndex).toBe(1)
    expect(planTimeline(START, WEEKS, '2026-09-07').currentWeekIndex).toBe(5)
  })

  it('rozpoznaje, że plan jeszcze się nie zaczął', () => {
    const timeline = planTimeline(START, WEEKS, '2026-08-04')
    expect(timeline.notStarted).toBe(true)
    expect(timeline.currentWeekIndex).toBeNull()
    expect(timeline.isFinished).toBe(false)
  })

  it('rozpoznaje ostatni tydzień planu', () => {
    const timeline = planTimeline(START, WEEKS, '2026-10-25')
    expect(timeline.isFinalWeek).toBe(true)
    expect(timeline.isFinished).toBe(false)
    expect(timeline.daysRemaining).toBe(0)
    expect(timeline.currentWeekIndex).toBe(WEEKS - 1)
  })

  it('KRYTYCZNE: rozpoznaje plan wyczerpany', () => {
    // Bez tego plan kończył się w ciszy — ekran „Dziś" pokazywał puste
    // miejsce zamiast propozycji odnowienia.
    const timeline = planTimeline(START, WEEKS, '2026-10-26')
    expect(timeline.isFinished).toBe(true)
    expect(timeline.currentWeekIndex).toBeNull()
    expect(timeline.daysRemaining).toBeLessThan(0)
    expect(timeline.isFinalWeek).toBe(false)
  })

  it('plan czterotygodniowy kończy się po 28 dniach', () => {
    expect(planTimeline('2026-08-03', 4, '2026-08-30').isFinished).toBe(false)
    expect(planTimeline('2026-08-03', 4, '2026-08-31').isFinished).toBe(true)
  })
})
