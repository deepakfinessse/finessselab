/**
 * The Lab intelligence engine.
 *
 * Everything here runs locally and deterministically — no network, no key, no latency.
 * It is a scoring + language model of the agency's own operating rules, which is what
 * makes the suggestions explainable: every recommendation carries the reasons that produced it.
 *
 * `src/lib/llm.ts` layers an optional hosted model on top for free-text generation.
 */

import {
  type Division,
  type Insight,
  type Priority,
  type Project,
  type Stage,
  type Task,
  type User,
  DIVISIONS,
  DIVISION_META,
  PRIORITY_META,
  STAGE_META,
} from './types'
import { addDays, daysBetween, daysUntil, fmtDate, dueLabel, iso, workingDays } from './date'

export interface Ctx {
  tasks: Task[]
  users: User[]
  projects: Project[]
}

/* ────────────────────────────────────────────────────────────────
   1. Division classification
   Keyword → division weights, tuned to how the agency actually talks.
   ──────────────────────────────────────────────────────────────── */

const DIVISION_LEXICON: Record<Division, string[]> = {
  SEO: ['seo', 'crawl', 'sitemap', 'canonical', 'backlink', 'serp', 'ranking', 'keyword', 'index', 'robots', 'core web vitals', 'internal link', 'technical audit', 'organic'],
  GEO: ['geo', 'generative engine', 'llm citation', 'knowledge graph', 'wikidata', 'entity', 'chatgpt', 'perplexity', 'gemini'],
  AEO: ['aeo', 'answer engine', 'featured snippet', 'faq schema', 'people also ask', 'answer block', 'structured answer', 'qapage'],
  AIO: ['aio', 'ai overview', 'ai overviews', 'share of answer', 'prompt set', 'sge', 'answer gap', 'prompt tracking'],
  ORM: ['orm', 'reputation', 'review', 'sentiment', 'trustpilot', 'glassdoor', 'crisis', 'suppression', 'negative press'],
  SEM: ['sem', 'ppc', 'google ads', 'paid search', 'pmax', 'performance max', 'roas', 'cpc', 'bidding', 'programmatic', 'meta ads', 'budget pacing', 'incrementality'],
  SOCIAL_MEDIA: ['social', 'instagram', 'linkedin', 'reels', 'creator', 'influencer', 'community', 'calendar', 'ugc', 'tiktok', 'engagement'],
  WEB_DEVELOPMENT: ['dev', 'build', 'deploy', 'shopify', 'hydrogen', 'react', 'api', 'checkout', 'frontend', 'backend', 'migration', 'staging', 'component', 'bug', 'gtm', 'tracking code'],
  CONTENT_PROJECTS: ['content', 'blog', 'article', 'copy', 'editorial', 'pillar', 'whitepaper', 'newsletter', 'script', 'brief', 'thought leadership', 'style guide'],
  GRAPHICS_DESIGNING: ['design', 'graphic', 'key visual', 'kv', 'banner', 'creative', 'illustration', 'motion', 'after effects', 'figma', 'deck', 'mockup', 'brand asset'],
}

/** Ranked division guesses for a free-text string. */
export function classifyDivision(text: string): { division: Division; confidence: number; hits: string[] }[] {
  const t = ` ${text.toLowerCase()} `
  const scored = DIVISIONS.map((division) => {
    const hits = DIVISION_LEXICON[division].filter((k) => t.includes(k))
    // Longer phrases are stronger evidence than single tokens.
    const raw = hits.reduce((acc, h) => acc + (h.includes(' ') ? 2.4 : 1), 0)
    return { division, raw, hits }
  })
  const total = scored.reduce((a, s) => a + s.raw, 0) || 1
  return scored
    .filter((s) => s.raw > 0)
    .sort((a, b) => b.raw - a.raw)
    .map((s) => ({ division: s.division, confidence: Math.min(0.97, s.raw / total), hits: s.hits }))
}

/* ────────────────────────────────────────────────────────────────
   2. Natural-language quick add
   "Fix checkout bug for Arcline by friday !critical @devansh 6h"
   ──────────────────────────────────────────────────────────────── */

