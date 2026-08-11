/**
 * Performance evaluation and the live support snapshot.
 *
 * Two different questions, deliberately kept apart:
 *   · Evaluation looks backwards — did this person deliver, and how cleanly?
 *   · The support snapshot looks at right now — is this person in trouble today?
 *
 * A good evaluation score and an urgent support signal can coexist. That is the point:
 * strong people get overloaded precisely because they are strong.
 */

import { type Task, type User, PRIORITY_META, TONE } from './types'
import { addDays, daysBetween, daysUntil } from './date'
import { loadFor, riskFor, type Ctx } from './ai'

export interface Facet {
  key: string
  label: string
  /** 0–1. Higher is always better, whatever the underlying metric. */
  value: number
  weight: number
  detail: string
}

export interface Evaluation {
  userId: string
  score: number // 0–100
  band: 'exceptional' | 'strong' | 'steady' | 'needs_attention'
  facets: Facet[]
  headline: string
  narrative: string[]
  strengths: string[]
  watch: string[]
  /** Completed count in window — evaluations below 4 are marked provisional. */
  sample: number
  provisional: boolean
  trend: number[]
}

const BAND_TONE: Record<Evaluation['band'], string> = {
  exceptional: TONE.green,
  strong: TONE.blue,
  steady: TONE.yellow,
  needs_attention: TONE.orange,
}

export function bandTone(band: Evaluation['band']): string {
  return BAND_TONE[band]
}

function clamp01(n: number) {
  return Math.max(0, Math.min(1, n))
}

