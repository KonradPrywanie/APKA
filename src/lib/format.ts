import type { PlannedSession, RunPayload, StrengthPayload, SwimPayload } from '@/domain/types'
import { SESSION_TYPE_LABELS } from './labels'

const FOCUS_LABELS: Record<StrengthPayload['focus'], string> = {
  full: 'całe ciało',
  upper: 'górna część',
  lower: 'dolna część',
  push: 'pchanie',
  pull: 'ciągnięcie',
  legs: 'nogi',
  glutes: 'biodra i pośladki',
}

const STROKE_LABELS: Record<SwimPayload['stroke'], string> = {
  freestyle: 'kraul',
  breaststroke: 'klasyczny',
  backstroke: 'grzbietowy',
  butterfly: 'delfin',
  any: 'dowolny styl',
}

export function formatPace(secPerKm: number): string {
  const minutes = Math.floor(secPerKm / 60)
  const seconds = secPerKm % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function formatDuration(totalSec: number): string {
  const hours = Math.floor(totalSec / 3600)
  const minutes = Math.round((totalSec % 3600) / 60)
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`
}

export function formatDistance(meters: number): string {
  return meters >= 1000
    ? `${(meters / 1000).toFixed(1).replace('.', ',')} km`
    : `${meters} m`
}

export function sessionTitle(session: PlannedSession): string {
  const payload = session.payload
  switch (payload.kind) {
    case 'strength':
      return `${SESSION_TYPE_LABELS.strength} — ${FOCUS_LABELS[payload.focus]}`
    case 'run':
      return payload.intervals ? 'Bieganie — interwały' : 'Bieganie — spokojne'
    case 'swim':
      return `Pływanie — ${STROKE_LABELS[payload.stroke]}`
    case 'rest':
      return 'Odpoczynek'
  }
}

/** Jednowierszowe podsumowanie sesji do listy i kafla „Dziś". */
export function sessionSummary(session: PlannedSession): string {
  const payload = session.payload
  switch (payload.kind) {
    case 'strength': {
      const sets = payload.exercises.reduce((total, e) => total + e.sets.length, 0)
      return `${payload.exercises.length} ćwiczeń, ${sets} serii, ~${payload.estimatedMinutes} min`
    }
    case 'run': {
      const parts = [
        formatDistance(payload.distanceM),
        `${formatPace(payload.targetPaceSecPerKm)}/km`,
        `strefa ${payload.zone}`,
      ]
      if (payload.intervals) parts.push(payload.intervals)
      return parts.join(' · ')
    }
    case 'swim':
      return `${payload.distanceM} m · ${payload.sets} serii · przerwa ${payload.restSec} s`
    case 'rest':
      return payload.note ?? 'Dzień wolny'
  }
}

export function runPayloadOf(session: PlannedSession): RunPayload | null {
  return session.payload.kind === 'run' ? session.payload : null
}

export function strengthPayloadOf(session: PlannedSession): StrengthPayload | null {
  return session.payload.kind === 'strength' ? session.payload : null
}

export function swimPayloadOf(session: PlannedSession): SwimPayload | null {
  return session.payload.kind === 'swim' ? session.payload : null
}

/** Liczba z polskim przecinkiem, bez zbędnych zer. */
export function pl(value: number, decimals = 1): string {
  return value.toFixed(decimals).replace(/[.,]?0+$/, '').replace('.', ',')
}

export function signed(value: number, decimals = 1): string {
  return `${value > 0 ? '+' : ''}${pl(value, decimals)}`
}

/** `2026-08-05` → `środa, 5 sierpnia`. */
export function formatDateLong(isoDate: string): string {
  return formatIso(isoDate, { weekday: 'long', day: 'numeric', month: 'long' })
}

/** `2026-08-05` → `5 sie`. Krótko, bo trafia na przyciski przełącznika tygodni. */
export function formatDayMonth(isoDate: string): string {
  return formatIso(isoDate, { day: 'numeric', month: 'short' }).replace(/\.$/, '')
}

/**
 * Zakres tygodnia: `1 sie – 7 sie`.
 *
 * Numer tygodnia sam nie mówi, o który odcinek kalendarza chodzi, a tydzień tej
 * aplikacji zaczyna się w sobotę — czyli nie tam, gdzie odruchowo zakłada
 * większość kalendarzy. Dlatego zakres pokazujemy wprost, wszędzie tak samo:
 * w planie, w jadłospisie i na liście zakupów.
 */
export function formatWeekRange(weekStartIso: string, weekEndIso: string): string {
  return `${formatDayMonth(weekStartIso)} – ${formatDayMonth(weekEndIso)}`
}

/** Odmiana po liczebniku: 1 tydzień, 2–4 tygodnie, 5+ tygodni. */
export function weeksLabel(weeks: number): string {
  if (weeks === 1) return '1 tydzień'
  const rest = weeks % 10
  const teens = weeks % 100
  const plural = rest >= 2 && rest <= 4 && !(teens >= 12 && teens <= 14)
  return `${weeks} ${plural ? 'tygodnie' : 'tygodni'}`
}

function formatIso(isoDate: string, options: Intl.DateTimeFormatOptions): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const date = new Date(Date.UTC(year ?? 2000, (month ?? 1) - 1, day ?? 1, 12))
  return new Intl.DateTimeFormat('pl-PL', { ...options, timeZone: 'UTC' }).format(date)
}