export interface ParsedDraft {
  title: string
  division?: Division
  divisionConfidence: number
  projectId?: string
  assigneeId?: string
  collaboratorIds: string[]
  priority: Priority
  priorityReason: string
  startDate: string
  endDate: string
  dateReason: string
  estimateHours: number
  tokens: { label: string; value: string; kind: 'project' | 'person' | 'date' | 'priority' | 'division' | 'estimate' }[]
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

const URGENCY_WORDS: Record<Priority, string[]> = {
  critical: ['asap', 'urgent', 'critical', 'emergency', 'blocker', 'p0', 'immediately', 'escalation', 'fire'],
  high: ['important', 'high priority', 'priority', 'soon', 'p1', 'client waiting', 'pitch', 'launch'],
  medium: ['normal', 'standard', 'p2'],
  low: ['whenever', 'nice to have', 'backlog', 'low priority', 'someday', 'p3'],
}

function nextWeekday(target: number): Date {
  const now = new Date()
  const diff = (target - now.getDay() + 7) % 7 || 7
  return addDays(now, diff)
}

/** Parse a one-line brief into a fully-formed task draft. */
export function parseQuickAdd(input: string, ctx: Ctx, defaults?: { projectId?: string }): ParsedDraft {
  const raw = input.trim()
  const lower = raw.toLowerCase()
  const tokens: ParsedDraft['tokens'] = []
  let title = raw

  const strip = (re: RegExp) => {
    title = title.replace(re, ' ').replace(/\s{2,}/g, ' ').trim()
  }

  // @person — matched loosely on first name or initials
  const assignees: string[] = []
  for (const m of raw.matchAll(/@([a-zA-Z]+)/g)) {
    const needle = m[1].toLowerCase()
    const user = ctx.users.find(
      (u) =>
        u.name.toLowerCase().split(' ')[0] === needle ||
        u.initials.toLowerCase() === needle ||
        u.name.toLowerCase().replace(/\s/g, '') === needle,
    )
    if (user) {
      assignees.push(user.id)
      tokens.push({ label: 'Person', value: user.name, kind: 'person' })
      strip(new RegExp(`@${m[1]}`, 'i'))
    }
  }

  // #project or a client/project name mentioned inline
  let projectId = defaults?.projectId
  const hashMatch = raw.match(/#([a-zA-Z0-9-]+)/)
  const byName = ctx.projects.find(
    (p) =>
      lower.includes(p.name.toLowerCase()) ||
      lower.includes(p.client.toLowerCase()) ||
      lower.includes(p.client.toLowerCase().split(' ')[0]),
  )
  if (hashMatch) {
    const p = ctx.projects.find((p) => p.name.toLowerCase().replace(/\s/g, '-').includes(hashMatch[1].toLowerCase()))
    if (p) {
      projectId = p.id
      tokens.push({ label: 'Project', value: p.name, kind: 'project' })
      strip(new RegExp(`#${hashMatch[1]}`, 'i'))
    }
  } else if (byName) {
    projectId = byName.id
    tokens.push({ label: 'Project', value: byName.name, kind: 'project' })
  }

  // !priority or urgency language
  let priority: Priority = 'medium'
  let priorityReason = 'No urgency signal — defaulted to Medium'
  const bang = lower.match(/!(critical|high|medium|low)/)
  if (bang) {
    priority = bang[1] as Priority
    priorityReason = `Explicit "!${bang[1]}" flag`
    strip(new RegExp(`!${bang[1]}`, 'i'))
  } else {
    outer: for (const p of ['critical', 'high', 'low'] as Priority[]) {
      for (const w of URGENCY_WORDS[p]) {
        if (lower.includes(w)) {
          priority = p
          priorityReason = `Language signal — "${w}"`
          // Bare urgency markers are signal, not title. Words that carry meaning in the
          // title itself ("launch", "pitch", "escalation") are left where they are.
          if (['asap', 'urgent', 'critical', 'immediately', 'p0', 'p1', 'p2', 'p3'].includes(w)) {
            strip(new RegExp(`\\b${w}\\b[:,]?`, 'i'))
          }
          break outer
        }
      }
    }
  }

  // Dates are read before estimates so "in 5 days 14h" resolves as a deadline plus an
  // estimate, rather than the estimate parser swallowing "5 days".
  let end = addDays(new Date(), 7)
  let dateReason = 'No date found — defaulted to a 7-day window'
  const explicit = raw.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/)
  if (lower.includes('today')) {
    end = new Date()
    dateReason = 'Due today'
    strip(/\btoday\b/i)
  } else if (lower.includes('tomorrow')) {
    end = addDays(new Date(), 1)
    dateReason = 'Due tomorrow'
    strip(/\btomorrow\b/i)
  } else if (/\bnext week\b/.test(lower)) {
    end = addDays(new Date(), 7)
    dateReason = 'Next week'
    strip(/\bnext week\b/i)
  } else if (/\bend of month\b|\beom\b/.test(lower)) {
    const d = new Date()
    end = new Date(d.getFullYear(), d.getMonth() + 1, 0)
    dateReason = 'End of month'
    strip(/\bend of month\b|\beom\b/i)
  } else {
    const inN = lower.match(/\bin (\d{1,2}) (day|days|week|weeks)\b/)
    const weekday = WEEKDAYS.findIndex((d) => new RegExp(`\\b(by |on )?${d}\\b`).test(lower))
    if (inN) {
      const n = parseInt(inN[1], 10)
      end = addDays(new Date(), inN[2].startsWith('week') ? n * 7 : n)
      dateReason = `Relative date — ${inN[0]}`
      strip(new RegExp(inN[0], 'i'))
    } else if (weekday >= 0) {
      end = nextWeekday(weekday)
      dateReason = `Next ${WEEKDAYS[weekday]}`
      strip(new RegExp(`\\b(by |on )?${WEEKDAYS[weekday]}\\b`, 'i'))
    } else if (explicit) {
      const [, d, m, y] = explicit
      const year = y ? (y.length === 2 ? 2000 + +y : +y) : new Date().getFullYear()
      end = new Date(year, +m - 1, +d)
      dateReason = `Explicit date — ${fmtDate(end)}`
      strip(new RegExp(explicit[0].replace(/\//g, '\\/'), 'i'))
    } else if (priority === 'critical') {
      // Something flagged critical with no date is not a next-week problem.
      end = addDays(new Date(), 2)
      dateReason = 'No date given, but flagged critical — pulled to 48 hours'
    }
  }
  tokens.push({ label: 'Due', value: fmtDate(end), kind: 'date' })

  // Estimate: "6h", "3 hours", "2d" — run against what the date parser left behind.
  let estimateHours = 8
  const est = title.toLowerCase().match(/\b(\d{1,3})\s?(h|hr|hrs|hours?|d|days?)\b/)
  if (est) {
    const n = parseInt(est[1], 10)
    estimateHours = est[2].startsWith('d') ? n * 8 : n
    tokens.push({ label: 'Estimate', value: `${estimateHours}h`, kind: 'estimate' })
    strip(new RegExp(`\\b${est[1]}\\s?${est[2]}\\b`, 'i'))
  }

  // Division from the remaining text
  const guesses = classifyDivision(raw)
  const division = guesses[0]?.division
  if (division) {
    tokens.push({ label: 'Division', value: DIVISION_META[division].label, kind: 'division' })
  }

  // If no @person, route to the least-loaded person who covers this division.
  let assigneeId = assignees[0]
  if (!assigneeId && division) {
    const candidate = leastLoadedFor(division, ctx)
    if (candidate) {
      assigneeId = candidate.id
      tokens.push({ label: 'Auto-routed', value: candidate.name, kind: 'person' })
    }
  }

  // Clean connector words left dangling by the strips.
  title = title
    .replace(/\b(by|on|due|for|to|before)\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,–-]+|[\s,–-]+$/g, '')
    .trim()

  const span = Math.max(1, Math.ceil(estimateHours / 5))
  const start = daysUntil(end) > span ? addDays(end, -span) : new Date()

  return {
    title: title || raw,
    division,
    divisionConfidence: guesses[0]?.confidence ?? 0,
    projectId,
    assigneeId,
    collaboratorIds: assignees.slice(1),
    priority,
    priorityReason,
    startDate: iso(start),
    endDate: iso(end),
    dateReason,
    estimateHours,
    tokens,
  }
}

/* ────────────────────────────────────────────────────────────────
   3. Slip prediction — the risk radar
   ──────────────────────────────────────────────────────────────── */

export interface RiskRead {
  score: number // 0–100
  band: 'safe' | 'watch' | 'at_risk' | 'critical'
  reasons: string[]
  /** Days of buffer left after the remaining work is accounted for. */
  buffer: number
}

const STAGE_PROGRESS: Record<Stage, number> = {
  open: 0,
  start: 0.15,
  in_progress: 0.55,
  in_review: 0.88,
  completed: 1,
}

/**
 * `withLoad` exists to break a cycle: the full read factors in how loaded the assignee is,
 * but computing that load needs a risk read of their other tasks. The load pass uses the
 * schedule-only variant, so the two never call each other in a loop.
 */
function computeRisk(task: Task, ctx: Ctx, withLoad: boolean): RiskRead {
  if (task.stage === 'completed') {
    return { score: 0, band: 'safe', reasons: ['Completed'], buffer: 0 }
  }

  const reasons: string[] = []
  let score = 0

  const remaining = daysUntil(task.endDate)
  const progress = STAGE_PROGRESS[task.stage]
  const workLeftDays = Math.ceil(((1 - progress) * task.estimateHours) / 5)
  const buffer = remaining - workLeftDays

  if (remaining < 0) {
    score += 55 + Math.min(25, Math.abs(remaining) * 3)
    reasons.push(`${Math.abs(remaining)} day${Math.abs(remaining) === 1 ? '' : 's'} past the due date`)
  } else if (buffer < 0) {
    score += 34
    reasons.push(`Roughly ${workLeftDays}d of work left against ${remaining}d of runway`)
  } else if (buffer <= 1) {
    score += 20
    reasons.push('Zero slack between remaining effort and the due date')
  } else if (remaining <= 2) {
    score += 12
    reasons.push(`Due ${dueLabel(task.endDate)}`)
  }

  const open = task.blockers.filter((b) => !b.resolvedAt)
  if (open.length) {
    const clientSide = open.some((b) => b.side === 'client')
    score += clientSide ? 26 : 18
    reasons.push(
      clientSide
        ? 'Client-side blocker open — resolution is outside our control'
        : 'Internal blocker still open',
    )
  }

  // Stalled: no update movement relative to how long it has been running.
  const staleDays = daysBetween(task.updatedAt, new Date())
  if (staleDays >= 7 && task.stage !== 'open') {
    score += Math.min(18, staleDays)
    reasons.push(`No movement for ${staleDays} days`)
  }

  if (task.stage === 'open' && remaining <= 3) {
    score += 22
    reasons.push('Still unstarted with the deadline inside 3 days')
  }

  if (task.stage === 'in_review') {
    const inReviewFor = daysBetween(task.updatedAt, new Date())
    if (inReviewFor >= 3) {
      score += 14
      reasons.push(`Waiting on admin approval for ${inReviewFor} days`)
    }
  }

  score += (PRIORITY_META[task.priority].weight - 2) * 4

  // Load pressure on the person holding it.
  if (withLoad) {
    const load = loadFor(task.assigneeId, ctx)
    if (load.ratio > 1.15) {
      score += 12
      reasons.push(`${nameOf(task.assigneeId, ctx)} is at ${Math.round(load.ratio * 100)}% of capacity`)
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)))
  const band = score >= 70 ? 'critical' : score >= 45 ? 'at_risk' : score >= 22 ? 'watch' : 'safe'
  if (!reasons.length) reasons.push('Tracking comfortably against plan')

  return { score, band, reasons, buffer }
}

/**
 * Risk and load are read inside sort comparators and render loops, and each read walks the
 * whole task list. Caching against the identity of the tasks array keeps that linear: the
 * cache is discarded the moment any mutation produces a new array.
 */
const riskCache = new WeakMap<Task[], Map<string, RiskRead>>()
const loadCache = new WeakMap<Task[], Map<string, Load>>()

function cacheFor<T>(store: WeakMap<Task[], Map<string, T>>, tasks: Task[]): Map<string, T> {
  let m = store.get(tasks)
  if (!m) {
    m = new Map()
    store.set(tasks, m)
  }
  return m
}

export function riskFor(task: Task, ctx: Ctx): RiskRead {
  const cache = cacheFor(riskCache, ctx.tasks)
  const hit = cache.get(task.id)
  if (hit) return hit
  const read = computeRisk(task, ctx, true)
  cache.set(task.id, read)
  return read
}

/* ────────────────────────────────────────────────────────────────
   4. Workload
   ──────────────────────────────────────────────────────────────── */

export interface Load {
  userId: string
  activeTasks: number
  hours: number
  capacity: number
  ratio: number
  overdue: number
  atRisk: number
}

export function loadFor(userId: string, ctx: Ctx): Load {
  const cache = cacheFor(loadCache, ctx.tasks)
  const hit = cache.get(userId)
  if (hit) return hit
  const computed = computeLoad(userId, ctx)
  cache.set(userId, computed)
  return computed
}

function computeLoad(userId: string, ctx: Ctx): Load {
  const user = ctx.users.find((u) => u.id === userId)
  const capacity = user?.capacityHours ?? 36
  // Only work due inside the next two weeks presses on this week's capacity.
  const mine = ctx.tasks.filter(
    (t) => !t.archived && t.assigneeId === userId && t.stage !== 'completed' && daysUntil(t.endDate) <= 14,
  )
  const hours = mine.reduce((a, t) => a + t.estimateHours * (1 - STAGE_PROGRESS[t.stage]), 0)
  return {
    userId,
    activeTasks: mine.length,
    hours: Math.round(hours),
    capacity,
    ratio: hours / capacity,
    overdue: mine.filter((t) => daysUntil(t.endDate) < 0).length,
    atRisk: mine.filter((t) => computeRisk(t, ctx, false).score >= 45).length,
  }
}

export function allLoads(ctx: Ctx): Load[] {
  return ctx.users
    .filter((u) => u.role === 'lead' || u.role === 'assignee' || u.role === 'collaborator')
    .map((u) => loadFor(u.id, ctx))
    .sort((a, b) => b.ratio - a.ratio)
}

function leastLoadedFor(division: Division, ctx: Ctx): User | undefined {
  const pool = ctx.users.filter(
    (u) => (u.role === 'assignee' || u.role === 'lead') && u.divisions.includes(division),
  )
  if (!pool.length) return undefined
  return pool.sort((a, b) => loadFor(a.id, ctx).ratio - loadFor(b.id, ctx).ratio)[0]
}

function nameOf(id: string, ctx: Ctx): string {
  return ctx.users.find((u) => u.id === id)?.name ?? 'Unassigned'
}

/* ────────────────────────────────────────────────────────────────
   5. Duplicate / overlap detection
   ──────────────────────────────────────────────────────────────── */

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'for', 'to', 'of', 'in', 'on', 'with', 'per', 'by'])

