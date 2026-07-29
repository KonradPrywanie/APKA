import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Profile } from '@/domain/types'
import { planRepo } from '@/db/planRepo'
import { sessionLogRepo } from '@/db/repositories'
import { todayIso } from '@/domain/dates'
import { Badge, Callout, Spinner } from '@/components/ui'
import { Screen, ScreenHeader } from '@/app/AppShell'
import { PlanRenewalCard, PlanSetupCard } from '../shared/GenerateCards'
import { SessionCard } from './SessionCard'

const PHASE_LABELS = {
  accumulation: 'akumulacja',
  deload: 'deload',
  taper: 'tapering',
} as const

export function PlanScreen({ profile }: { profile: Profile }) {
  const [weekIndex, setWeekIndex] = useState<number | null>(null)

  const data = useLiveQuery(async () => {
    const plan = await planRepo.active()
    if (!plan) {
      return { plan: undefined, sessions: [], logs: [], currentWeek: 0, timeline: null }
    }

    const timeline = await planRepo.timeline(todayIso())
    const currentWeek = timeline?.currentWeekIndex ?? plan.weeks - 1
    const week = weekIndex ?? currentWeek
    const [sessions, logs] = await Promise.all([
      planRepo.sessionsForWeek(plan.id, week),
      sessionLogRepo.all(),
    ])
    return { plan, sessions, logs, currentWeek, timeline }
  }, [weekIndex])

  if (!data) return <Spinner />
  if (!data.plan) {
    return (
      <Screen>
        <ScreenHeader title="Plan treningowy" />
        <PlanSetupCard profile={profile} />
      </Screen>
    )
  }

  const plan = data.plan
  const activeWeek = weekIndex ?? data.currentWeek
  const phase = data.sessions[0]?.phase
  const logByPlanned = new Map(
    data.logs.filter((l) => l.plannedSessionId).map((l) => [l.plannedSessionId as string, l]),
  )

  return (
    <Screen>
      <ScreenHeader
        title="Plan treningowy"
        subtitle={`Wersja ${plan.version} · ${plan.weeks} tygodni · start ${plan.startDate}`}
        action={phase ? <Badge tone="accent">{PHASE_LABELS[phase]}</Badge> : undefined}
      />

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {Array.from({ length: plan.weeks }, (_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setWeekIndex(i)}
            className={`min-h-11 min-w-11 shrink-0 rounded-xl border px-3 text-sm transition-colors ${
              i === activeWeek
                ? 'border-[var(--color-accent)] bg-[var(--color-accent-strong)]/15 font-semibold'
                : 'border-[var(--color-border)] bg-[var(--color-surface-2)]'
            } ${i === data.currentWeek ? 'ring-1 ring-[var(--color-accent)]/40' : ''}`}
          >
            {i + 1}
          </button>
        ))}
      </div>

      {phase === 'deload' && (
        <Callout title="Tydzień deloadu">
          Obniżona objętość jest częścią planu, nie przerwą. Trzy tygodnie narastającego
          obciążenia bez rozładowania kończą się zastojem albo kontuzją.
        </Callout>
      )}
      {phase === 'taper' && (
        <Callout title="Tapering">
          Objętość w dół, intensywność utrzymana — organizm ma się zregenerować bez
          utraty formy.
        </Callout>
      )}

      <div className="grid gap-2">
        {data.sessions.map((session) => (
          <SessionCard
            key={session.id}
            session={session}
            log={logByPlanned.get(session.id)}
            showWeekday
          />
        ))}
      </div>

      {/* Ta sama karta obsługuje odnowienie po zakończeniu i regenerację
          w trakcie — oba przypadki przenoszą ciężary i pozycję w cyklu. */}
      {data.timeline && <PlanRenewalCard profile={profile} timeline={data.timeline} />}
    </Screen>
  )
}
