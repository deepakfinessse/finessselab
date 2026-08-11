/** Date helpers. Everything is stored as an ISO string; comparisons happen on day boundaries. */

export const DAY = 86_400_000

export function iso(d: Date): string {
  return d.toISOString()
}

export function startOfDay(d: Date | string): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

export function addDays(d: Date | string, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

/** Whole days from today to `date`. Negative = in the past. */
export function daysUntil(date: string | Date): number {
  return Math.round((startOfDay(date).getTime() - startOfDay(new Date()).getTime()) / DAY)
}

export function daysBetween(a: string | Date, b: string | Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY)
}

export function isOverdue(endDate: string, stage: string): boolean {
  return stage !== 'completed' && daysUntil(endDate) < 0
}

export function fmtDate(d: string | Date): string {
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
}

export function fmtDateFull(d: string | Date): string {
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function fmtInput(d: string | Date): string {
  const x = new Date(d)
  const m = `${x.getMonth() + 1}`.padStart(2, '0')
  const day = `${x.getDate()}`.padStart(2, '0')
  return `${x.getFullYear()}-${m}-${day}`
}

export function relative(d: string | Date): string {
  const diff = Date.now() - new Date(d).getTime()
  const mins = Math.round(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.round(hrs / 24)
  if (days < 30) return `${days}d ago`
  return fmtDate(d)
}

/** "in 3 days" / "2 days overdue" / "due today" */
export function dueLabel(endDate: string): string {
  const n = daysUntil(endDate)
  if (n === 0) return 'due today'
  if (n === 1) return 'due tomorrow'
  if (n > 1) return `in ${n} days`
  if (n === -1) return '1 day overdue'
  return `${Math.abs(n)} days overdue`
}

export function monthKey(d: string | Date): string {
  const x = new Date(d)
  return `${x.getFullYear()}-${`${x.getMonth() + 1}`.padStart(2, '0')}`
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
}

export function weekdayShort(d: Date): string {
  return d.toLocaleDateString('en-GB', { weekday: 'short' })[0]
}

/** Working days between two dates, excluding weekends. */
export function workingDays(a: string | Date, b: string | Date): number {
  let count = 0
  const cur = startOfDay(a)
  const end = startOfDay(b)
  while (cur <= end) {
    const day = cur.getDay()
    if (day !== 0 && day !== 6) count++
    cur.setDate(cur.getDate() + 1)
  }
  return count
}