function tokenise(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  )
}

export function similarity(a: string, b: string): number {
  const A = tokenise(a)
  const B = tokenise(b)
  if (!A.size || !B.size) return 0
  let inter = 0
  A.forEach((w) => B.has(w) && inter++)
  return inter / (A.size + B.size - inter)
}

export function findDuplicates(ctx: Ctx, threshold = 0.45): { a: Task; b: Task; score: number }[] {
  const live = ctx.tasks.filter((t) => !t.archived && t.stage !== 'completed')
  const out: { a: Task; b: Task; score: number }[] = []
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      if (live[i].projectId !== live[j].projectId) continue
      const s = similarity(live[i].title, live[j].title)
      if (s >= threshold) out.push({ a: live[i], b: live[j], score: s })
    }
  }
  return out.sort((x, y) => y.score - x.score).slice(0, 6)
}

/* ────────────────────────────────────────────────────────────────
   6. Insight generation — what the admin sees first
   ──────────────────────────────────────────────────────────────── */

export function generateInsights(ctx: Ctx): Insight[] {
  const insights: Insight[] = []
  const live = ctx.tasks.filter((t) => !t.archived && t.stage !== 'completed')

  // Overdue cluster
  const overdue = live.filter((t) => daysUntil(t.endDate) < 0)
  if (overdue.length) {
    const worst = [...overdue].sort((a, b) => daysUntil(a.endDate) - daysUntil(b.endDate))[0]
    insights.push({
      id: 'ins-overdue',
      kind: 'overdue',
      severity: overdue.length > 4 ? 'critical' : 'high',
      title: `${overdue.length} task${overdue.length === 1 ? '' : 's'} past due`,
      detail: `Oldest is “${worst.title}” at ${Math.abs(daysUntil(worst.endDate))} days over, held by ${nameOf(worst.assigneeId, ctx)}. Re-baseline the dates or escalate before the client notices.`,
      taskIds: overdue.map((t) => t.id),
      score: 95,
      action: { label: 'Open the overdue queue', type: 'open' },
    })
  }

  // Silent slippers — not yet late, but the maths says they will be
  const slipping = live
    .filter((t) => daysUntil(t.endDate) >= 0)
    .map((t) => ({ t, r: riskFor(t, ctx) }))
    .filter((x) => x.r.score >= 45)
    .sort((a, b) => b.r.score - a.r.score)
  if (slipping.length) {
    insights.push({
      id: 'ins-risk',
      kind: 'risk',
      severity: slipping[0].r.score >= 70 ? 'high' : 'medium',
      title: `${slipping.length} task${slipping.length === 1 ? '' : 's'} predicted to slip`,
      detail: `“${slipping[0].t.title}” is the sharpest — ${slipping[0].r.reasons[0].toLowerCase()}. None of these are late yet, which is exactly why now is the cheap moment to act.`,
      taskIds: slipping.map((x) => x.t.id),
      score: 88,
      action: { label: 'Review the risk radar', type: 'open' },
    })
  }

  // Blockers
  const blocked = live.filter((t) => t.blockers.some((b) => !b.resolvedAt))
  if (blocked.length) {
    const clientBlocked = blocked.filter((t) => t.blockers.some((b) => !b.resolvedAt && b.side === 'client'))
    insights.push({
      id: 'ins-blockers',
      kind: 'blocker',
      severity: clientBlocked.length >= 2 ? 'high' : 'medium',
      title: `${blocked.length} blocked — ${clientBlocked.length} on the client side`,
      detail: clientBlocked.length
        ? `Client-side blockers do not clear themselves. ${clientBlocked.length} task${clientBlocked.length === 1 ? ' needs' : 's need'} a written escalation today so the delay is documented against their side of the ledger.`
        : 'All open blockers are internal, which means they are ours to clear. Pull them into the next stand-up.',
      taskIds: blocked.map((t) => t.id),
      score: 82,
      action: { label: 'Draft escalations', type: 'nudge' },
    })
  }

  // Approval queue aging — the admin is the bottleneck
  const waiting = live.filter((t) => t.stage === 'in_review')
  const stale = waiting.filter((t) => daysBetween(t.updatedAt, new Date()) >= 3)
  if (stale.length) {
    insights.push({
      id: 'ins-approvals',
      kind: 'stale',
      severity: 'high',
      title: `${stale.length} waiting on your approval for 3+ days`,
      detail: `Work in review is finished work that is not counting yet. Clearing this queue moves ${stale.reduce((a, t) => a + t.estimateHours, 0)}h of delivered effort into the completed column.`,
      taskIds: stale.map((t) => t.id),
      score: 90,
      action: { label: 'Clear the approval queue', type: 'open' },
    })
  }

  // Workload imbalance
  const loads = allLoads(ctx)
  const executes = (id: string) => {
    const r = ctx.users.find((u) => u.id === id)?.role
    return r === 'assignee' || r === 'lead'
  }
  const hot = loads.filter((l) => l.ratio > 1.1 && executes(l.userId))
  // Only executors can receive a handover — collaborators contribute, they do not own work.
  const cool = loads.filter((l) => l.ratio < 0.6 && executes(l.userId))
  if (hot.length && cool.length) {
    const from = hot[0]
    const to = cool[cool.length - 1]
    const movable = live
      .filter((t) => t.assigneeId === from.userId && t.stage !== 'in_review')
      .filter((t) => ctx.users.find((u) => u.id === to.userId)?.divisions.includes(t.division))
      .sort((a, b) => PRIORITY_META[a.priority].weight - PRIORITY_META[b.priority].weight)[0]
    insights.push({
      id: 'ins-load',
      kind: 'workload',
      severity: from.ratio > 1.4 ? 'high' : 'medium',
      title: `${nameOf(from.userId, ctx)} is at ${Math.round(from.ratio * 100)}% capacity`,
      detail: movable
        ? `${nameOf(to.userId, ctx)} is running at ${Math.round(to.ratio * 100)}% and covers ${DIVISION_META[movable.division].label}. Moving “${movable.title}” across rebalances roughly ${movable.estimateHours}h.`
        : `${nameOf(to.userId, ctx)} has room at ${Math.round(to.ratio * 100)}%, but no overlapping division to hand work to. Consider pairing instead of reassigning.`,
      taskIds: movable ? [movable.id] : [],
      userIds: [from.userId, to.userId],
      score: 76,
      ...(movable
        ? { action: { label: `Reassign to ${nameOf(to.userId, ctx).split(' ')[0]}`, type: 'reassign' as const, payload: { taskId: movable.id, userId: to.userId } } }
        : {}),
    })
  }

  // Unstarted work whose start date has passed
  const notStarted = live.filter((t) => t.stage === 'open' && daysUntil(t.startDate) < -1)
  if (notStarted.length) {
    insights.push({
      id: 'ins-unstarted',
      kind: 'sequencing',
      severity: 'medium',
      title: `${notStarted.length} task${notStarted.length === 1 ? '' : 's'} past their start date, still Open`,
      detail: `These have burned ${notStarted.reduce((a, t) => a + Math.abs(daysUntil(t.startDate)), 0)} days of planned runway without moving. Either the plan was wrong or the assignee never saw them.`,
      taskIds: notStarted.map((t) => t.id),
      score: 68,
    })
  }

  // Duplicates
  const dupes = findDuplicates(ctx)
  if (dupes.length) {
    insights.push({
      id: 'ins-dupe',
      kind: 'duplicate',
      severity: 'low',
      title: `${dupes.length} possible duplicate${dupes.length === 1 ? '' : 's'}`,
      detail: `“${dupes[0].a.title}” and “${dupes[0].b.title}” overlap ${Math.round(dupes[0].score * 100)}% on the same project. Merge them or make the split explicit before both people build the same thing.`,
      taskIds: dupes.flatMap((d) => [d.a.id, d.b.id]),
      score: 44,
    })
  }

  // No collaborator on heavy work
  const lonely = live.filter((t) => t.estimateHours >= 16 && t.collaboratorIds.length === 0 && t.priority !== 'low')
  if (lonely.length >= 2) {
    insights.push({
      id: 'ins-solo',
      kind: 'quality',
      severity: 'low',
      title: `${lonely.length} heavy tasks running solo`,
      detail: `Anything over two days of effort with no collaborator is a single point of failure — one sick day and it stops. Add a second name for continuity, not for hours.`,
      taskIds: lonely.map((t) => t.id),
      score: 38,
    })
  }

  // The duplicate signal pairs tasks up, so the same id can appear twice in one list.
  return insights
    .map((i) => ({ ...i, taskIds: [...new Set(i.taskIds)] }))
    .sort((a, b) => b.score - a.score)
}

