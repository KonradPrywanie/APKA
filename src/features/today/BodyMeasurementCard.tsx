import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { BodyMeasurement, BodyMetric } from '@/domain/types'
import { addDays, isoWeekday, startOfWeek, WEEK_START_DAY } from '@/domain/dates'
import { BODY_METRICS, bodyMeasurementRepo } from '@/db/repositories'
import { BODY_METRIC_HINTS, BODY_METRIC_LABELS } from '@/lib/labels'
import { formatDateLong, pl, signed } from '@/lib/format'
import { Button, Callout, Card, Field, NumberInput, SectionTitle } from '@/components/ui'

/**
 * Obwody ciała — pytane raz w tygodniu, w sobotę.
 *
 * Dlaczego raz w tygodniu i dlaczego w sobotę: obwód zmienia się wolniej niż
 * masa i mierzy się go z większym błędem (dwa centymetry różnicy biorą się
 * z tego, gdzie przyłożono taśmę). Codzienne pytanie dawałoby serię, w której
 * szum przykrywa zmianę. Sobota, bo to pierwszy dzień tygodnia w tej
 * aplikacji — pomiar wypada na tej samej granicy, co tydzień planu, jadłospisu
 * i zakupów, więc nie trzeba pamiętać o osobnym rytmie.
 *
 * W pozostałe dni karta pokazuje ostatni pomiar i schowany formularz. Milczenie
 * poza sobotą byłoby gorsze: kto w sobotę nie zdążył, nie miałby jak wpisać
 * pomiaru wcale — a dane wpisane w niedzielę są warte tyle samo.
 *
 * Te liczby są WYŁĄCZNIE historią. Nie wchodzą do kalorii, makro ani planu
 * treningowego — patrz `useTargets`.
 */
export const MEASUREMENT_WEEKDAY = WEEK_START_DAY

export function BodyMeasurementCard({ today }: { today: string }) {
  const [open, setOpen] = useState(false)

  const data = useLiveQuery(async () => {
    const weekStart = startOfWeek(today)
    const [all, thisWeek] = await Promise.all([
      bodyMeasurementRepo.all(),
      bodyMeasurementRepo.inRange(weekStart, addDays(weekStart, 6)),
    ])
    return { all, thisWeek }
  }, [today])

  if (!data) return null

  const isMeasurementDay = isoWeekday(today) === MEASUREMENT_WEEKDAY
  const thisWeekEntry = data.thisWeek.at(-1)
  const previous = data.all.filter((row) => row.date !== thisWeekEntry?.date).at(-1)
  const latest = data.all.at(-1)
  const beforeLatest = data.all.at(-2)

  // W sobotę bez pomiaru formularz jest od razu otwarty — to jest ten moment.
  const formOpen = open || (isMeasurementDay && !thisWeekEntry)

  return (
    <Card>
      <SectionTitle
        hint={
          isMeasurementDay
            ? 'Sobota to dzień pomiarów. Mierz zawsze w tych samych miejscach i najlepiej rano, przed jedzeniem.'
            : 'Pomiary robimy w sobotę, ale wpis z innego dnia jest wart tyle samo.'
        }
      >
        Pomiary ciała
      </SectionTitle>

      {isMeasurementDay && !thisWeekEntry && (
        <div className="mb-3">
          <Callout title="Dzisiaj sobota — czas na obwody">
            Obwody pokazują to, czego waga nie pokaże: masa może stać w miejscu, a talia
            zejść o dwa centymetry.
          </Callout>
        </div>
      )}

      {latest ? (
        <div className="grid gap-1.5 text-sm">
          <p className="text-[var(--color-text-dim)]">
            Ostatni pomiar: {formatDateLong(latest.date)}
          </p>
          {BODY_METRICS.filter((metric) => latest[metric] !== undefined).map((metric) => (
            <MetricRow key={metric} metric={metric} latest={latest} previous={beforeLatest} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-[var(--color-text-dim)]">
          Brak pomiarów. Wystarczy jedna miara, żeby zacząć — talia mówi najwięcej.
        </p>
      )}

      {formOpen ? (
        <div className="mt-4">
          <MeasurementForm
            date={today}
            existing={thisWeekEntry?.date === today ? thisWeekEntry : undefined}
            reference={previous}
            onDone={() => setOpen(false)}
          />
        </div>
      ) : (
        <div className="mt-3">
          <Button variant="ghost" onClick={() => setOpen(true)} className="w-full">
            {thisWeekEntry ? 'Popraw pomiar' : 'Dopisz pomiar'}
          </Button>
        </div>
      )}
    </Card>
  )
}

function MetricRow({
  metric,
  latest,
  previous,
}: {
  metric: BodyMetric
  latest: BodyMeasurement
  previous: BodyMeasurement | undefined
}) {
  const value = latest[metric]
  const before = previous?.[metric]
  const change = value !== undefined && before !== undefined ? value - before : null

  return (
    <div className="flex justify-between gap-3">
      <span className="text-[var(--color-text-dim)]">{BODY_METRIC_LABELS[metric]}</span>
      <span className="text-right">
        {pl(value as number)} cm
        {change !== null && change !== 0 && (
          <span className="ml-2 text-xs text-[var(--color-text-dim)]">
            {signed(change)} cm
          </span>
        )}
      </span>
    </div>
  )
}

function MeasurementForm({
  date,
  existing,
  reference,
  onDone,
}: {
  date: string
  /** Wpis z DZISIAJ — tylko taki wolno nadpisać, poprawka dotyczy jednego dnia. */
  existing: BodyMeasurement | undefined
  /** Poprzedni pomiar — jako podpowiedź, od czego startujemy. */
  reference: BodyMeasurement | undefined
  onDone: () => void
}) {
  const [values, setValues] = useState<Partial<Record<BodyMetric, number | null>>>(() => {
    const initial: Partial<Record<BodyMetric, number | null>> = {}
    for (const metric of BODY_METRICS) initial[metric] = existing?.[metric] ?? null
    return initial
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const anyValue = BODY_METRICS.some((metric) => {
    const value = values[metric]
    return value !== null && value !== undefined && value > 0
  })

  async function save() {
    if (!anyValue) return
    setBusy(true)
    setError(null)
    try {
      await bodyMeasurementRepo.upsert(date, values)
      onDone()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nie udało się zapisać pomiaru.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-3">
      {BODY_METRICS.map((metric) => {
        const before = reference?.[metric]
        return (
          <Field
            key={metric}
            label={BODY_METRIC_LABELS[metric]}
            hint={
              before !== undefined
                ? `${BODY_METRIC_HINTS[metric]}. Ostatnio ${pl(before)} cm.`
                : BODY_METRIC_HINTS[metric]
            }
          >
            <NumberInput
              value={values[metric] ?? null}
              onChange={(value) => setValues((current) => ({ ...current, [metric]: value }))}
              min={20}
              max={200}
              step={0.5}
              suffix="cm"
              placeholder="—"
            />
          </Field>
        )
      })}

      <p className="text-xs text-[var(--color-text-dim)]">
        Puste pola są pomijane — nie musisz mierzyć wszystkiego. Wpisane wartości zobaczysz
        w Postępach.
      </p>

      {error && <Callout tone="warn">{error}</Callout>}

      <div className="flex gap-2">
        <Button onClick={save} disabled={!anyValue || busy} className="flex-1">
          {busy ? 'Zapisywanie…' : 'Zapisz pomiar'}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Anuluj
        </Button>
      </div>
    </div>
  )
}
