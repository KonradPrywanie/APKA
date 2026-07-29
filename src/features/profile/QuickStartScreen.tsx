import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { bmi, bmiCategory, nutritionTargets } from '@/domain/calc'
import { BMI_CATEGORY_LABELS_PL } from '@/domain/calc/bmi'
import { derivedWeeklySessions } from '@/domain/training/sessionTarget'
import { todayIso } from '@/domain/dates'
import { PRESET_PROFILE } from '@/data/presetProfile'
import { profileRepo, weightRepo } from '@/db/repositories'
import { EQUIPMENT_LABELS, GOAL_LABELS, EMPHASIS_LABELS } from '@/lib/labels'
import {
  Button,
  Callout,
  Card,
  Field,
  NumberInput,
  SectionTitle,
  Stat,
} from '@/components/ui'
import { Screen, ScreenHeader } from '@/app/AppShell'

/**
 * Ekran startowy dla wersji z gotowym profilem.
 *
 * Pyta o JEDNĄ rzecz — wagę. Wszystko inne jest w `PRESET_PROFILE`.
 * Waga nie może mieć wartości domyślnej: od niej zależą BMI, BMR, TDEE i cały
 * jadłospis, więc zaszycie czegokolwiek dałoby plan policzony dla
 * nieistniejącej osoby.
 *
 * Podana waga trafia w DWA miejsca: do profilu jako masa startowa i do
 * pomiarów jako pierwszy wpis z dzisiejszą datą. Bez tego drugiego wykres
 * masy startowałby pusty, a adaptacyjny TDEE nie miałby od czego liczyć
 * — potrzebuje ciągu pomiarów, nie jednej liczby w profilu.
 */
export function QuickStartScreen() {
  const navigate = useNavigate()
  const [weightKg, setWeightKg] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)

  const valid = weightKg !== null && weightKg >= 35 && weightKg <= 300
  const preview = valid
    ? nutritionTargets(
        { ...PRESET_PROFILE, id: 'preview', createdAt: '', updatedAt: '', startWeightKg: weightKg },
        weightKg,
      )
    : null

  async function start() {
    if (!valid || weightKg === null) return
    setSaving(true)
    try {
      await profileRepo.save({ ...PRESET_PROFILE, startWeightKg: weightKg })
      await weightRepo.upsert(todayIso(), weightKg)
      navigate('/', { replace: true })
    } finally {
      setSaving(false)
    }
  }

  const sessions = derivedWeeklySessions(
    PRESET_PROFILE.activityLevel,
    PRESET_PROFILE.experience,
  )

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col">
      <Screen>
        <ScreenHeader title={`Cześć, ${PRESET_PROFILE.name}`} subtitle="Zostało jedno pytanie." />

        <Card>
          <SectionTitle hint="Bez wagi nie da się policzyć zapotrzebowania ani ułożyć jadłospisu — dlatego to jedyna rzecz, której aplikacja nie zgaduje.">
            Ile teraz ważysz?
          </SectionTitle>

          <Field label="Waga" hint="Zapisze się też jako pierwszy pomiar na dziś.">
            <NumberInput
              value={weightKg}
              onChange={setWeightKg}
              min={35}
              max={300}
              step={0.1}
              suffix="kg"
            />
          </Field>

          {preview && (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Stat
                label="BMI"
                value={bmi(weightKg as number, PRESET_PROFILE.heightCm)}
                hint={
                  BMI_CATEGORY_LABELS_PL[
                    bmiCategory(bmi(weightKg as number, PRESET_PROFILE.heightCm))
                  ]
                }
              />
              <Stat label="Cel dzienny" value={preview.kcal} unit="kcal" />
              <Stat label="Białko" value={preview.macros.proteinG} unit="g" />
              <Stat label="Tłuszcz" value={preview.macros.fatG} unit="g" />
            </div>
          )}

          {preview && preview.warnings.length > 0 && (
            <div className="mt-3 grid gap-2">
              {preview.warnings.map((warning) => (
                <Callout key={warning.code} tone="warn">
                  {warning.message}
                </Callout>
              ))}
            </div>
          )}

          <div className="mt-4">
            <Button onClick={start} disabled={!valid || saving} className="w-full">
              {saving ? 'Zapisywanie…' : 'Zaczynamy'}
            </Button>
          </div>
        </Card>

        <Card>
          <SectionTitle hint="Wszystko poniżej możesz później zmienić w zakładce Profil — zmiany od razu przeliczą niewykonane sesje i jadłospis.">
            Reszta jest już ustawiona
          </SectionTitle>
          <dl className="grid gap-2 text-sm">
            <Row
              label="Dane"
              value={`kobieta, ${new Date().getFullYear() - PRESET_PROFILE.birthYear} lat, ${PRESET_PROFILE.heightCm} cm`}
            />
            <Row label="Cel" value={GOAL_LABELS[PRESET_PROFILE.goal]} />
            <Row label="Doświadczenie" value="początkująca" />
            <Row label="Treningi" value={`${sessions} w tygodniu, po ${PRESET_PROFILE.sessionMinutes} min`} />
            <Row
              label="Sprzęt"
              value={PRESET_PROFILE.equipment.map((e) => EQUIPMENT_LABELS[e]).join(', ')}
            />
            <Row label="Nacisk" value={EMPHASIS_LABELS[PRESET_PROFILE.emphasis]} />
            <Row label="Dieta" value="bez ograniczeń, gotowanie na zapas" />
          </dl>

          <div className="mt-3">
            <Callout>
              Punkt wyjścia w bieganiu i pływaniu nie jest ustawiony, więc plan użyje
              wartości dla początkującej: 3 km w tempie 7:00/km i 12 długości basenu.
              Jeśli to nie pasuje, uzupełnij w Profilu — dystanse przeliczą się same.
            </Callout>
          </div>
        </Card>

        <Link to="/profil/kreator" className="block">
          <Button variant="ghost" className="w-full">
            Wolę wypełnić pełny kreator
          </Button>
        </Link>
      </Screen>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-[var(--color-text-dim)]">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  )
}
