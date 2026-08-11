/**
 * Notification engine.
 *
 * Watches task state against a set of rules and composes the messages that should go out.
 * Every field — recipients, CC chain, subject, body — is derived from real state, so what
 * lands in someone's inbox is exactly what the board says. Nothing is invented.
 *
 * Rules fire once per task per rule (tracked on `task.notified`), except the daily overdue
 * escalation, which re-arms each day it stays late.
 */

import {
  type Division,
  type MailMessage,
  type NotifyRule,
  type NotifySettings,
  type Project,
  type Task,
  type User,
  DIVISION_META,
  RULE_META,
  STAGE_META,
  NOTIFY_RULES,
} from './types'
import { daysBetween, daysUntil, dueLabel, fmtDateFull, iso, relative } from './date'
import { riskFor, type Ctx } from './ai'

export const DEFAULT_NOTIFY_SETTINGS: NotifySettings = {
  enabled: true,
  rules: Object.fromEntries(NOTIFY_RULES.map((r) => [r, true])) as Record<NotifyRule, boolean>,
  alwaysCcIds: ['u-admin'],
  escalationCcIds: ['u-exec-founder', 'u-exec-growth'],
  ccDivisionLead: true,
  quietHours: { from: 21, to: 8 },
  reviewBeforeSend: true,
  senderName: 'The Lab — Finessse Interactive',
  senderEmail: 'thelab@finessse.digital',
}

export interface NotifyCtx extends Ctx {
  settings: NotifySettings
  divisionLeads: Record<Division, string>
}

function emailOf(id: string, users: User[]): string | null {
  return users.find((u) => u.id === id)?.email ?? null
}

function nameOf(id: string, users: User[]): string {
  return users.find((u) => u.id === id)?.name ?? 'the team'
}

/** Builds the CC chain: standing recipients, the division lead, and — on escalations — management. */
function ccFor(task: Task, ctx: NotifyCtx, escalate: boolean): string[] {
  const ids = new Set<string>(ctx.settings.alwaysCcIds)
  if (ctx.settings.ccDivisionLead) {
    const lead = ctx.divisionLeads[task.division]
    if (lead && lead !== task.assigneeId) ids.add(lead)
  }
  if (escalate) ctx.settings.escalationCcIds.forEach((id) => ids.add(id))
  task.collaboratorIds.forEach((id) => ids.add(id))
  ids.delete(task.assigneeId)
  return [...ids].map((id) => emailOf(id, ctx.users)).filter(Boolean) as string[]
}

function taskLine(task: Task, project?: Project): string {
  return [
    `Task      ${task.code} — ${task.title}`,
    `Client    ${project?.client ?? '—'} · ${project?.name ?? '—'}`,
    `Division  ${DIVISION_META[task.division].label}`,
    `Stage     ${STAGE_META[task.stage].label}`,
    `Due       ${fmtDateFull(task.endDate)} (${dueLabel(task.endDate)})`,
  ].join('\n')
}

function footer(settings: NotifySettings): string {
  return `\n—\nSent by ${settings.senderName}. Reply on the task thread, not to this address.`
}

interface Draft {
  rule: NotifyRule
  task?: Task
  project?: Project
  to: string[]
  cc: string[]
  subject: string
  body: string
}

/* ── Message composition, one function per rule ─────────────── */

function composeAssigned(task: Task, ctx: NotifyCtx, project?: Project): Draft | null {
  const to = emailOf(task.assigneeId, ctx.users)
  if (!to) return null
  return {
    rule: 'assigned',
    task,
    project,
    to: [to],
    cc: ccFor(task, ctx, false),
    subject: `[${task.code}] Assigned to you — ${task.title}`,
    body: [
      `${nameOf(task.assigneeId, ctx.users).split(' ')[0]},`,
      '',
      `This has been routed to you.`,
      '',
      taskLine(task, project),
      `Estimate  ${task.estimateHours}h`,
      `Priority  ${task.priority}`,
      '',
      task.description,
      '',
      `Move it to Start when you pick it up. If the date is not achievable, say so now rather than on the due date.`,
      footer(ctx.settings),
    ].join('\n'),
  }
}

function composeStage(task: Task, ctx: NotifyCtx, project?: Project): Draft | null {
  const to = emailOf(task.assigneeId, ctx.users)
  if (!to) return null
  return {
    rule: 'stage_changed',
    task,
    project,
    to: [to],
    cc: ccFor(task, ctx, false),
    subject: `[${task.code}] Now ${STAGE_META[task.stage].label} — ${task.title}`,
    body: [`Stage updated ${relative(task.updatedAt)}.`, '', taskLine(task, project), footer(ctx.settings)].join('\n'),
  }
}