/* ────────────────────────────────────────────────────────────────
   7. Playbooks — subtask generation per division
   ──────────────────────────────────────────────────────────────── */

const PLAYBOOKS: Record<Division, string[]> = {
  SEO: ['Pull the baseline crawl and rankings snapshot', 'Segment issues by template and traffic value', 'Write the remediation spec with acceptance criteria', 'Hand off to dev and agree a ship window', 'Re-crawl and confirm the fix in field data'],
  GEO: ['Define the prompt set and engines in scope', 'Capture the current citation baseline', 'Reconcile entity records across knowledge sources', 'Publish the corrected entity assets', 'Re-run the prompt set and log the delta'],
  AEO: ['Identify the answer-shaped queries worth owning', 'Restructure the page to lead with the answer', 'Add and validate the structured data', 'Request re-indexing', 'Track snippet ownership weekly'],
  AIO: ['Lock the prompt set and tracking cadence', 'Benchmark current share of answer', 'Map competitor citation sources', 'Ship the content that closes the biggest gap', 'Report movement against baseline'],
  ORM: ['Audit sentiment across every surface in scope', 'Classify by severity and legal exposure', 'Agree response tiers with the client', 'Execute the response and asset programme', 'Report sentiment shift and volume'],
  SEM: ['Rebuild the account structure hypothesis', 'Agree the measurement and holdout design', 'Stage the changes and set a rollback point', 'Launch and pace the budget for the first 72h', 'Read results against the pre-registered plan'],
  SOCIAL_MEDIA: ['Lock the content pillars and formats', 'Build the calendar with hooks per post', 'Produce and route assets for approval', 'Schedule and monitor the first 48h', 'Report engagement and recut what worked'],
  WEB_DEVELOPMENT: ['Write the technical spec and edge cases', 'Break into shippable increments', 'Build on a branch with preview deploys', 'QA across breakpoints and browsers', 'Ship behind a flag, then monitor and remove'],
  CONTENT_PROJECTS: ['Lock the angle, audience and proof points', 'Outline with the structure and sources', 'Draft', 'Editorial and factual review', 'Design, publish and distribute'],
  GRAPHICS_DESIGNING: ['Collect references and lock the direction', 'Present two routes, not five', 'Build the master asset', 'Adapt across every required ratio', 'Package with fonts, source files and usage notes'],
}

