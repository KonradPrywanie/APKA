import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import type { PlannedSession, SessionStatus, SetLog } from '@/domain/types'
import { applyWeekProgression, planRepo, type ProgressionSummary } from '@/db/planRepo'
import { sessionLogRepo } from '@/db/repositories'
import { EXERCISES_BY_ID } from '@/lib/catalog'
import {
  formatDateLong,
  formatDistance,
  formatDuration,
  formatPace,
  sessionTitle,
} from '@/lib/format'
import {
  Badge,
  Button,
  Callout,
  Card,
  Field,
  NumberInput,
  SectionTitle,
  Spinner,
} from '@/components/ui'
import { Screen, ScreenHeader } from '@/app/AppShell'

interface SetDraft {
  reps: number | null
  weightKg: number | null
  rpe: number | null
}

type StrengthDraft = Record<string, SetDraft[]>

export function SessionScreen() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const navigate = useNavigate()

  const data = useLiveQuery(async () => {
    if (!sessionId) return { session: undefined, log: undefined, sets: [] as SetLog[] }
    const session = await planRepo.byId(sessionId)
    const log = session ? await sessionLogRepo.forPlannedSession(session.id) : undefined
    const sets = log ? await sessionLogRepo.setsForSession(log.id) : []
    return { session, log, sets }
  }, [sessionId])

  if (!data) return <Spinner />
  if (!data.session) {
    return (
      <Screen>
        <Callout tone="danger" title="Nie znaleziono sesji">
          Ta sesja nie istnieje albo plan został zregenerowany.
        </Callout>
        <Button variant="ghost" onClick={() => navigate('/plan')}>
          Wróć do planu
        </Button>
      </Screen>
    )
  }

  const session = data.session

  return (
    <Screen>
      <ScreenHeader
        title={sessionTitle(session)}
        subtitle={formatDateLong(session.date)}
        action={
          session.phase !== 'accumulation' ? (
            <Badge tone="accent">{session.phase === 'deload' ? 'deload' : 'tapering'}</Badge>
          ) : undefined
        }
      />

      {data.log ? (
        <LoggedView session={session} log={data.log} sets={data.sets} />
      ) : session.payload.kind === 'strength' ? (
        <StrengthForm session={session} />
      ) : session.payload.kind === 'run' || session.payload.kind === 'swim' ? (
        <CardioForm session={session} />
      ) : (
        <Callout>Dzień odpoczynku — nie ma czego logować.</Callout>
      )}
    </Screen>
  )
}

// ─────────────────────────────────────────── Widok zalogowanej sesji

function LoggedView({
  session,
  log,
  sets,
}: {
  session: PlannedSession
  log: NonNullable<Awaited<ReturnType<typeof sessionLogRepo.forPlannedSession>>>
  sets: readonly SetLog[]
}) {
  const byExercise = new Map<string, SetLog[]>()
  for (const set of sets) {
    const bucket = byExercise.get(set.exerciseId)
    if (bucket) bucket.push(set)
    else byExercise.set(set.exerciseId, [set])
  }

  const statusLabel: Record<SessionStatus, string> = {
    done: 'Wykonane',
    partial: 'Częściowo wykonane',
    skipped: 'Pominięte',
  }

  return (
    <>
      <Card>
        <SectionTitle hint={log.notes}>{statusLabel[log.status]}</SectionTitle>
        {[...byExercise.entries()].map(([exerciseId, exerciseSets]) => (
          <div key={exerciseId} className="mb-3 last:mb-0">
            <p className="font-medium">{EXERCISES_BY_ID.get(exerciseId)?.name ?? exerciseId}</p>
            <p className="text-sm text-[var(--color-text-dim)]">
              {exerciseSets
                .sort((a, b) => a.setIndex - b.setIndex)
                .map((s) => `${s.reps}${s.weightKg ? `×${s.weightKg} kg` : ''}`)
                .join('  ·  ')}
            </p>
          </div>
        ))}
        {sets.length === 0 && (
          <p className="text-sm text-[var(--color-text-dim)]">Bez zapisanych serii.</p>
        )}
      </Card>

      <Callout title="Wpis jest zapisany">
        Historia jest nienaruszalna — poprawka wycofuje ten wpis (zostaje w bazie ze
        znacznikiem usunięcia) i pozwala wprowadzić go ponownie.
      </Callout>

      <Button variant="ghost" onClick={() => sessionLogRepo.undoLog(log.id)}>
        Popraw wpis
      </Button>

      <ProgressionPanel planId={session.planId} targetWeekIndex={session.weekIndex + 1} />
    </>
  )
}

// ────────────────────────────────────────────── Formularz siłowy

