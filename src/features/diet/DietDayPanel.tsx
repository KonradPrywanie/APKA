import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Macros, MealSlot, NutritionTargets, PlannedMeal, Profile } from '@/domain/types'
import type { ScaledMeal } from '@/domain/diet/scaling'
import { dietRepo, MEAL_SLOT_ORDER } from '@/db/dietRepo'
import { mealLogRepo } from '@/db/repositories'
import { shoppingRepo } from '@/db/shoppingRepo'
import { RECIPES_BY_ID } from '@/lib/catalog'
import { MEAL_SLOT_LABELS } from '@/lib/labels'
import { startOfIsoWeek } from '@/domain/dates'
import { pl } from '@/lib/format'
import {
  Button,
  Callout,
  Card,
  Field,
  NumberInput,
  ProgressBar,
  SectionTitle,
  Sheet,
  Spinner,
  TextInput,
} from '@/components/ui'
import { MealCard } from './MealCard'
import { DietSetupCard } from '../shared/GenerateCards'

export function DietDayPanel({
  profile,
  date,
  targets,
}: {
  profile: Profile
  date: string
  targets: NutritionTargets
}) {
  const [substituteSlot, setSubstituteSlot] = useState<MealSlot | null>(null)
  const [manualOpen, setManualOpen] = useState(false)

  const data = useLiveQuery(async () => {
    const [meals, logs] = await Promise.all([
      dietRepo.mealsOnDate(date),
      mealLogRepo.byDate(date),
    ])
    return { meals, logs }
  }, [date])

  if (!data) return <Spinner />

  if (data.meals.length === 0) {
    return (
      <div className="grid gap-4">
        <DietSetupCard profile={profile} targets={targets.macros} weekStart={date} />
        <ManualLogButton onOpen={() => setManualOpen(true)} />
        <ConsumedCard logs={data.logs} targets={targets} />
        <ManualLogSheet
          open={manualOpen}
          date={date}
          onClose={() => setManualOpen(false)}
        />
      </div>
    )
  }

  const bySlot = new Map(data.meals.map((m) => [m.slot, m]))
  const logByPlannedId = new Map(
    data.logs.filter((l) => l.plannedMealId).map((l) => [l.plannedMealId as string, l]),
  )

  return (
    <div className="grid gap-4">
      <ConsumedCard logs={data.logs} targets={targets} />

      <div className="grid gap-2">
        {MEAL_SLOT_ORDER.map((slot) => {
          const meal = bySlot.get(slot)
          if (!meal) return null
          return (
            <MealCard
              key={meal.id}
              meal={meal}
              log={logByPlannedId.get(meal.id)}
              onLog={() => mealLogRepo.logFromPlan(date, slot, meal.id, meal.computed)}
              onUnlog={async () => {
                const log = logByPlannedId.get(meal.id)
                if (log) await mealLogRepo.softDelete(log.id)
              }}
              onSubstitute={() => setSubstituteSlot(slot)}
            />
          )
        })}
      </div>

      <ManualLogButton onOpen={() => setManualOpen(true)} />

      {data.logs.some((l) => l.source === 'manual') && (
        <ManualLogList logs={data.logs.filter((l) => l.source === 'manual')} />
      )}

      <SubstituteSheet
        profile={profile}
        date={date}
        slot={substituteSlot}
        targets={targets.macros}
        currentMeal={substituteSlot ? bySlot.get(substituteSlot) : undefined}
        onClose={() => setSubstituteSlot(null)}
      />
      <ManualLogSheet open={manualOpen} date={date} onClose={() => setManualOpen(false)} />
    </div>
  )
}

// ────────────────────────────────────────────────────── Podsumowanie