export function suggestSubtasks(task: Task): string[] {
  const base = PLAYBOOKS[task.division]
  const extra: string[] = []
  if (task.estimateHours >= 20) extra.push('Split into two shippable halves and re-estimate')
  if (task.priority === 'critical') extra.push('Set a daily 10-minute check-in until this clears')
  if (task.collaboratorIds.length) extra.push('Agree the hand-off point with the collaborator up front')
  return [...base, ...extra]
}

/* ────────────────────────────────────────────────────────────────
   8. Generated prose — stand-ups, client updates, escalations
   These are template-composed from real state, so they never hallucinate.
   ──────────────────────────────────────────────────────────────── */

export function generateStandup(userId: string, ctx: Ctx): string {
  const user = ctx.users.find((u) => u.id === userId)
  if (!user) return ''
  const mine = ctx.tasks.filter((t) => !t.archived && (t.assigneeId === userId || t.collaboratorIds.includes(userId)))
  const yesterday = mine.filter(
    (t) => daysBetween(t.updatedAt, new Date()) <= 1 && (t.stage === 'in_review' || t.stage === 'completed' || t.stage === 'in_progress'),
  )
  const today = mine
    .filter((t) => t.stage === 'in_progress' || t.stage === 'start')
    .sort((a, b) => PRIORITY_META[b.priority].weight - PRIORITY_META[a.priority].weight)
    .slice(0, 3)
  const blocked = mine.filter((t) => t.blockers.some((b) => !b.resolvedAt))

  const lines: string[] = [`${user.name} — stand-up, ${fmtDate(new Date())}`, '']

  lines.push('MOVED')
  if (yesterday.length) {
    yesterday.slice(0, 4).forEach((t) => lines.push(`  · ${t.title} → ${STAGE_META[t.stage].label}`))
  } else lines.push('  · No stage changes logged in the last 24h')

  lines.push('', 'TODAY')
  if (today.length) {
    today.forEach((t) => lines.push(`  · ${t.title} (${PRIORITY_META[t.priority].label}, ${dueLabel(t.endDate)})`))
  } else lines.push('  · Nothing in flight — pull from the Open column')

  lines.push('', 'BLOCKED')
  if (blocked.length) {
    blocked.forEach((t) => {
      const b = t.blockers.find((x) => !x.resolvedAt)!
      lines.push(`  · ${t.title} — ${b.side === 'client' ? 'CLIENT' : 'INTERNAL'}: ${b.description}`)
    })
  } else lines.push('  · Nothing blocked')

  const risky = mine.filter((t) => riskFor(t, ctx).score >= 45)
  if (risky.length) {
    lines.push('', 'NEEDS A DECISION')
    risky.slice(0, 3).forEach((t) => {
      const r = riskFor(t, ctx)
      lines.push(`  · ${t.title} — ${r.reasons[0]}`)
    })
  }

  return lines.join('\n')
}

