import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Profile, SessionLog } from '@/domain/types'
import { planRepo, type DeleteWeekSummary } from '@/db/planRepo'
import { sessionLogRepo } from '@/db/repositories'
import { planWeekRanges } from '@/domain/training/planGenerator'
import { todayIso } from '@/domain/dates'
import { formatDateLong, formatDayMonth, formatWeekRange, weeksLabel } from '@/lib/format'
import { Badge, Button, Callout, Card, SectionTitle, Spinner } from '@/components/ui'
import { Screen, ScreenHeader } from '@/app/AppShell'
import { PlanRenewalCard, PlanSetupCard } from '../shared/GenerateCards'
import { SessionCard } from './SessionCard'
import { ExtraSessionSheet } from './ExtraSessionSheet'

const PHASE_LABELS = {
  accumulation: 'akumulacja',
  deload: 'deload',
  taper: 'tapering',
} as const

export function PlanScreen({ profile }: { profile: Profile }) {
  const [weekIndex, setWeekIndex] = useState<number | null>(null)
  const [extraDate, setExtraDate] = useState<string | null>(null)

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

  /**
   * Treningi dopisane poza planem, pogrupowane po dniu.
   *
   * Bez pokazania ich na ekranie dopisanie treningu wyglądałoby jak awaria:
   * użytkowniczka zapisuje sesję i nic się nie pojawia, bo karty pokazują
   * wyłącznie logi powiązane z sesją zaplanowaną (`plannedSessionId`).
   */
  const extraByDate = new Map<string, SessionLog[]>()
  for (const log of data.logs) {
    if (log.plannedSessionId !== null) continue
    const bucket = extraByDate.get(log.date)
    if (bucket) bucket.push(log)
    else extraByDate.set(log.date, [log])
  }

  /**
   * Zakresy dat tygodni planu.
   *
   * Sam numer nie mówi, o który odcinek kalendarza chodzi — a przy tygodniu
   * zaczynającym się w SOBOTĘ tym bardziej, bo to nie jest granica, której
   * ktokolwiek się domyśli. Dlatego data jest na przycisku, nie w podpowiedzi.
   */
  const weekRanges = planWeekRanges(plan.startDate, plan.weeks)
  const activeRange = weekRanges[activeWeek]

  return (
    <Screen>
      <ScreenHeader
        title="Plan treningowy"
        subtitle={`Wersja ${plan.version} · ${weeksLabel(plan.weeks)} · od ${formatDayMonth(plan.startDate)}`}
        action={phase ? <Badge tone="accent">{PHASE_LABELS[phase]}</Badge> : undefined}
      />

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {weekRanges.map((range) => (
          <button
            key={range.weekIndex}
            type="button"
            onClick={() => setWeekIndex(range.weekIndex)}
            aria-label={`Tydzień ${range.weekIndex + 1}: ${formatWeekRange(range.start, range.end)}`}
            className={`min-h-11 shrink-0 rounded-xl border px-3 py-1.5 text-sm leading-tight transition-colors ${
              range.weekIndex === activeWeek
                ? 'border-[var(--color-accent)] bg-[var(--color-accent-strong)]/15 font-semibold'
                : 'border-[var(--color-border)] bg-[var(--color-surface-2)]'
            } ${range.weekIndex === data.currentWeek ? 'ring-1 ring-[var(--color-accent)]/40' : ''}`}
          >
            <span className="block">Tydz. {range.weekIndex + 1}</span>
            <span className="block text-xs font-normal whitespace-nowrap text-[var(--color-text-dim)]">
              {formatWeekRange(range.start, range.end)}
            </span>
          </button>
        ))}
      </div>

      {activeRange && (
        <p className="-mt-1 text-sm text-[var(--color-text-dim)]">
          Tydzień {activeWeek + 1} z {plan.weeks}: {formatDateLong(activeRange.start)} –{' '}
          {formatDateLong(activeRange.end)}
          {activeWeek === data.currentWeek && ' · trwa teraz'}
        </p>
      )}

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
            extraLogs={extraByDate.get(session.date) ?? []}
            showWeekday
            onAddExtra={() => setExtraDate(session.date)}
          />
        ))}
      </div>

      {/* Karta zostaje w drzewie także wtedy, gdy tydzień jest już pusty —
          inaczej po usunięciu znikałaby razem z sesjami i użytkowniczka nie
          dostałaby żadnego potwierdzenia, że cokolwiek się stało. */}
      {activeRange && (
        <DeleteWeekCard
          planId={plan.id}
          weekIndex={activeWeek}
          label={formatWeekRange(activeRange.start, activeRange.end)}
          dayCount={data.sessions.length}
          trainingCount={data.sessions.filter((s) => s.type !== 'rest').length}
        />
      )}

      <ExtraSessionSheet
        date={extraDate}
        plannedSession={data.sessions.find((s) => s.date === extraDate && s.type !== 'rest')}
        onClose={() => setExtraDate(null)}
      />

      {/* Ta sama karta obsługuje odnowienie po zakończeniu i regenerację
          w trakcie — oba przypadki przenoszą ciężary i pozycję w cyklu. */}
      {data.timeline && <PlanRenewalCard profile={profile} timeline={data.timeline} />}
    </Screen>
  )
}