function ConsumedCard({
  logs,
  targets,
}: {
  logs: readonly { macros: Macros }[]
  targets: NutritionTargets
}) {
  const consumed = logs.reduce<Macros>(
    (sum, log) => ({
      kcal: sum.kcal + log.macros.kcal,
      proteinG: sum.proteinG + log.macros.proteinG,
      fatG: sum.fatG + log.macros.fatG,
      carbsG: sum.carbsG + log.macros.carbsG,
    }),
    { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
  )

  const remaining = targets.kcal - Math.round(consumed.kcal)

  return (
    <Card>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-xs tracking-wide text-[var(--color-text-dim)] uppercase">
            Pozostało dziś
          </p>
          <p className="text-3xl font-semibold">
            {remaining}
            <span className="ml-1 text-sm font-normal text-[var(--color-text-dim)]">kcal</span>
          </p>
        </div>
        <p className="text-sm text-[var(--color-text-dim)]">
          {Math.round(consumed.kcal)} / {targets.kcal} kcal
        </p>
      </div>
      <div className="mt-2">
        <ProgressBar
          value={consumed.kcal}
          max={targets.kcal}
          tone={consumed.kcal > targets.kcal * 1.05 ? 'warn' : 'accent'}
        />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {(
          [
            ['Białko', consumed.proteinG, targets.macros.proteinG],
            ['Tłuszcz', consumed.fatG, targets.macros.fatG],
            ['Węgle', consumed.carbsG, targets.macros.carbsG],
          ] as const
        ).map(([label, value, max]) => (
          <div key={label}>
            <div className="flex justify-between text-xs">
              <span className="text-[var(--color-text-dim)]">{label}</span>
              <span>
                {Math.round(value)}/{max}
              </span>
            </div>
            <div className="mt-1">
              <ProgressBar value={value} max={max} tone={value > max * 1.1 ? 'warn' : 'ok'} />
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

function ManualLogButton({ onOpen }: { onOpen: () => void }) {
  return (
    <Button variant="ghost" onClick={onOpen} className="w-full">
      + Zjadłem coś innego
    </Button>
  )
}

function ManualLogList({ logs }: { logs: readonly { id: string; label?: string; macros: Macros }[] }) {
  return (
    <Card>
      <SectionTitle hint="Wpisy poza planem. Wliczają się do dziennego bilansu i do wyliczenia realnego wydatku.">
        Poza planem
      </SectionTitle>
      <ul className="grid gap-2 text-sm">
        {logs.map((log) => (
          <li key={log.id} className="flex items-center justify-between gap-3">
            <span>{log.label ?? 'Bez nazwy'}</span>
            <span className="flex shrink-0 items-center gap-3 text-[var(--color-text-dim)]">
              {log.macros.kcal} kcal
              <button
                type="button"
                onClick={() => mealLogRepo.softDelete(log.id)}
                className="text-[var(--color-danger)]"
              >
                usuń
              </button>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

// ─────────────────────────────────────────────────────── Zamienniki

function SubstituteSheet({
  profile,
  date,
  slot,
  targets,
  currentMeal,
  onClose,
}: {
  profile: Profile
  date: string
  slot: MealSlot | null
  targets: Macros
  currentMeal: PlannedMeal | undefined
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)

  const options = useLiveQuery(
    async () => (slot ? dietRepo.substitutesFor(profile, date, slot, targets) : []),
    [slot, date, profile.id],
  )

  async function replace(replacement: ScaledMeal) {
    if (!currentMeal) return
    setBusy(true)
    try {
      await dietRepo.replaceMeal(currentMeal.id, replacement)
      // Lista zakupów przestała odpowiadać jadłospisowi — przebudowa
      // zachowuje odhaczone pozycje.
      await shoppingRepo.build(startOfIsoWeek(date))
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={slot !== null}
      title={slot ? `Zamienniki: ${MEAL_SLOT_LABELS[slot]}` : ''}
      onClose={onClose}
    >
      <p className="mb-3 text-sm text-[var(--color-text-dim)]">
        Uszeregowane tak, żeby cały dzień nadal trafiał w makra — nie po podobieństwie
        samego posiłku.
      </p>

      {!options ? (
        <Spinner />
      ) : options.length === 0 ? (
        <Callout tone="warn">
          Brak alternatyw dla tego posiłku przy obecnych wykluczeniach.
        </Callout>
      ) : (
        <ul className="grid gap-2">
          {options.map((option) => (
            <li key={`${option.recipeId}-${option.scale}`}>
              <button
                type="button"
                disabled={busy}
                onClick={() => replace(option)}
                className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-left disabled:opacity-50"
              >
                <p className="font-medium">
                  {RECIPES_BY_ID.get(option.recipeId)?.name ?? option.recipeId}
                </p>
                <p className="mt-0.5 text-sm text-[var(--color-text-dim)]">
                  {option.macros.kcal} kcal · {option.macros.proteinG} B ·{' '}
                  {option.macros.fatG} T · {option.macros.carbsG} W · porcja ×
                  {pl(option.scale, 2)}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

// ───────────────────────────────────────── Logowanie odstępstwa

const EMPTY_MANUAL = { label: '', kcal: null, proteinG: null, fatG: null, carbsG: null }

function ManualLogSheet({
  open,
  date,
  onClose,
}: {
  open: boolean
  date: string
  onClose: () => void
}) {
  const [form, setForm] = useState<{
    label: string
    kcal: number | null
    proteinG: number | null
    fatG: number | null
    carbsG: number | null
  }>(EMPTY_MANUAL)
  const [busy, setBusy] = useState(false)

  const valid = form.label.trim().length > 0 && form.kcal !== null && form.kcal > 0

  async function save() {
    if (!valid) return
    setBusy(true)
    try {
      await mealLogRepo.logManual(date, 'snack', form.label.trim(), {
        kcal: Math.round(form.kcal as number),
        proteinG: form.proteinG ?? 0,
        fatG: form.fatG ?? 0,
        carbsG: form.carbsG ?? 0,
      })
      setForm(EMPTY_MANUAL)
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} title="Zjadłem coś innego" onClose={onClose}>
      <p className="mb-3 text-sm text-[var(--color-text-dim)]">
        Makra są opcjonalne, kalorie nie. Bez zalogowanych odstępstw dzienny bilans
        kłamie, a realny wydatek nie da się policzyć.
      </p>

      <div className="grid gap-3">
        <Field label="Co to było">
          <TextInput
            value={form.label}
            onChange={(label) => setForm((f) => ({ ...f, label }))}
            placeholder="np. pizza, obiad na mieście"
          />
        </Field>

        <Field label="Kalorie">
          <NumberInput
            value={form.kcal}
            onChange={(kcal) => setForm((f) => ({ ...f, kcal }))}
            min={1}
            max={5000}
            step={10}
            suffix="kcal"
          />
        </Field>

        <div className="grid grid-cols-3 gap-2">
          <Field label="Białko">
            <NumberInput
              value={form.proteinG}
              onChange={(proteinG) => setForm((f) => ({ ...f, proteinG }))}
              min={0}
              suffix="g"
            />
          </Field>
          <Field label="Tłuszcz">
            <NumberInput
              value={form.fatG}
              onChange={(fatG) => setForm((f) => ({ ...f, fatG }))}
              min={0}
              suffix="g"
            />
          </Field>
          <Field label="Węgle">
            <NumberInput
              value={form.carbsG}
              onChange={(carbsG) => setForm((f) => ({ ...f, carbsG }))}
              min={0}
              suffix="g"
            />
          </Field>
        </div>

        <Button onClick={save} disabled={!valid || busy} className="w-full">
          {busy ? 'Zapisywanie…' : 'Zapisz'}
        </Button>
      </div>
    </Sheet>
  )
}