export function generateClientUpdate(projectId: string, ctx: Ctx): string {
  const project = ctx.projects.find((p) => p.id === projectId)
  if (!project) return ''
  const tasks = ctx.tasks.filter((t) => !t.archived && t.projectId === projectId)
  const shipped = tasks.filter((t) => t.stage === 'completed' && daysBetween(t.completedAt ?? t.updatedAt, new Date()) <= 14)
  const active = tasks.filter((t) => t.stage === 'in_progress' || t.stage === 'start')
  const review = tasks.filter((t) => t.stage === 'in_review')
  const clientBlocked = tasks.filter((t) => t.blockers.some((b) => !b.resolvedAt && b.side === 'client'))
  const done = tasks.filter((t) => t.stage === 'completed').length
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0

  const out: string[] = []
  out.push(`${project.name} — fortnightly status`)
  out.push(`Prepared for ${project.client} · ${fmtDate(new Date())}`)
  out.push('')
  out.push(
    `The programme is ${pct}% complete across ${tasks.length} tracked workstreams, with ${daysUntil(project.targetAt)} days to the target date of ${fmtDate(project.targetAt)}.`,
  )
  out.push('')

  out.push('SHIPPED IN THE LAST TWO WEEKS')
  if (shipped.length) shipped.slice(0, 6).forEach((t) => out.push(`  · ${t.title}`))
  else out.push('  · No completions landed in this window')

  out.push('')
  out.push('IN FLIGHT')
  if (active.length) active.slice(0, 6).forEach((t) => out.push(`  · ${t.title} — ${dueLabel(t.endDate)}`))
  else out.push('  · Nothing currently in execution')

  if (review.length) {
    out.push('')
    out.push('WITH YOU FOR REVIEW')
    review.forEach((t) => out.push(`  · ${t.title}`))
  }

  if (clientBlocked.length) {
    out.push('')
    out.push('WHERE WE NEED YOU')
    clientBlocked.forEach((t) => {
      const b = t.blockers.find((x) => !x.resolvedAt && x.side === 'client')!
      out.push(`  · ${t.title} — ${b.description} (open since ${fmtDate(b.raisedAt)})`)
    })
    out.push('')
    out.push(
      `These ${clientBlocked.length === 1 ? 'item is' : 'items are'} the critical path right now. Every day they stay open moves the target date by the same amount.`,
    )
  }

  return out.join('\n')
}

