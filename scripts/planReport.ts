/**
 * Podgląd wygenerowanego planu treningowego.
 *
 * Testy pilnują niezmienników (kontuzje, reguły kolizji, periodyzacja), ale nie
 * powiedzą, czy plan wygląda jak plan. To narzędzie do tego służy.
 *
 *   npx vite-node scripts/planReport.ts
 *   npx vite-node scripts/planReport.ts intermediate cut 1,2,4,5
 */
import { EXERCISES_BY_ID, EXERCISES } from '@/data/exercises'
import { generatePlan } from '@/domain/training/planGenerator'
import type {
  Experience,
  Goal,
  Profile,
  RunPayload,
  StrengthPayload,
  SwimPayload,
  TrainingEmphasis,
  Weekday,
} from '@/domain/types'
import { SWIM_STROKE_LABELS, WEEKDAY_LABELS } from '@/lib/labels'

const [expArg, goalArg, daysArg, emphasisArg, targetArg] = process.argv.slice(2)
const experience = (expArg ?? 'intermediate') as Experience
const goal = (goalArg ?? 'cut') as Goal
const availableDays = (daysArg ?? '1,2,4,5')
  .split(',')
  .map((d) => Number(d.trim()) as Weekday)
const emphasis = (emphasisArg ?? 'balanced') as TrainingEmphasis
const weeklySessionTarget = Number(targetArg ?? availableDays.length)

const now = new Date().toISOString()
const profile: Profile = {
  id: 'preview',
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
  name: 'Podgląd',
  birthYear: 1996,
  sex: 'male',
  heightCm: 180,
  startWeightKg: 80,
  goal,
  activityLevel: 'moderate',
  experience,
  equipment: ['gym', 'dumbbells', 'home', 'running', 'pool'],
  availableDays,
  weeklySessionTarget,
  emphasis,
  sessionMinutes: 60,
  // Przykładowy punkt wyjścia: 5 km w tempie 6:30/km, 10 długości basenu 25 m.
  runBaseline: { distanceM: 5000, paceSecPerKm: 390 },
  swimBaseline: { laps: 10, poolLengthM: 25, stroke: 'breaststroke' },
  diet: { style: 'omnivore', allergens: [], dislikedTags: [], excludedProductIds: [] },
  cooking: { weekdayMinutes: 30, prepStyle: 'daily' },
  injuries: [],
  mealSplit: { breakfast: 0.25, lunch: 0.35, snack: 0.15, dinner: 0.25 },
  kcalOverride: null,
}

const plan = generatePlan({
  profile,
  startDate: '2026-08-03',
  exercises: EXERCISES,
  seed: 'podglad',
})

console.log(
  `\nPlan: ${plan.weeks} tyg. | ${experience} | ${goal} | nacisk: ${emphasis} | ` +
    `${weeklySessionTarget} treningi z dni: ${availableDays.map((d) => WEEKDAY_LABELS[d]).join(', ')}\n`,
)
if (plan.warnings.length > 0) {
  console.log('Ostrzeżenia:')
  for (const warning of plan.warnings) console.log(`  ! ${warning}`)
  console.log()
}

// Pokazujemy pierwszy tydzień akumulacji, ostatni tydzień bloku i deload —
// tam widać, czy periodyzacja faktycznie coś zmienia.
for (const weekIndex of [0, 2, 3, 8]) {
  const week = plan.sessions.filter((s) => s.weekIndex === weekIndex)
  const phase = week[0]?.phase ?? '?'
  console.log(`── Tydzień ${weekIndex + 1} (${phase}) ──────────────────────────────`)

  for (const session of week) {
    const label = WEEKDAY_LABELS[session.dayOfWeek].padEnd(4)

    if (session.payload.kind === 'strength') {
      const payload = session.payload as StrengthPayload
      console.log(`  ${label} SIŁA (${payload.focus}) — ~${payload.estimatedMinutes} min`)
      for (const exercise of payload.exercises) {
        const name = EXERCISES_BY_ID.get(exercise.exerciseId)?.name ?? exercise.exerciseId
        const first = exercise.sets[0]
        console.log(
          `         ${name.padEnd(32)} ${exercise.sets.length}×${first?.reps} ` +
            `@RPE ${first?.targetRpe}  przerwa ${exercise.restSec}s`,
        )
      }
    } else if (session.payload.kind === 'run') {
      const p = session.payload as RunPayload
      const pace = `${Math.floor(p.targetPaceSecPerKm / 60)}:${String(p.targetPaceSecPerKm % 60).padStart(2, '0')}`
      console.log(
        `  ${label} BIEG  ${(p.distanceM / 1000).toFixed(1)} km @ ${pace}/km, strefa ${p.zone}` +
          `${p.intervals ? `  [${p.intervals}]` : ''}`,
      )
    } else if (session.payload.kind === 'swim') {
      const p = session.payload as SwimPayload
      const perSet = Math.round(p.distanceM / p.sets)
      console.log(
        `  ${label} PŁYWANIE  ${p.distanceM} m = ${p.sets}×${perSet} m, ` +
          `${SWIM_STROKE_LABELS[p.stroke].toLowerCase()}, przerwa ${p.restSec}s`,
      )
    } else {
      console.log(`  ${label} —`)
    }
  }
  console.log()
}