export function evaluate(user: User, ctx: Ctx, windowDays = 180): Evaluation {
  const since = addDays(new Date(), -windowDays)
  const mine = ctx.tasks.filter((t) => !t.archived && t.assigneeId === user.id)
  const closed = mine.filter((t) => t.completedAt && new Date(t.completedAt) >= since)
  const live = mine.filter((t) => t.stage !== 'completed')

  // 1. Reliability — did it land by the date it was promised for.
  const onTime = closed.filter((t) => daysBetween(t.slaDueAt ?? t.endDate, t.completedAt!) <= 0)
  const reliability = closed.length ? onTime.length / closed.length : 0.5

  // 2. Quality — how often work survived review without being sent back.
  const revisions = closed.reduce((a, t) => a + (t.revisionCount ?? 0), 0)
  const quality = closed.length ? clamp01(1 - revisions / (closed.length * 1.5)) : 0.5

  // 3. Throughput — hours of work closed per week against capacity.
  const hoursClosed = closed.reduce((a, t) => a + t.estimateHours, 0)
  const weeks = windowDays / 7
  const throughput = clamp01(hoursClosed / weeks / Math.max(1, user.capacityHours * 0.55))

  // 4. Cycle discipline — how much of the planned window was actually used.
  const cycles = closed
    .map((t) => {
      const planned = Math.max(1, daysBetween(t.startDate, t.slaDueAt ?? t.endDate))
      const actual = Math.max(1, daysBetween(t.startDate, t.completedAt!))
      return actual / planned
    })
    .filter((n) => Number.isFinite(n))
  const avgCycle = cycles.length ? cycles.reduce((a, b) => a + b, 0) / cycles.length : 1
  const discipline = clamp01(1.35 - avgCycle)

  // 5. Escalation hygiene — blockers raised early are a virtue, not a failure.
  const withBlockers = closed.filter((t) => t.blockers.length)
  const earlyFlags = withBlockers.filter((t) => {
    const b = t.blockers[0]
    const window = Math.max(1, daysBetween(t.startDate, t.slaDueAt ?? t.endDate))
    return daysBetween(t.startDate, b.raisedAt) / window < 0.6
  })
  const hygiene = withBlockers.length ? earlyFlags.length / withBlockers.length : 0.72

  // 6. Current control — is today's board under control.
  const overdueNow = live.filter((t) => daysUntil(t.endDate) < 0).length
  const control = clamp01(1 - overdueNow / Math.max(3, live.length))

  const facets: Facet[] = [
    {
      key: 'reliability',
      label: 'Reliability',
      value: reliability,
      weight: 0.3,
      detail: closed.length ? `${onTime.length} of ${closed.length} closed on or before the due date` : 'No completions in window',
    },
    {
      key: 'quality',
      label: 'First-pass quality',
      value: quality,
      weight: 0.2,
      detail: revisions ? `${revisions} revision round${revisions === 1 ? '' : 's'} across ${closed.length} tasks` : 'Cleared review first time, every time',
    },
    {
      key: 'throughput',
      label: 'Throughput',
      value: throughput,
      weight: 0.18,
      detail: `${Math.round(hoursClosed)}h closed — ${(hoursClosed / weeks).toFixed(1)}h per week`,
    },
    {
      key: 'discipline',
      label: 'Cycle discipline',
      value: discipline,
      weight: 0.12,
      detail: cycles.length ? `Uses ${Math.round(avgCycle * 100)}% of the planned window on average` : 'Not enough closed work to read',
    },
    {
      key: 'hygiene',
      label: 'Escalation hygiene',
      value: hygiene,
      weight: 0.1,
      detail: withBlockers.length
        ? `${earlyFlags.length} of ${withBlockers.length} blockers raised in the first half of the window`
        : 'No blockers raised in this period',
    },
    {
      key: 'control',
      label: 'Board control',
      value: control,
      weight: 0.1,
      detail: overdueNow ? `${overdueNow} of ${live.length} live tasks past due` : `${live.length} live, none past due`,
    },
  ]

  const score = Math.round(facets.reduce((a, f) => a + f.value * f.weight, 0) * 100)
  const band: Evaluation['band'] =
    score >= 82 ? 'exceptional' : score >= 68 ? 'strong' : score >= 52 ? 'steady' : 'needs_attention'

  const sorted = [...facets].sort((a, b) => b.value - a.value)
  const strengths = sorted.filter((f) => f.value >= 0.75).map((f) => `${f.label} — ${f.detail.toLowerCase()}`)
  const watch = sorted
    .filter((f) => f.value < 0.55)
    .reverse()
    .map((f) => `${f.label} — ${f.detail.toLowerCase()}`)

  const load = loadFor(user.id, ctx)
  const headline =
    band === 'exceptional'
      ? 'Delivering above the line on every axis that matters'
      : band === 'strong'
        ? 'Solid and predictable, with one axis worth a conversation'
        : band === 'steady'
          ? 'Holding the line, but the margin is thin'
          : 'Under water — this needs an intervention, not a note'

  const narrative: string[] = []
  narrative.push(
    closed.length
      ? `Closed ${closed.length} task${closed.length === 1 ? '' : 's'} in the last ${Math.round(windowDays / 30)} months, ${onTime.length} of them on time — a ${Math.round(reliability * 100)}% reliability read.`
      : `No completions in the last ${Math.round(windowDays / 30)} months, so this score is a placeholder rather than a judgement.`,
  )
  if (revisions > 0) {
    narrative.push(
      `Work came back from review ${revisions} time${revisions === 1 ? '' : 's'}. That is ${revisions > closed.length * 0.4 ? 'high enough to be a briefing problem rather than an execution one' : 'within a normal range for this volume'}.`,
    )
  } else if (closed.length >= 3) {
    narrative.push('Nothing has been sent back from review in this window, which is the clearest signal of first-pass quality there is.')
  }
  narrative.push(
    load.ratio > 1.15
      ? `Currently carrying ${load.hours}h against ${load.capacity}h of weekly capacity — ${Math.round(load.ratio * 100)}%. Any new work should displace something, not stack on top.`
      : load.ratio < 0.5
        ? `Running at ${Math.round(load.ratio * 100)}% of capacity with ${load.hours}h committed. There is genuine room here.`
        : `Loaded at ${Math.round(load.ratio * 100)}% of weekly capacity — the healthy band.`,
  )
  if (overdueNow) {
    narrative.push(
      `${overdueNow} live task${overdueNow === 1 ? ' is' : 's are'} already past due. Whatever the historical numbers say, that is the thing to fix this week.`,
    )
  }

  // 6-month rolling score trend for the sparkline.
  const trend: number[] = []
  for (let i = 5; i >= 0; i--) {
    const from = addDays(new Date(), -(i + 1) * 30)
    const to = addDays(new Date(), -i * 30)
    const bucket = mine.filter((t) => t.completedAt && new Date(t.completedAt) >= from && new Date(t.completedAt) < to)
    const ok = bucket.filter((t) => daysBetween(t.slaDueAt ?? t.endDate, t.completedAt!) <= 0).length
    trend.push(bucket.length ? ok / bucket.length : -1)
  }

  return {
    userId: user.id,
    score,
    band,
    facets,
    headline,
    narrative,
    strengths,
    watch,
    sample: closed.length,
    provisional: closed.length < 4,
    trend,
  }
}

/* ── Live support snapshot ───────────────────────────────────── */

export interface SupportSignal {
  userId: string
  level: 'ok' | 'watch' | 'needs_help' | 'critical'
  score: number
  reasons: string[]
  /** What an admin should actually do, in order. */
  actions: { label: string; detail: string; type: 'reassign' | 'extend' | 'unblock' | 'pair' | 'approve' }[]
  liveTasks: Task[]
}