function composeDue(task: Task, ctx: NotifyCtx, rule: 'due_soon' | 'due_tomorrow', project?: Project): Draft | null {
  const to = emailOf(task.assigneeId, ctx.users)
  if (!to) return null
  const risk = riskFor(task, ctx)
  const n = daysUntil(task.endDate)
  return {
    rule,
    task,
    project,
    to: [to],
    cc: ccFor(task, ctx, false),
    subject: `[${task.code}] Due ${n === 1 ? 'tomorrow' : `in ${n} days`} — ${task.title}`,
    body: [
      `${nameOf(task.assigneeId, ctx.users).split(' ')[0]},`,
      '',
      `This is due ${dueLabel(task.endDate)} and is currently sitting in ${STAGE_META[task.stage].label}.`,
      '',
      taskLine(task, project),
      '',
      `The Lab reads the slip risk at ${risk.score}/100:`,
      ...risk.reasons.map((r) => `  · ${r}`),
      '',
      n === 1
        ? 'If it will not land tomorrow, flag it today. A date moved in advance is a plan; a date moved after the fact is a miss.'
        : 'Still time to protect the date. Raise a blocker now if something outside your control is in the way.',
      footer(ctx.settings),
    ].join('\n'),
  }
}

function composeOverdue(task: Task, ctx: NotifyCtx, project?: Project): Draft | null {
  const to = emailOf(task.assigneeId, ctx.users)
  if (!to) return null
  const over = Math.abs(daysUntil(task.endDate))
  return {
    rule: 'overdue',
    task,
    project,
    to: [to],
    cc: ccFor(task, ctx, true),
    subject: `[${task.code}] OVERDUE by ${over} day${over === 1 ? '' : 's'} — ${task.title}`,
    body: [
      `${nameOf(task.assigneeId, ctx.users)},`,
      '',
      `This passed its due date ${over} day${over === 1 ? '' : 's'} ago and has not moved to Completed.`,
      '',
      taskLine(task, project),
      `Owner     ${nameOf(task.assigneeId, ctx.users)}`,
      `Lead      ${nameOf(ctx.divisionLeads[task.division], ctx.users)}`,
      '',
      'Reply on the thread today with one of three things: a new date, the blocker in the way, or confirmation it lands before end of day.',
      '',
      'This message repeats daily until the task moves or the date is re-baselined by an admin.',
      footer(ctx.settings),
    ].join('\n'),
  }
}

function composeBlocker(task: Task, ctx: NotifyCtx, rule: 'blocker_raised' | 'blocker_aging', project?: Project): Draft | null {
  const blocker = task.blockers.find((b) => !b.resolvedAt)
  if (!blocker) return null
  const lead = ctx.divisionLeads[task.division]
  const to = [emailOf(lead, ctx.users), emailOf('u-admin', ctx.users)].filter(Boolean) as string[]
  if (!to.length) return null
  const days = Math.abs(daysBetween(blocker.raisedAt, new Date()))
  return {
    rule,
    task,
    project,
    to,
    cc: [...ccFor(task, ctx, rule === 'blocker_aging'), emailOf(task.assigneeId, ctx.users)].filter(Boolean) as string[],
    subject:
      rule === 'blocker_raised'
        ? `[${task.code}] BLOCKED (${blocker.side}) — ${task.title}`
        : `[${task.code}] Blocked ${days} days, no movement — ${task.title}`,
    body: [
      rule === 'blocker_raised'
        ? `${nameOf(task.assigneeId, ctx.users)} has raised a ${blocker.side === 'client' ? 'client-side' : 'internal'} blocker.`
        : `This has been blocked for ${days} days. Escalating.`,
      '',
      taskLine(task, project),
      '',
      `Blocker   ${blocker.side === 'client' ? 'CLIENT SIDE' : 'INTERNAL'}`,
      `Raised    ${relative(blocker.raisedAt)} by ${nameOf(blocker.raisedBy, ctx.users)}`,
      '',
      blocker.description,
      '',
      blocker.side === 'client'
        ? 'This one does not clear itself. Someone needs to own the client conversation today so the delay is documented against their side of the ledger.'
        : 'This is ours to clear. Name the person who can unblock it and the date they will do it by.',
      footer(ctx.settings),
    ].join('\n'),
  }
}

function composeReviewWaiting(task: Task, ctx: NotifyCtx, project?: Project): Draft | null {
  const to = emailOf('u-admin', ctx.users)
  if (!to) return null
  const waiting = Math.abs(daysBetween(task.updatedAt, new Date()))
  return {
    rule: 'review_waiting',
    task,
    project,
    to: [to],
    cc: [emailOf(ctx.divisionLeads[task.division], ctx.users)].filter(Boolean) as string[],
    subject: `[${task.code}] Waiting on your approval — ${waiting} days`,
    body: [
      `${task.title} has been sitting in In Review for ${waiting} days.`,
      '',
      taskLine(task, project),
      `Submitted by  ${nameOf(task.assigneeId, ctx.users)}`,
      `Effort held   ${task.estimateHours}h`,
      '',
      'Work in review is finished work that is not counting yet. Approve it or send it back with a note — either is better than silence.',
      footer(ctx.settings),
    ].join('\n'),
  }
}