function StrengthForm({ session }: { session: PlannedSession }) {
  const payload = session.payload.kind === 'strength' ? session.payload : null
  const navigate = useNavigate()
  const [draft, setDraft] = useState<StrengthDraft>({})
  const [busy, setBusy] = useState(false)

  // Prefill z planu: powtórzenia i ciężar takie, jak zaplanowane.
  useEffect(() => {
    if (!payload) return
    const initial: StrengthDraft = {}
    for (const exercise of payload.exercises) {
      initial[exercise.exerciseId] = exercise.sets.map((set) => ({
        reps: set.reps,
        weightKg: set.weightKg,
        rpe: null,
      }))
    }
    setDraft(initial)
  }, [session.id])

  if (!payload) return null

  function updateSet(exerciseId: string, index: number, patch: Partial<SetDraft>) {
    setDraft((current) => {
      const sets = current[exerciseId]
      if (!sets) return current
      const next = sets.map((set, i) => (i === index ? { ...set, ...patch } : set))
      return { ...current, [exerciseId]: next }
    })
  }

  async function save(status: SessionStatus) {
    setBusy(true)
    try {
      const setLogs: Omit<SetLog, 'id' | 'sessionLogId' | 'createdAt' | 'updatedAt' | 'deletedAt'>[] =
        []

      if (status !== 'skipped') {
        for (const [exerciseId, sets] of Object.entries(draft)) {
          sets.forEach((set, index) => {
            // Seria bez powtórzeń nie została wykonana — nie zapisujemy jej.
            if (set.reps === null || set.reps <= 0) return
            setLogs.push({
              exerciseId,
              setIndex: index,
              reps: set.reps,
              weightKg: set.weightKg,
              ...(set.rpe === null ? {} : { rpe: set.rpe }),
            })
          })
        }
      }

      await sessionLogRepo.record(
        {
          plannedSessionId: session.id,
          date: session.date,
          type: session.type,
          status,
        },
        setLogs,
      )

      // Domknięcie pętli: obciążenia kolejnego tygodnia liczymy z tego,
      // co właśnie zostało zapisane.
      await applyWeekProgression(session.planId, session.weekIndex + 1)
      navigate('/')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Callout>
        Wpisz, co faktycznie zrobiłeś. RPE (odczuwany wysiłek 1–10) jest opcjonalne, ale
        właśnie z niego wynika, czy w kolejnym tygodniu dokładamy obciążenie.
      </Callout>

      {payload.exercises.map((exercise) => {
        const meta = EXERCISES_BY_ID.get(exercise.exerciseId)
        const sets = draft[exercise.exerciseId] ?? []
        return (
          <Card key={exercise.exerciseId}>
            <SectionTitle
              hint={`Plan: ${exercise.sets.length}×${exercise.sets[0]?.reps} @ RPE ${exercise.sets[0]?.targetRpe} · przerwa ${exercise.restSec} s`}
            >
              {meta?.name ?? exercise.exerciseId}
            </SectionTitle>

            {meta && meta.cues.length > 0 && (
              <ul className="mb-3 grid gap-0.5 text-xs text-[var(--color-text-dim)]">
                {meta.cues.map((cue) => (
                  <li key={cue}>• {cue}</li>
                ))}
              </ul>
            )}

            <div className="grid gap-2">
              <div className="grid grid-cols-[2rem_1fr_1fr_1fr] items-center gap-2 text-xs text-[var(--color-text-dim)]">
                <span>#</span>
                <span>Powt.</span>
                <span>Ciężar</span>
                <span>RPE</span>
              </div>
              {sets.map((set, index) => (
                <div
                  key={index}
                  className="grid grid-cols-[2rem_1fr_1fr_1fr] items-center gap-2"
                >
                  <span className="text-sm text-[var(--color-text-dim)]">{index + 1}</span>
                  <NumberInput
                    value={set.reps}
                    onChange={(reps) => updateSet(exercise.exerciseId, index, { reps })}
                    min={0}
                    max={100}
                  />
                  <NumberInput
                    value={set.weightKg}
                    onChange={(weightKg) => updateSet(exercise.exerciseId, index, { weightKg })}
                    min={0}
                    max={400}
                    step={2.5}
                    placeholder="—"
                  />
                  <NumberInput
                    value={set.rpe}
                    onChange={(rpe) => updateSet(exercise.exerciseId, index, { rpe })}
                    min={1}
                    max={10}
                    step={0.5}
                    placeholder="—"
                  />
                </div>
              ))}
            </div>
          </Card>
        )
      })}

      <SaveButtons busy={busy} onSave={save} />
    </>
  )
}

// ────────────────────────────────────────────── Formularz cardio

function CardioForm({ session }: { session: PlannedSession }) {
  const navigate = useNavigate()
  const payload = session.payload
  const planned =
    payload.kind === 'run'
      ? { distanceM: payload.distanceM, durationSec: payload.durationSec }
      : payload.kind === 'swim'
        ? { distanceM: payload.distanceM, durationSec: 0 }
        : { distanceM: 0, durationSec: 0 }

  const [distanceM, setDistanceM] = useState<number | null>(planned.distanceM)
  const [durationMin, setDurationMin] = useState<number | null>(
    planned.durationSec > 0 ? Math.round(planned.durationSec / 60) : null,
  )
  const [avgHr, setAvgHr] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  async function save(status: SessionStatus) {
    setBusy(true)
    try {
      const durationSec = (durationMin ?? 0) * 60
      if (status === 'skipped' || !distanceM) {
        await sessionLogRepo.record({
          plannedSessionId: session.id,
          date: session.date,
          type: session.type,
          status,
        })
      } else {
        await sessionLogRepo.recordCardio(
          {
            plannedSessionId: session.id,
            date: session.date,
            type: session.type,
            status,
            ...(durationMin === null ? {} : { durationMin }),
          },
          {
            distanceM,
            durationSec,
            ...(avgHr === null ? {} : { avgHr }),
          },
        )
      }
      navigate('/')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Card>
        <SectionTitle>Plan</SectionTitle>
        {payload.kind === 'run' && (
          <ul className="grid gap-1 text-sm">
            <li>Dystans: {formatDistance(payload.distanceM)}</li>
            <li>Tempo: {formatPace(payload.targetPaceSecPerKm)} /km</li>
            <li>Czas: {formatDuration(payload.durationSec)}</li>
            <li>Strefa tętna: {payload.zone}</li>
            {payload.intervals && <li>Odcinki: {payload.intervals}</li>}
          </ul>
        )}
        {payload.kind === 'swim' && (
          <ul className="grid gap-1 text-sm">
            <li>Dystans: {payload.distanceM} m</li>
            <li>Serie: {payload.sets}</li>
            <li>Przerwa: {payload.restSec} s</li>
          </ul>
        )}
      </Card>

      <Card>
        <SectionTitle hint="Wpisz, co faktycznie wyszło.">Wykonanie</SectionTitle>
        <div className="grid gap-3">
          <Field label="Dystans">
            <NumberInput
              value={distanceM}
              onChange={setDistanceM}
              min={0}
              max={100000}
              step={100}
              suffix="m"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Czas">
              <NumberInput
                value={durationMin}
                onChange={setDurationMin}
                min={0}
                max={600}
                suffix="min"
              />
            </Field>
            <Field label="Średnie tętno" hint="Opcjonalnie">
              <NumberInput value={avgHr} onChange={setAvgHr} min={40} max={230} placeholder="—" />
            </Field>
          </div>
        </div>
      </Card>

      <SaveButtons busy={busy} onSave={save} />
    </>
  )
}

function SaveButtons({
  busy,
  onSave,
}: {
  busy: boolean
  onSave: (status: SessionStatus) => void | Promise<void>
}) {
  return (
    <div className="grid gap-2">
      <Button onClick={() => onSave('done')} disabled={busy} className="w-full">
        {busy ? 'Zapisywanie…' : 'Zapisz jako wykonane'}
      </Button>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="ghost" onClick={() => onSave('partial')} disabled={busy}>
          Częściowo
        </Button>
        <Button variant="ghost" onClick={() => onSave('skipped')} disabled={busy}>
          Pominięte
        </Button>
      </div>
    </div>
  )
}

// ──────────────────────────────────────────── Podsumowanie progresji

function ProgressionPanel({
  planId,
  targetWeekIndex,
}: {
  planId: string
  targetWeekIndex: number
}) {
  const [summary, setSummary] = useState<ProgressionSummary | null>(null)

  useEffect(() => {
    let cancelled = false
    void applyWeekProgression(planId, targetWeekIndex).then((result) => {
      if (!cancelled) setSummary(result)
    })
    return () => {
      cancelled = true
    }
  }, [planId, targetWeekIndex])

  if (!summary || summary.entries.length === 0) return null

  const tone = { advance: 'ok', hold: 'neutral', regress: 'warn' } as const
  const label = { advance: 'dokładamy', hold: 'powtarzamy', regress: 'cofamy' } as const

  return (
    <Card>
      <SectionTitle hint={`Zastosowano do tygodnia ${summary.targetWeekIndex + 1}.`}>
        Obciążenia na kolejny tydzień
      </SectionTitle>
      <ul className="grid gap-2 text-sm">
        {summary.entries.map((entry) => (
          <li key={entry.exerciseId}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{entry.exerciseName}</span>
              <span className="flex shrink-0 items-center gap-2">
                <Badge tone={tone[entry.verdict]}>{label[entry.verdict]}</Badge>
                {entry.suggestedWeightKg !== null && <span>{entry.suggestedWeightKg} kg</span>}
              </span>
            </div>
            <p className="text-xs text-[var(--color-text-dim)]">{entry.reason}</p>
          </li>
        ))}
      </ul>
    </Card>
  )
}
