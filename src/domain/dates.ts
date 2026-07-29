import type { IsoDate, Weekday } from './types'

const MS_PER_DAY = 86_400_000

/** Parsuje `YYYY-MM-DD` jako południe UTC — odporne na strefy i czas letni. */
export function parseIsoDate(date: IsoDate): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) throw new RangeError(`Nieprawidłowa data: ${date}`)
  const [, y, m, d] = match
  return Date.UTC(Number(y), Number(m) - 1, Number(d), 12)
}

export function toIsoDate(value: Date | number): IsoDate {
  const d = typeof value === 'number' ? new Date(value) : value
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayIso(now = new Date()): IsoDate {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`
}

export function diffDays(from: IsoDate, to: IsoDate): number {
  return Math.round((parseIsoDate(to) - parseIsoDate(from)) / MS_PER_DAY)
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return toIsoDate(parseIsoDate(date) + days * MS_PER_DAY)
}

/** ISO-8601: 1 = poniedziałek … 7 = niedziela. */
export function isoWeekday(date: IsoDate): Weekday {
  const jsDay = new Date(parseIsoDate(date)).getUTCDay() // 0 = niedziela
  return (jsDay === 0 ? 7 : jsDay) as Weekday
}

export function startOfIsoWeek(date: IsoDate): IsoDate {
  return addDays(date, -(isoWeekday(date) - 1))
}

/** Kolejne daty od `from` do `to` włącznie. */
export function dateRange(from: IsoDate, to: IsoDate): IsoDate[] {
  const total = diffDays(from, to)
  if (total < 0) return []
  return Array.from({ length: total + 1 }, (_, i) => addDays(from, i))
}