function composeRevisions(task: Task, ctx: NotifyCtx, project?: Project): Draft | null {
  const to = emailOf(task.assigneeId, ctx.users)
  if (!to) return null
  const note = task.comments.filter((c) => c.body.startsWith('Revisions requested')).slice(-1)[0]
  return {
    rule: 'revisions_requested',
    task,
    project,
    to: [to],
    cc: ccFor(task, ctx, false),
    subject: `[${task.code}] Revisions requested — ${task.title}`,
    body: [
      `This came back from review and is now in In Progress again.`,
      '',
      taskLine(task, project),
      '',
      note ? note.body : 'See the task thread for the admin note.',
      '',
      `Revision round ${task.revisionCount ?? 1}.`,
      footer(ctx.settings),
    ].join('\n'),
  }
}

function composeCompleted(task: Task, ctx: NotifyCtx, project?: Project): Draft | null {
  const to = emailOf(task.assigneeId, ctx.users)
  if (!to) return null
  const late = task.completedAt ? daysBetween(task.slaDueAt ?? task.endDate, task.completedAt) : 0
  return {
    rule: 'completed',
    task,
    project,
    to: [to],
    cc: ccFor(task, ctx, false),
    subject: `[${task.code}] Approved and closed — ${task.title}`,
    body: [
      `Approved by ${nameOf('u-admin', ctx.users)}.`,
      '',
      taskLine(task, project),
      `Verdict   ${late <= 0 ? `On time${late < 0 ? `, ${Math.abs(late)} day${Math.abs(late) === 1 ? '' : 's'} early` : ''}` : `${late} day${late === 1 ? '' : 's'} over`}`,
      '',
      'Logged against the monthly SLA record.',
      footer(ctx.settings),
    ].join('\n'),
  }
}

/* ── Rule evaluation ─────────────────────────────────────────── */

/** A stable key per firing. The overdue rule includes the day so it re-arms every 24h. */
function fireKey(rule: NotifyRule, task: Task): string {
  if (rule === 'overdue') return `overdue:${new Date().toISOString().slice(0, 10)}`
  if (rule === 'stage_changed') return `stage:${task.stage}`
  if (rule === 'revisions_requested') return `revisions:${task.revisionCount ?? 0}`
  if (rule === 'blocker_raised') return `blocker:${task.blockers.find((b) => !b.resolvedAt)?.id ?? ''}`
  if (rule === 'blocker_aging') return `blockerAging:${task.blockers.find((b) => !b.resolvedAt)?.id ?? ''}`
  return rule
}

/**
 * Which rules are due for a task right now, given what has already fired.
 * Pure — the caller decides whether to queue the results.
 */
export function pendingFor(task: Task, ctx: NotifyCtx): NotifyRule[] {
  if (!ctx.settings.enabled || task.archived) return []
  const fired = new Set(task.notified ?? [])
  const on = (r: NotifyRule) => ctx.settings.rules[r] && !fired.has(fireKey(r, task))
  const out: NotifyRule[] = []

  const openBlocker = task.blockers.find((b) => !b.resolvedAt)
  const remaining = daysUntil(task.endDate)

  if (task.stage === 'completed') {
    if (on('completed')) out.push('completed')
    return out
  }

  if (task.stage === 'open' && on('assigned')) out.push('assigned')
  if (task.stage !== 'open' && on('stage_changed')) out.push('stage_changed')

  if (openBlocker) {
    const age = Math.abs(daysBetween(openBlocker.raisedAt, new Date()))
    if (on('blocker_raised')) out.push('blocker_raised')
    else if (age >= 2 && on('blocker_aging')) out.push('blocker_aging')
  }

  if (remaining < 0 && on('overdue')) out.push('overdue')
  else if (remaining === 1 && on('due_tomorrow')) out.push('due_tomorrow')
  else if (remaining > 1 && remaining <= 3 && on('due_soon')) out.push('due_soon')

  if (task.stage === 'in_review' && Math.abs(daysBetween(task.updatedAt, new Date())) >= 2 && on('review_waiting')) {
    out.push('review_waiting')
  }

  if ((task.revisionCount ?? 0) > 0 && task.stage === 'in_progress' && on('revisions_requested')) {
    out.push('revisions_requested')
  }

  return out
}

