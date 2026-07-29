import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Profile } from '@/domain/types'
import { todayIso } from '@/domain/dates'
import { planRepo } from '@/db/planRepo'
import { sessionLogRepo, weightRepo } from '@/db/repositories'
import { formatDateLong, pl, signed } from '@/lib/format'
import {
  Button,
  Callout,
  Card,
  Field,
  NumberInput,
  SectionTitle,
  Spinner,
  Stat,
} from '@/components/ui'
import { Screen, ScreenHeader } from '@/app/AppShell'
import { useTargets } from '../shared/useTargets'
import { PlanRenewalCard, PlanSetupCard } from '../shared/GenerateCards'
import { SessionCard } from '../training/SessionCard'
import { DietDayPanel } from '../diet/DietDayPanel'
import { BodyMeasurementCard } from './BodyMeasurementCard'

export function TodayScreen({ profile }: { profile: Profile }) {
  const today = todayIso()
  const state = useTargets(profile)

  const training = useLiveQuery(async () => {
    const [plan, sessions, logs, next, timeline] = await Promise.all([
      planRepo.active(),
      planRepo.sessionsOnDate(today),
      sessionLogRepo.byDate(today),
      planRepo.nextSession(today),
      planRepo.timeline(today),
    ])
    return { plan, sessions, logs, next, timeline }
  }, [today])

  if (!state || !training) return <Spinner />

  const logByPlanned = new Map(
    training.logs.filter((l) => l.plannedSessionId).map((l) => [l.plannedSessionId as string, l]),
  )
  const todaySessions = training.sessions
  const hasTrainingToday = todaySessions.some((s) => s.type !== 'rest')

  return (
    <Screen>
      <ScreenHeader title={`Cześć, ${profile.name}`} subtitle={formatDateLong(today)} />

      {!training.plan ? (
        <PlanSetupCard profile={profile} />
      ) : training.timeline?.isFinished ? (
        // Plan wyczerpany — bez tego ekran pokazywałby puste miejsce.
        <PlanRenewalCard profile={profile} timeline={training.timeline} />
      ) : (
        <div className="grid gap-2">
          {todaySessions.map((session) => (
            <SessionCard
              key={session.id}
              session={session}
              log={logByPlanned.get(session.id)}
            />
          ))}

          {!hasTrainingToday && training.next && (
            <Callout title="Najbliższy trening">
              <Link to={`/trening/${training.next.id}`} className="text-[var(--color-accent)]">
                {formatDateLong(training.next.date)} →
              </Link>
            </Callout>
          )}

          {/* Dopisywanie treningu poza planem żyje w zakładce Plan, pod
              konkretnym dniem — tam da się też uzupełnić wczorajszy trening,
              czego ekran „Dziś" z natury nie potrafi. */}

          {training.timeline?.isFinalWeek && (
            <PlanRenewalCard profile={profile} timeline={training.timeline} />
          )}
        </div>
      )}

      <DietDayPanel profile={profile} date={today} targets={state.targets} />

      <Card>
        <SectionTitle hint="Ważenie jest historią, nie wejściem do wyliczeń — dobowe wahania nawodnienia to ±1,5 kg i cel kaloryczny nie ma się od nich ruszać.">
          Masa ciała
        </SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <Stat
            label="Trend"
            value={state.trendWeightKg ?? '—'}
            unit={state.trendWeightKg !== null ? 'kg' : undefined}
            hint={`${state.measurementCount} pomiar(ów)`}
          />
          <Stat
            label="Tempo"
            value={state.rateKgPerWeek != null ? signed(state.rateKgPerWeek, 2) : '—'}
            hint="kg / tydzień"
          />
        </div>
        <div className="mt-3">
          <WeightForm today={today} />
        </div>
      </Card>

      {/* Obwody: raz w tygodniu, w sobotę. Poza sobotą karta pokazuje ostatni
          pomiar i schowany formularz — patrz `BodyMeasurementCard`. */}
      <BodyMeasurementCard today={today} />

      <Card>
        <SectionTitle hint={`Policzone z masy odniesienia ${pl(state.referenceWeightKg)} kg z profilu. Kolejne ważenia tego nie zmieniają.`}>
          Zapotrzebowanie
        </SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="BMI" value={state.targets.bmi} />
          <Stat label="BMR" value={state.targets.bmr} unit="kcal" />
          <Stat
            label="TDEE szacowany"
            value={state.targets.tdee}
            unit="kcal"
            hint="z mnożnika aktywności"
          />
          <Stat label="Cel" value={state.targets.kcal} unit="kcal" />
        </div>

        <div className="mt-3">
          {state.adaptive ? (
            /**
             * Wydatek z danych jest INFORMACJĄ, nie nowym celem.
             *
             * Podmiana celu za plecami użytkowniczki przestawiałaby jadłospis
             * i listę zakupów po każdym wejściu na wagę — patrz `useTargets`.
             * Liczba jest za to cenna sama w sobie: mówi, czy deficyt istnieje
             * w rzeczywistości, a nie tylko w arkuszu.
             */
            <Callout
              tone={state.adaptive.warnings.length > 0 ? 'warn' : 'info'}
              title={`Informacyjnie: realny wydatek ${state.adaptive.tdee} kcal — pewność ${
                { low: 'niska', medium: 'średnia', high: 'wysoka' }[state.adaptive.confidence]
              }`}
            >
              Średnie spożycie {state.adaptive.avgIntakeKcal} kcal przy zmianie trendu{' '}
              {signed(state.adaptive.trendChangeKg, 2)} kg w {state.adaptive.daysUsed} dni.
              Pokrycie logowania {Math.round(state.adaptive.coverage * 100)}%. Cel powyżej
              zostaje bez zmian — masę odniesienia zmienia się świadomie, w Profilu.
              {state.adaptive.warnings.map((w) => (
                <span key={w.code} className="mt-1 block">
                  {w.message}
                </span>
              ))}
            </Callout>
          ) : (
            <Callout title="Realnego wydatku jeszcze nie policzymy">
              Po 14 dniach ważenia i logowania posiłków aplikacja pokaże, ile faktycznie
              wydajesz. To będzie informacja do porównania z celem, nie automatyczna
              zmiana celu.
            </Callout>
          )}
        </div>

        {state.targets.warnings.length > 0 && (
          <div className="mt-3 grid gap-2">
            {state.targets.warnings.map((w) => (
              <Callout key={w.code} tone="warn">
                {w.message}
              </Callout>
            ))}
          </div>
        )}
      </Card>
    </Screen>
  )
}

function WeightForm({ today }: { today: string }) {
  const [value, setValue] = useState<number | null>(null)
  const [saved, setSaved] = useState(false)

  async function save() {
    if (value == null || value <= 0) return
    await weightRepo.upsert(today, value)
    setValue(null)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="flex items-end gap-3">
      <div className="flex-1">
        <Field label="Zapisz dzisiejszą wagę">
          <NumberInput value={value} onChange={setValue} min={35} max={300} step={0.1} suffix="kg" />
        </Field>
      </div>
      <Button onClick={save} disabled={value == null}>
        {saved ? 'Zapisano' : 'Zapisz'}
      </Button>
    </div>
  )
}
