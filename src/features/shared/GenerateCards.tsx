import { useState } from 'react'
import type { Macros, Profile } from '@/domain/types'
import type { PlanTimeline } from '@/domain/training/planGenerator'
import { startOfIsoWeek, todayIso } from '@/domain/dates'
import { planRepo, type GeneratedPlanResult } from '@/db/planRepo'
import { dietRepo } from '@/db/dietRepo'
import { shoppingRepo } from '@/db/shoppingRepo'
import { Button, Callout, Card, SectionTitle } from '@/components/ui'

/**
 * Generowanie jest jawną akcją użytkownika, nie efektem ubocznym wejścia
 * na ekran. Powód: generator zwraca ostrzeżenia (brak sprzętu na jakiś
 * wzorzec ruchowy, dni bez rozwiązania w diecie) i te ostrzeżenia trzeba
 * pokazać w momencie, w którym użytkownik ich oczekuje.
 */

function usePlanGeneration(profile: Profile) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<GeneratedPlanResult | null>(null)

  async function generate() {
    setBusy(true)
    try {
      setResult(await planRepo.generateAndSave(profile, todayIso()))
    } finally {
      setBusy(false)
    }
  }

  return { busy, result, generate }
}

export function PlanSetupCard({ profile }: { profile: Profile }) {
  const { busy, result, generate } = usePlanGeneration(profile)

  return (
    <Card>
      <SectionTitle hint="Bloki 3 + 1: trzy tygodnie narastającej objętości, czwarty to deload. Obciążenia na kolejne tygodnie policzą się z tego, co faktycznie wykonasz.">
        Brak planu treningowego
      </SectionTitle>
      <Button onClick={generate} disabled={busy} className="w-full">
        {busy ? 'Generowanie…' : 'Wygeneruj plan na 12 tygodni'}
      </Button>
      <GenerationNotes result={result} />
    </Card>
  )
}

/**
 * Odnowienie planu po ostatnim tygodniu.
 *
 * Bez tego plan kończył się w ciszy: sesji nie było, a ekran nie mówił,
 * dlaczego i co dalej. Nowy plan przenosi osiągnięte ciężary z logu, więc
 * odnowienie nie cofa dorobku.
 */
export function PlanRenewalCard({
  profile,
  timeline,
}: {
  profile: Profile
  timeline: PlanTimeline
}) {
  const { busy, result, generate } = usePlanGeneration(profile)
  const copy = renewalCopy(timeline)

  return (
    <Card>
      <SectionTitle hint={copy.hint}>{copy.title}</SectionTitle>

      <Button
        variant={timeline.isFinished ? 'primary' : 'ghost'}
        onClick={generate}
        disabled={busy}
        className="w-full"
      >
        {busy ? 'Generowanie…' : copy.action}
      </Button>

      <GenerationNotes result={result} />
    </Card>
  )
}

/** Trzy sytuacje: plan wyczerpany, ostatni tydzień, środek planu. */
function renewalCopy(timeline: PlanTimeline): { title: string; hint: string; action: string } {
  if (timeline.isFinished) {
    return {
      title: 'Plan się zakończył',
      hint: `Plan obejmował okres do ${timeline.lastDate}. Nowy zacznie się dziś i przeniesie ciężary, które już osiągnąłeś.`,
      action: 'Odnów plan na kolejne 12 tygodni',
    }
  }
  if (timeline.isFinalWeek) {
    return {
      title: 'Plan kończy się w tym tygodniu',
      hint: `Ostatni dzień to ${timeline.lastDate}. Możesz odnowić plan już teraz — osiągnięte ciężary zostaną przeniesione.`,
      action: 'Odnów plan na kolejne 12 tygodni',
    }
  }
  return {
    title: 'Nowy plan',
    hint: 'Regeneracja archiwizuje obecny plan. Zalogowane treningi zostają nietknięte, osiągnięte ciężary i pozycja w cyklu są przenoszone.',
    action: 'Wygeneruj plan od nowa',
  }
}

function GenerationNotes({ result }: { result: GeneratedPlanResult | null }) {
  if (!result) return null

  return (
    <div className="mt-3 grid gap-2">
      {result.carriedLoadCount > 0 && (
        <Callout tone="info" title="Ciężary przeniesione z historii">
          {result.carriedLoadCount} ćwiczeń dostało obciążenie z Twoich ostatnich sesji.
          Kolejne tygodnie podniesie progresja z tego, co zalogujesz — plan nie zgaduje,
          o ile urośniesz.
        </Callout>
      )}
      {result.blockOffsetWeeks > 0 && (
        <Callout tone="info">
          Zachowano pozycję w cyklu — nie wracasz do pierwszego tygodnia akumulacji,
          a deload wypadnie w swoim terminie.
        </Callout>
      )}
      {result.warnings.map((warning) => (
        <Callout key={warning} tone="warn">
          {warning}
        </Callout>
      ))}
      {result.warnings.length === 0 && result.carriedLoadCount === 0 && (
        <Callout tone="info">Plan wygenerowany bez ostrzeżeń.</Callout>
      )}
    </div>
  )
}

export function DietSetupCard({
  profile,
  targets,
  weekStart,
}: {
  profile: Profile
  targets: Macros
  weekStart?: string
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string[] | null>(null)

  async function generate() {
    setBusy(true)
    try {
      const start = startOfIsoWeek(weekStart ?? todayIso())
      const result = await dietRepo.generateWeek(profile, start, targets)
      setFailed(result.failedDates)
      // Lista zakupów wynika z jadłospisu — budujemy ją od razu,
      // żeby użytkownik nie musiał pamiętać o drugim kroku.
      if (result.saved > 0) await shoppingRepo.build(start)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <SectionTitle
        hint={`Cel: ${targets.kcal} kcal, ${targets.proteinG} g białka, ${targets.fatG} g tłuszczu, ${targets.carbsG} g węglowodanów. Lista zakupów powstanie automatycznie.`}
      >
        Brak jadłospisu na ten tydzień
      </SectionTitle>
      <Button onClick={generate} disabled={busy} className="w-full">
        {busy ? 'Generowanie…' : 'Wygeneruj jadłospis na tydzień'}
      </Button>
      {failed && failed.length > 0 && (
        <div className="mt-3">
          <Callout tone="warn" title="Część dni bez rozwiązania">
            Dla {failed.join(', ')} wykluczenia z profilu nie pozostawiły żadnej opcji dla
            któregoś posiłku. Poluzuj alergeny lub listę „czego nie jem".
          </Callout>
        </div>
      )}
    </Card>
  )
}