export function composeFor(rule: NotifyRule, task: Task, ctx: NotifyCtx): Draft | null {
  const project = ctx.projects.find((p) => p.id === task.projectId)
  switch (rule) {
    case 'assigned':
      return composeAssigned(task, ctx, project)
    case 'stage_changed':
      return composeStage(task, ctx, project)
    case 'due_soon':
    case 'due_tomorrow':
      return composeDue(task, ctx, rule, project)
    case 'overdue':
      return composeOverdue(task, ctx, project)
    case 'blocker_raised':
    case 'blocker_aging':
      return composeBlocker(task, ctx, rule, project)
    case 'review_waiting':
      return composeReviewWaiting(task, ctx, project)
    case 'revisions_requested':
      return composeRevisions(task, ctx, project)
    case 'completed':
      return composeCompleted(task, ctx, project)
    default:
      return null
  }
}

let seq = 0
function msgId() {
  seq += 1
  return `m-${Date.now().toString(36)}-${seq.toString(36)}`
}

export function draftToMessage(d: Draft, suppressed: boolean): MailMessage {
  const to = [...new Set(d.to)]
  // Nobody should appear on both lines — it reads as a mistake and doubles the inbox noise.
  const cc = [...new Set(d.cc)].filter((e) => !to.includes(e))
  return {
    id: msgId(),
    rule: d.rule,
    taskId: d.task?.id,
    projectId: d.project?.id,
    to,
    cc,
    subject: d.subject,
    body: d.body,
    createdAt: iso(new Date()),
    status: suppressed ? 'suppressed' : 'queued',
  }
}

export function inQuietHours(settings: NotifySettings, at = new Date()): boolean {
  const h = at.getHours()
  const { from, to } = settings.quietHours
  return from > to ? h >= from || h < to : h >= from && h < to
}

/** Sweep every task and return the messages that should exist right now. */
export function sweep(ctx: NotifyCtx): { messages: MailMessage[]; marks: { taskId: string; keys: string[] }[] } {
  const messages: MailMessage[] = []
  const marks: { taskId: string; keys: string[] }[] = []
  if (!ctx.settings.enabled) return { messages, marks }

  const quiet = inQuietHours(ctx.settings)

  for (const task of ctx.tasks) {
    const rules = pendingFor(task, ctx)
    if (!rules.length) continue
    const keys: string[] = []
    for (const rule of rules) {
      const draft = composeFor(rule, task, ctx)
      if (!draft || !draft.to.length) continue
      // Reminders and digests hold until working hours; escalations go regardless.
      const holdForQuiet = quiet && RULE_META[rule].kind !== 'escalation'
      messages.push(draftToMessage(draft, holdForQuiet))
      keys.push(fireKey(rule, task))
    }
    if (keys.length) marks.push({ taskId: task.id, keys })
  }

  return { messages, marks }
}

/* ── Weekly digest ───────────────────────────────────────────── */

export function composeDigest(userId: string, ctx: NotifyCtx): MailMessage | null {
  const user = ctx.users.find((u) => u.id === userId)
  if (!user) return null
  const mine = ctx.tasks.filter((t) => !t.archived && t.assigneeId === userId && t.stage !== 'completed')
  const closed = ctx.tasks.filter(
    (t) => t.assigneeId === userId && t.completedAt && Math.abs(daysBetween(t.completedAt, new Date())) <= 7,
  )
  const overdue = mine.filter((t) => daysUntil(t.endDate) < 0)
  const week = mine.filter((t) => daysUntil(t.endDate) >= 0 && daysUntil(t.endDate) <= 7)

  const body = [
    `${user.name.split(' ')[0]}, here is your week.`,
    '',
    `CLOSED LAST WEEK — ${closed.length}`,
    ...(closed.length ? closed.map((t) => `  · ${t.title}`) : ['  · Nothing closed']),
    '',
    `DUE THIS WEEK — ${week.length}`,
    ...(week.length ? week.map((t) => `  · ${t.title} (${dueLabel(t.endDate)})`) : ['  · Nothing due']),
    '',
    `PAST DUE — ${overdue.length}`,
    ...(overdue.length ? overdue.map((t) => `  · ${t.title} (${dueLabel(t.endDate)})`) : ['  · Nothing late']),
    '',
    `Open workload: ${mine.reduce((a, t) => a + t.estimateHours, 0)}h across ${mine.length} tasks.`,
    footer(ctx.settings),
  ].join('\n')

  return {
    id: msgId(),
    rule: 'weekly_digest',
    to: [user.email],
    cc: ctx.settings.alwaysCcIds.map((id) => emailOf(id, ctx.users)).filter(Boolean) as string[],
    subject: `Your week — ${week.length} due, ${overdue.length} late`,
    body,
    createdAt: iso(new Date()),
    status: 'queued',
  }
}