export function draftEscalation(task: Task, ctx: Ctx): string {
  const blocker = task.blockers.find((b) => !b.resolvedAt)
  const project = ctx.projects.find((p) => p.id === task.projectId)
  const days = blocker ? Math.abs(daysBetween(blocker.raisedAt, new Date())) : 0
  const impact = riskFor(task, ctx)

  if (!blocker) return 'No open blocker on this task.'

  if (blocker.side === 'client') {
    return [
      `Subject: ${project?.name ?? 'Project'} — decision needed on “${task.title}”`,
      '',
      `Hi ${project?.client ?? 'team'},`,
      '',
      `We have had “${task.title}” on hold for ${days} day${days === 1 ? '' : 's'}, waiting on your side: ${blocker.description}`,
      '',
      `The work itself is ready to move — ${task.estimateHours}h of effort is staged and the team is holding capacity for it. The due date is ${fmtDate(task.endDate)}, and at this point the risk of missing it reads ${impact.score}/100.`,
      '',
      `Could we get a decision by ${fmtDate(addDays(new Date(), 2))}? If that is not realistic, tell us and we will re-baseline the date openly rather than let it drift.`,
      '',
      'Thanks,',
      'Finessse Interactive',
    ].join('\n')
  }

  return [
    `INTERNAL ESCALATION — ${task.code}`,
    '',
    `“${task.title}” (${DIVISION_META[task.division].label}, ${project?.name ?? '—'}) has been blocked for ${days} day${days === 1 ? '' : 's'}.`,
    '',
    `Blocker: ${blocker.description}`,
    `Owner: ${nameOf(task.assigneeId, ctx)}`,
    `Due: ${fmtDate(task.endDate)} (${dueLabel(task.endDate)})`,
    `Slip risk: ${impact.score}/100 — ${impact.reasons.join('; ')}`,
    '',
    'Ask: name the person who can clear this and the date they will clear it by. If neither exists, the due date needs to move today.',
  ].join('\n')
}

/* ────────────────────────────────────────────────────────────────
   9. Priority & schedule suggestions
   ──────────────────────────────────────────────────────────────── */

