import { useState } from 'react'
import type { SessionType } from '@/domain/types'
import { sessionLogRepo } from '@/db/repositories'
import { Button, Callout, Card, Field, NumberInput, SectionTitle, Sheet } from '@/components/ui'

/**
 * Trening poza planem.
 *
 * Plan mówi, co miało być — log mówi, co było. Bez tej ścieżki trening zrobiony
 * w dniu odpoczynku (albo drugi w ciągu dnia) nie miał gdzie się zapisać, więc
 * nie liczył się do objętości, dystansów ani realizacji planu. Model to
 * przewidywał od początku: `sessionLogs.plannedSessionId` może być `null`.
 */
const TYPE_OPTIONS: { value: Exclude<SessionType, 'rest'>; label: string }[] = [
  { value: 'strength', label: 'Siłowy' },
  { value: 'run', label: 'Bieganie' },
  { value: 'swim', label: 'Pływanie' },
]

export function ExtraSessionCard({ date, isRestDay }: { date: string; isRestDay: boolean }) {
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(false)

  return (
    <>
      {isRestDay ? (
        <Card>
          <SectionTitle hint="Dzień odpoczynku jest częścią planu, ale jeśli i tak trenowałaś — zapisz to. Wliczy się do statystyk i do wyliczenia realnego wydatku.">
            Trenowałaś dziś dodatkowo?
          </SectionTitle>
          <Button variant="ghost" onClick={() => setOpen(true)} className="w-full">
            + Dopisz trening poza planem
          </Button>
          {saved && (
            <div className="mt-3">
              <Callout tone="info">Zapisano. Trening liczy się do statystyk.</Callout>
            </div>
          )}
        </Card>
      ) : (
        <Button variant="ghost" onClick={() => setOpen(true)} className="w-full">
          + Dopisz trening poza planem
        </Button>
      )}

      <ExtraSessionSheet
        open={open}
        date={date}
        onClose={() => setOpen(false)}
        onSaved={() => {
          setSaved(true)
          setTimeout(() => setSaved(false), 4000)
        }}
      />
    </>
  )
}

function ExtraSessionSheet({
  open,
  date,
  onClose,
  onSaved,
}: {
  open: boolean
  date: string
  onClose: () => void
  onSaved: () => void
}) {
  const [type, setType] = useState<Exclude<SessionType, 'rest'>>('strength')
  const [durationMin, setDurationMin] = useState<number | null>(null)
  const [distanceM, setDistanceM] = useState<number | null>(null)
  const [avgHr, setAvgHr] = useState<number | null>(null)
  const [rpe, setRpe] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  const isCardio = type === 'run' || type === 'swim'
  const valid = isCardio ? distanceM !== null && distanceM > 0 : durationMin !== null

  async function save() {
    if (!valid) return
    setBusy(true)
    try {
      const base = {
        plannedSessionId: null,
        date,
        type,
        status: 'done' as const,
        ...(durationMin === null ? {} : { durationMin }),
        ...(rpe === null ? {} : { sessionRpe: rpe }),
        notes: 'Trening poza planem',
      }

      if (isCardio && distanceM !== null) {
        await sessionLogRepo.recordCardio(base, {
          distanceM,
          durationSec: (durationMin ?? 0) * 60,
          ...(avgHr === null ? {} : { avgHr }),
        })
      } else {
        // Bez serii: to log faktu, nie sesji do progresji. Progresja liczy się
        // z zaplanowanych sesji, żeby dodatkowy trening jej nie zaburzał.
        await sessionLogRepo.record(base)
      }

      setDurationMin(null)
      setDistanceM(null)
      setAvgHr(null)
      setRpe(null)
      onSaved()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} title="Trening poza planem" onClose={onClose}>
      <div className="grid gap-3">
        <Field label="Co to było">
          <div className="grid grid-cols-3 gap-2">
            {TYPE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setType(option.value)}
                className={`min-h-11 rounded-xl border px-2 text-sm transition-colors ${
                  type === option.value
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-strong)]/15 font-semibold'
                    : 'border-[var(--color-border)] bg-[var(--color-surface-2)]'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </Field>

        {isCardio && (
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
        )}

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
          {isCardio ? (
            <Field label="Tętno śr." hint="Opcjonalnie">
              <NumberInput value={avgHr} onChange={setAvgHr} min={40} max={230} placeholder="—" />
            </Field>
          ) : (
            <Field label="RPE" hint="Opcjonalnie">
              <NumberInput value={rpe} onChange={setRpe} min={1} max={10} step={0.5} placeholder="—" />
            </Field>
          )}
        </div>

        <Callout>
          Ten wpis nie wpływa na obciążenia w kolejnym tygodniu — progresję liczymy
          tylko z sesji zaplanowanych, żeby dodatkowy trening jej nie zaburzał.
        </Callout>

        <Button onClick={save} disabled={!valid || busy} className="w-full">
          {busy ? 'Zapisywanie…' : 'Zapisz trening'}
        </Button>
      </div>
    </Sheet>
  )
}
