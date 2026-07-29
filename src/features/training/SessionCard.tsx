import { Link } from 'react-router-dom'
import type { PlannedSession, SessionLog, SessionStatus } from '@/domain/types'
import { WEEKDAY_LABELS } from '@/lib/labels'
import { sessionSummary, sessionTitle } from '@/lib/format'
import { Badge } from '@/components/ui'

const STATUS_TONE: Record<SessionStatus, 'ok' | 'warn' | 'danger'> = {
  done: 'ok',
  partial: 'warn',
  skipped: 'danger',
}

const STATUS_LABEL: Record<SessionStatus, string> = {
  done: 'wykonane',
  partial: 'częściowo',
  skipped: 'pominięte',
}

export function SessionCard({
  session,
  log,
  showWeekday = false,
}: {
  session: PlannedSession
  log: SessionLog | undefined
  showWeekday?: boolean
}) {
  const isRest = session.type === 'rest'

  const content = (
    <div
      className={`rounded-2xl border p-3 ${
        isRest
          ? 'border-dashed border-[var(--color-border)] bg-transparent'
          : 'border-[var(--color-border)] bg-[var(--color-surface)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {showWeekday && (
              <span className="text-xs font-medium text-[var(--color-text-dim)]">
                {WEEKDAY_LABELS[session.dayOfWeek]}
              </span>
            )}
            {session.phase === 'deload' && <Badge tone="accent">deload</Badge>}
            {session.phase === 'taper' && <Badge tone="accent">tapering</Badge>}
            {log && <Badge tone={STATUS_TONE[log.status]}>{STATUS_LABEL[log.status]}</Badge>}
          </div>
          <p className={`mt-0.5 font-medium ${isRest ? 'text-[var(--color-text-dim)]' : ''}`}>
            {sessionTitle(session)}
          </p>
          <p className="mt-0.5 text-sm text-[var(--color-text-dim)]">{sessionSummary(session)}</p>
        </div>
        {!isRest && <span className="text-[var(--color-text-dim)]">›</span>}
      </div>
    </div>
  )

  // Dzień odpoczynku nie ma czego logować — nie jest klikalny.
  if (isRest) return content
  return (
    <Link to={`/trening/${session.id}`} className="block">
      {content}
    </Link>
  )
}
