import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Profile } from '@/domain/types'
import {
  adaptiveTdee,
  currentTrendKg,
  nutritionTargets,
  trendRateKgPerWeek,
  weightTrend,
} from '@/domain/calc'
import { todayIso } from '@/domain/dates'
import { mealLogRepo, weightRepo } from '@/db/repositories'
import { Button, Callout, Card, Field, NumberInput, SectionTitle, Stat } from '@/components/ui'

export function Dashboard({ profile }: { profile: Profile }) {
  const today = todayIso()

  const data = useLiveQuery(async () => {
    const [entries, consumed, intake] = await Promise.all([
      weightRepo.all(),
      mealLogRepo.consumedOn(today),
      mealLogRepo.dailyIntake(),
    ])
    return { entries, consumed, intake }
  }, [today])

  if (!data) return <Loading />

  const trend = weightTrend(data.entries)
  const trendKg = currentTrendKg(trend)
  const rateKgPerWeek = trendRateKgPerWeek(trend)
  const currentWeightKg = trendKg ?? profile.startWeightKg

  // Punkt startowy z mnożnika aktywności — potrzebny też jako BMR do sanity-checku.
  const baseline = nutritionTargets(profile, currentWeightKg)

  // Realny wydatek z danych. Gdy jest — zastępuje mnożnik aktywności.
  const adaptive = adaptiveTdee({ trend, intake: data.intake, bmr: baseline.bmr })
  const targets = adaptive ? nutritionTargets(profile, currentWeightKg, adaptive.tdee) : baseline

  const remainingKcal = targets.kcal - Math.round(data.consumed.kcal)

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4 p-4 pb-24">
      <header className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">Cześć, {profile.name}</h1>
        <span className="text-sm text-[var(--color-text-dim)]">{today}</span>
      </header>

      <Card>
        <SectionTitle hint="Cel dzienny minus to, co już zalogowane.">Dziś</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <Stat
            label="Pozostałe kalorie"
            value={remainingKcal}
            unit="kcal"
            hint={`z ${targets.kcal} kcal`}
          />
          <Stat label="Zjedzone" value={Math.round(data.consumed.kcal)} unit="kcal" />
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Stat
            label="Białko"
            value={`${Math.round(data.consumed.proteinG)}/${targets.macros.proteinG}`}
            unit="g"
          />
          <Stat
            label="Tłuszcz"
            value={`${Math.round(data.consumed.fatG)}/${targets.macros.fatG}`}
            unit="g"
          />
          <Stat
            label="Węgle"
            value={`${Math.round(data.consumed.carbsG)}/${targets.macros.carbsG}`}
            unit="g"
          />
        </div>
      </Card>

      <Card>
        <SectionTitle hint="Decyzje opierają się na trendzie, nie na ostatnim pomiarze — dobowe wahania nawodnienia to ±1,5 kg.">
          Masa ciała
        </SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <Stat
            label="Trend"
            value={trendKg ?? '—'}
            unit={trendKg ? 'kg' : undefined}
            hint={
              data.entries.length > 0
                ? `${data.entries.length} pomiar(ów)`
                : 'brak pomiarów'
            }
          />
          <Stat
            label="Tempo"
            value={rateKgPerWeek != null ? formatRate(rateKgPerWeek) : '—'}
            hint="kg / tydzień"
          />
        </div>
        <div className="mt-3">
          <WeightForm today={today} />
        </div>
      </Card>

      <Card>
        <SectionTitle>Zapotrzebowanie</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="BMI" value={targets.bmi} />
          <Stat label="BMR" value={targets.bmr} unit="kcal" />
          <Stat
            label={adaptive ? 'TDEE realny' : 'TDEE szacowany'}
            value={targets.tdee}
            unit="kcal"
            hint={adaptive ? `${adaptive.daysUsed} dni danych` : 'z mnożnika aktywności'}
          />
          <Stat label="Cel" value={targets.kcal} unit="kcal" />
        </div>

        {adaptive ? (
          <div className="mt-3">
            <Callout
              tone={adaptive.warnings.length > 0 ? 'warn' : 'info'}
              title={`Wydatek policzony z danych — pewność ${confidenceLabel(adaptive.confidence)}`}
            >
              Średnie spożycie {adaptive.avgIntakeKcal} kcal przy zmianie trendu{' '}
              {formatRate(adaptive.trendChangeKg)} kg w {adaptive.daysUsed} dni. Pokrycie
              logowania {Math.round(adaptive.coverage * 100)}%.
              {adaptive.warnings.map((w) => (
                <span key={w.code} className="mt-1 block">
                  {w.message}
                </span>
              ))}
            </Callout>
          </div>
        ) : (
          <div className="mt-3">
            <Callout title="Wydatek jest jeszcze szacowany">
              Mnożniki aktywności potrafią chybić o 300–500 kcal. Po 14 dniach ważenia i
              logowania posiłków aplikacja policzy Twój realny wydatek z danych.
            </Callout>
          </div>
        )}
      </Card>

      {targets.warnings.length > 0 && (
        <div className="grid gap-2">
          {targets.warnings.map((w) => (
            <Callout key={w.code} tone="warn">
              {w.message}
            </Callout>
          ))}
        </div>
      )}

      <Callout title="Czego tu jeszcze nie ma">
        Plan treningowy (Faza 2), jadłospis (Faza 3) i lista zakupów (Faza 4) nie są
        jeszcze zaimplementowane. Stan realizacji: PROGRESS.md.
      </Callout>
    </div>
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

function Loading() {
  return <p className="p-6 text-[var(--color-text-dim)]">Wczytywanie…</p>
}

function formatRate(kg: number): string {
  return `${kg > 0 ? '+' : ''}${kg.toFixed(2)}`
}

function confidenceLabel(c: 'low' | 'medium' | 'high'): string {
  return { low: 'niska', medium: 'średnia', high: 'wysoka' }[c]
}