export function supportSignal(user: User, ctx: Ctx): SupportSignal {
  const live = ctx.tasks.filter((t) => !t.archived && t.assigneeId === user.id && t.stage !== 'completed')
  const load = loadFor(user.id, ctx)
  const overdue = live.filter((t) => daysUntil(t.endDate) < 0)
  const blocked = live.filter((t) => t.blockers.some((b) => !b.resolvedAt))
  const clientBlocked = blocked.filter((t) => t.blockers.some((b) => !b.resolvedAt && b.side === 'client'))
  const atRisk = live.filter((t) => riskFor(t, ctx).score >= 45)
  const inReview = live.filter((t) => t.stage === 'in_review')
  const stale = live.filter((t) => Math.abs(daysBetween(t.updatedAt, new Date())) >= 7 && t.stage !== 'open')

  const reasons: string[] = []
  let score = 0

  if (load.ratio > 1.3) {
    score += 34
    reasons.push(`Carrying ${load.hours}h against ${load.capacity}h of capacity — ${Math.round(load.ratio * 100)}%`)
  } else if (load.ratio > 1.05) {
    score += 18
    reasons.push(`Slightly over capacity at ${Math.round(load.ratio * 100)}%`)
  }

  if (overdue.length) {
    score += 20 + overdue.length * 8
    reasons.push(`${overdue.length} task${overdue.length === 1 ? '' : 's'} already past due`)
  }
  if (atRisk.length >= 2) {
    score += 14
    reasons.push(`${atRisk.length} more predicted to slip`)
  }
  if (clientBlocked.length) {
    score += 16
    reasons.push(`${clientBlocked.length} frozen on the client side — outside their control`)
  } else if (blocked.length) {
    score += 9
    reasons.push(`${blocked.length} blocked internally`)
  }
  if (stale.length) {
    score += 10
    reasons.push(`${stale.length} untouched for a week or more`)
  }
  if (live.filter((t) => t.priority === 'critical').length >= 2) {
    score += 10
    reasons.push('Two or more Critical items running at once')
  }

  score = Math.min(100, score)
  const level: SupportSignal['level'] = score >= 62 ? 'critical' : score >= 40 ? 'needs_help' : score >= 20 ? 'watch' : 'ok'

  const actions: SupportSignal['actions'] = []
  if (clientBlocked.length) {
    actions.push({
      label: 'Escalate the client blocker',
      detail: `${clientBlocked.length} item${clientBlocked.length === 1 ? '' : 's'} cannot move without a client decision. Send the escalation today so the delay lands on their side of the ledger.`,
      type: 'unblock',
    })
  }
  if (load.ratio > 1.15 && live.length > 1) {
    // Hand off the least urgent thing that is not already in review.
    const movable = [...live]
      .filter((t) => t.stage !== 'in_review')
      .sort((a, b) => PRIORITY_META[a.priority].weight - PRIORITY_META[b.priority].weight || b.estimateHours - a.estimateHours)[0]
    actions.push({
      label: 'Move one task off their plate',
      detail: `They are ${Math.round((load.ratio - 1) * 100)}% over. Handing off "${movable?.title ?? 'the lowest-priority item'}" is the smallest change that restores headroom.`,
      type: 'reassign',
    })
  }
  if (overdue.length) {
    actions.push({
      label: 'Re-baseline the overdue dates',
      detail: `${overdue.length} date${overdue.length === 1 ? ' is' : 's are'} already wrong. Setting an honest date is worth more than chasing a dead one.`,
      type: 'extend',
    })
  }
  if (inReview.length >= 2) {
    actions.push({
      label: 'Clear their review queue',
      detail: `${inReview.length} finished items are waiting on approval — that is ${inReview.reduce((a, t) => a + t.estimateHours, 0)}h of their delivered work not counting yet.`,
      type: 'approve',
    })
  }
  if (level !== 'ok' && !actions.length) {
    actions.push({
      label: 'Pair them with someone for a day',
      detail: 'Nothing is structurally broken, but the pressure is showing. A day of shared work usually costs less than a missed date.',
      type: 'pair',
    })
  }

  if (!reasons.length) reasons.push('Load, dates and blockers all inside normal range')

  return { userId: user.id, level, score, reasons, actions, liveTasks: live }
}

export function supportTone(level: SupportSignal['level']): string {
  return { ok: TONE.green, watch: TONE.blue, needs_help: TONE.yellow, critical: TONE.red }[level]
}