/**
 * Usunięcie planu na wybrany tydzień.
 *
 * Po co: tydzień wyjazdu albo choroby nie jest tygodniem treningu, a sesje,
 * których nikt nie zrobi, psują statystykę realizacji — wyglądałyby na
 * pominięte, choć nigdy nie miały się odbyć.
 *
 * Dwa kroki potwierdzenia, jak przy czyszczeniu danych: kasowanie tygodnia
 * jednym kliknięciem obok przełącznika tygodni byłoby zaproszeniem do pomyłki.
 * Sesje już zalogowane zostają — trening, który się odbył, nie przestaje być
 * faktem tylko dlatego, że reszta tygodnia wypada.
 */
function DeleteWeekCard({
  planId,
  weekIndex,
  label,
  dayCount,
  trainingCount,
}: {
  planId: string
  weekIndex: number
  label: string
  /** Wszystkie dni tygodnia w planie, także wolne. Zero = tydzień już usunięty. */
  dayCount: number
  trainingCount: number
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<DeleteWeekSummary | null>(null)

  async function remove() {
    setBusy(true)
    try {
      setResult(await planRepo.deleteWeek(planId, weekIndex))
      setConfirming(false)
    } finally {
      setBusy(false)
    }
  }

  if (dayCount === 0) {
    return (
      <Callout title={`Tydzień ${weekIndex + 1} bez planu`}>
        {result
          ? `Usunięto ${result.removed} zaplanowanych dni${
              result.keptLogged > 0
                ? `, ${result.keptLogged} zostawiono z zalogowanymi treningami`
                : ''
            }. `
          : 'Ten tydzień nie ma zaplanowanych sesji. '}
        Kolejne dwa tygodnie wygenerujesz przyciskiem poniżej.
      </Callout>
    )
  }

  return (
    <Card>
      <SectionTitle
        hint={`Zostaną usunięte zaplanowane sesje z ${label} (${trainingCount} treningów, ${dayCount} dni w kalendarzu). Zalogowane treningi i historia zostają nietknięte.`}
      >
        Nie trenuję w tym tygodniu
      </SectionTitle>

      {confirming ? (
        <div className="grid gap-2">
          <Callout tone="warn" title="Usunąć plan na ten tydzień?">
            Sesje znikną z kalendarza. Nie da się ich przywrócić inaczej niż generując
            plan od nowa.
          </Callout>
          <div className="flex gap-2">
            <Button variant="danger" onClick={remove} disabled={busy} className="flex-1">
              {busy ? 'Usuwanie…' : 'Tak, usuń ten tydzień'}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Anuluj
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" onClick={() => setConfirming(true)} className="w-full">
          Usuń plan na tydzień {weekIndex + 1}
        </Button>
      )}
    </Card>
  )
}