export function suggestPriority(task: Task, ctx: Ctx): { priority: Priority; reason: string } | null {
  const r = riskFor(task, ctx)
  const project = ctx.projects.find((p) => p.id === task.projectId)
  const nearTarget = project ? daysUntil(project.targetAt) <= 21 : false

  if (r.score >= 70 && task.priority !== 'critical') {
    return { priority: 'critical', reason: `Slip risk is ${r.score}/100 — ${r.reasons[0].toLowerCase()}` }
  }
  if (r.score >= 45 && PRIORITY_META[task.priority].weight < 3) {
    return { priority: 'high', reason: `${r.reasons[0]}, and it is only marked ${PRIORITY_META[task.priority].label}` }
  }
  if (nearTarget && task.stage === 'open' && PRIORITY_META[task.priority].weight < 3) {
    return { priority: 'high', reason: `${project!.name} hits its target date in ${daysUntil(project!.targetAt)} days and this has not started` }
  }
  if (r.score < 15 && task.priority === 'critical' && daysUntil(task.endDate) > 10) {
    return { priority: 'high', reason: 'Marked Critical but tracking comfortably with 10+ days of runway — the label is losing meaning' }
  }
  return null
}

export function suggestSchedule(task: Task): { endDate: string; reason: string } | null {
  const remaining = daysUntil(task.endDate)
  const workLeftDays = Math.ceil(((1 - STAGE_PROGRESS[task.stage]) * task.estimateHours) / 5)
  if (remaining >= 0 && remaining < workLeftDays) {
    const proposed = addDays(new Date(), workLeftDays + 1)
    return {
      endDate: iso(proposed),
      reason: `${workLeftDays} working days of effort remain but only ${remaining} calendar days are left. ${fmtDate(proposed)} is the first honest date.`,
    }
  }
  return null
}

/* ────────────────────────────────────────────────────────────────
   10. SLA / delivery analytics
   ──────────────────────────────────────────────────────────────── */

export interface SlaRow {
  userId: string
  completed: number
  onTime: number
  late: number
  onTimeRate: number
  avgDaysLate: number
  activeNow: number
  trend: number[]
}

export function slaByUser(ctx: Ctx, months = 6): SlaRow[] {
  const cutoff = addDays(new Date(), -months * 30)
  return ctx.users
    .filter((u) => u.role === 'lead' || u.role === 'assignee' || u.role === 'collaborator')
    .map((u) => {
      const done = ctx.tasks.filter(
        (t) => t.assigneeId === u.id && t.stage === 'completed' && t.completedAt && new Date(t.completedAt) >= cutoff,
      )
      const onTime = done.filter((t) => daysBetween(t.slaDueAt ?? t.endDate, t.completedAt!) <= 0)
      const late = done.filter((t) => daysBetween(t.slaDueAt ?? t.endDate, t.completedAt!) > 0)
      const avgDaysLate = late.length
        ? late.reduce((a, t) => a + daysBetween(t.slaDueAt ?? t.endDate, t.completedAt!), 0) / late.length
        : 0

      // 6-month rolling on-time rate for the sparkline
      const trend: number[] = []
      for (let i = months - 1; i >= 0; i--) {
        const from = addDays(new Date(), -(i + 1) * 30)
        const to = addDays(new Date(), -i * 30)
        const bucket = done.filter((t) => {
          const c = new Date(t.completedAt!)
          return c >= from && c < to
        })
        const ok = bucket.filter((t) => daysBetween(t.slaDueAt ?? t.endDate, t.completedAt!) <= 0).length
        trend.push(bucket.length ? ok / bucket.length : -1)
      }

      return {
        userId: u.id,
        completed: done.length,
        onTime: onTime.length,
        late: late.length,
        onTimeRate: done.length ? onTime.length / done.length : 0,
        avgDaysLate: Math.round(avgDaysLate * 10) / 10,
        activeNow: ctx.tasks.filter((t) => t.assigneeId === u.id && t.stage !== 'completed' && !t.archived).length,
        trend,
      }
    })
    .sort((a, b) => b.onTimeRate - a.onTimeRate)
}

/** Throughput per week for the last N weeks — the delivery pulse line. */
export function throughput(ctx: Ctx, weeks = 12): { label: string; done: number; created: number }[] {
  const out: { label: string; done: number; created: number }[] = []
  for (let i = weeks - 1; i >= 0; i--) {
    const from = addDays(new Date(), -(i + 1) * 7)
    const to = addDays(new Date(), -i * 7)
    out.push({
      label: fmtDate(to),
      done: ctx.tasks.filter((t) => t.completedAt && new Date(t.completedAt) >= from && new Date(t.completedAt) < to).length,
      created: ctx.tasks.filter((t) => new Date(t.createdAt) >= from && new Date(t.createdAt) < to).length,
    })
  }
  return out
}

/** Estimated capacity headroom over the next two weeks, in hours. */
export function capacityForecast(ctx: Ctx): { userId: string; days: { date: string; hours: number }[] }[] {
  return ctx.users
    .filter((u) => u.role === 'lead' || u.role === 'assignee')
    .map((u) => {
      const days: { date: string; hours: number }[] = []
      for (let i = 0; i < 14; i++) {
        const day = addDays(new Date(), i)
        const active = ctx.tasks.filter(
          (t) =>
            !t.archived &&
            t.assigneeId === u.id &&
            t.stage !== 'completed' &&
            new Date(t.startDate) <= day &&
            new Date(t.endDate) >= day,
        )
        const hours = active.reduce((a, t) => {
          const span = Math.max(1, workingDays(t.startDate, t.endDate))
          return a + t.estimateHours / span
        }, 0)
        days.push({ date: iso(day), hours: Math.round(hours * 10) / 10 })
      }
      return { userId: u.id, days }
    })
}
