/**
 * Task suggestions.
 *
 * Proposes work the admin can align to a person in one click. Every suggestion comes from an
 * observable gap in the board — a division with no live work, a completed task with an obvious
 * successor, a cadence that has lapsed, a client date closing in — never from a generic template
 * list. Each carries the reason it was raised and the person it should go to.
 */

import {
  type Division,
  type Priority,
  DIVISION_META,
  PRIORITY_META,
} from './types'
import { addDays, daysBetween, daysUntil, iso } from './date'
import { loadFor, similarity, type Ctx } from './ai'

export interface Suggestion {
  id: string
  title: string
  description: string
  division: Division
  projectId: string
  assigneeId?: string
  priority: Priority
  estimateHours: number
  startDate: string
  endDate: string
  reason: string
  source: 'gap' | 'follow_on' | 'cadence' | 'deadline' | 'recovery'
  confidence: number
}

/** What naturally comes next after a given piece of work. */
const FOLLOW_ONS: { match: string; title: string; est: number; desc: string }[] = [
  {
    match: 'technical crawl audit',
    title: 'Crawl remediation — ship the top 20 fixes',
    est: 12,
    desc: 'Turn the audit backlog into shipped changes. Scope to the 20 issues weighted by traffic value, hand to dev with acceptance criteria, then re-crawl to confirm.',
  },
  {
    match: 'cluster expansion',
    title: 'Commission the first 10 briefs from the cluster map',
    est: 10,
    desc: 'The mapping is done; nothing publishes until briefs exist. Write and route the first 10 against the highest-intent clusters.',
  },
  {
    match: 'ai overview visibility benchmark',
    title: 'Close the top 3 answer gaps found in the benchmark',
    est: 14,
    desc: 'Baseline exists. Pick the three prompts with the widest competitor gap and publish the assets that make us citable.',
  },
  {
    match: 'incrementality test',
    title: 'Read out the holdout and re-set budgets',
    est: 6,
    desc: 'The test has run; the value is in the decision. Publish the read-out against the pre-registered plan and move budget accordingly.',
  },
  {
    match: 'pmax asset group restructure',
    title: 'PMax asset refresh — replace the low performers',
    est: 8,
    desc: 'Structure is fixed; creative is now the constraint. Swap out every asset rated Low and re-test for two weeks.',
  },
  {
    match: 'launch key visual system',
    title: 'Adapt the key visual to paid and social ratios',
    est: 10,
    desc: 'Master KV is signed off. Produce the full ratio set and package with fonts, source files and usage notes.',
  },
  {
    match: 'creator seeding',
    title: 'Creator performance read-out and wave 3 shortlist',
    est: 7,
    desc: 'Measure wave 2 by earned reach and conversion, then shortlist wave 3 from what actually worked.',
  },
  {
    match: 'checkout flow rebuild',
    title: 'Instrument the new checkout and read the drop-off',
    est: 9,
    desc: 'The rebuild only pays if we can see it. Wire per-step events, run two weeks, and report the funnel delta.',
  },
  {
    match: 'pillar page',
    title: 'Distribution plan for the pillar asset',
    est: 8,
    desc: 'Publishing is not distribution. Cut it into social, email and outreach assets with a two-week promotion calendar.',
  },
  {
    match: 'review velocity',
    title: 'Sentiment read-out — 30 days post-rollout',
    est: 5,
    desc: 'Measure review volume, average rating and response time against the pre-rollout baseline.',
  },
]

/** Work that should recur on a cadence per division. */
const CADENCE: { division: Division; title: string; days: number; est: number; desc: string }[] = [
  { division: 'SEO', title: 'Monthly organic performance read-out', days: 30, est: 5, desc: 'Rankings, traffic and conversion movement against the plan, with the three moves for next month.' },
  { division: 'SEM', title: 'Monthly paid media performance review', days: 30, est: 6, desc: 'Spend, efficiency and pacing per campaign, with budget shifts recommended and justified.' },
  { division: 'AIO', title: 'Fortnightly AI Overview visibility tracking', days: 14, est: 4, desc: 'Re-run the prompt set, log share-of-answer movement and flag any competitor that gained ground.' },
  { division: 'ORM', title: 'Monthly sentiment and SERP audit', days: 30, est: 5, desc: 'Review volume, rating trend and brand SERP composition across every property in scope.' },
  { division: 'SOCIAL_MEDIA', title: 'Monthly content performance teardown', days: 30, est: 5, desc: 'What earned reach and what died, with the format decisions that follow from it.' },
  { division: 'CONTENT_PROJECTS', title: 'Quarterly content refresh sweep', days: 90, est: 8, desc: 'Identify decaying pages, re-brief the top ten and re-publish with updated data.' },
  { division: 'WEB_DEVELOPMENT', title: 'Monthly performance and error budget review', days: 30, est: 4, desc: 'Core Web Vitals field data, error rates and the fixes worth shipping this cycle.' },
  { division: 'GRAPHICS_DESIGNING', title: 'Quarterly asset library audit', days: 90, est: 6, desc: 'Retire dead assets, refresh the top performers and republish the source-file index.' },
]

function pickAssignee(division: Division, ctx: Ctx, leads: Record<Division, string>): string | undefined {
  const pool = ctx.users.filter((u) => (u.role === 'assignee' || u.role === 'lead') && u.divisions.includes(division))
  if (!pool.length) return leads[division]
  // Prefer the least loaded executor; leads only pick it up if nobody else covers it.
  const ranked = [...pool].sort((a, b) => {
    const la = loadFor(a.id, ctx).ratio + (a.role === 'lead' ? 0.25 : 0)
    const lb = loadFor(b.id, ctx).ratio + (b.role === 'lead' ? 0.25 : 0)
    return la - lb
  })
  return ranked[0]?.id
}

function exists(title: string, projectId: string, ctx: Ctx): boolean {
  return ctx.tasks.some(
    (t) => !t.archived && t.projectId === projectId && similarity(t.title, title) > 0.45,
  )
}

function draft(
  partial: Omit<Suggestion, 'id' | 'startDate' | 'endDate' | 'assigneeId'> & { leadDays: number },
  ctx: Ctx,
  leads: Record<Division, string>,
): Suggestion {
  const start = new Date()
  return {
    ...partial,
    id: `sg-${partial.source}-${partial.projectId}-${partial.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`,
    assigneeId: pickAssignee(partial.division, ctx, leads),
    startDate: iso(start),
    endDate: iso(addDays(start, partial.leadDays)),
  }
}

export function suggestTasks(ctx: Ctx, leads: Record<Division, string>): Suggestion[] {
  const out: Suggestion[] = []
  const live = ctx.tasks.filter((t) => !t.archived && t.stage !== 'completed')

  for (const project of ctx.projects) {
    if (project.status !== 'active') continue
    const mine = ctx.tasks.filter((t) => !t.archived && t.projectId === project.id)
    const liveMine = mine.filter((t) => t.stage !== 'completed')
    const daysToTarget = daysUntil(project.targetAt)

    // 1. A contracted division with nothing live on it.
    for (const division of project.divisions) {
      const hasLive = liveMine.some((t) => t.division === division)
      if (hasLive) continue
      const cadence = CADENCE.find((c) => c.division === division)
      if (!cadence || exists(cadence.title, project.id, ctx)) continue
      out.push(
        draft(
          {
            title: `${DIVISION_META[division].label} — restart the workstream`,
            description: `${project.client} is contracted for ${DIVISION_META[division].label} but has nothing in flight. ${cadence.desc}`,
            division,
            projectId: project.id,
            priority: daysToTarget < 30 ? 'high' : 'medium',
            estimateHours: cadence.est,
            reason: `Contracted division with zero live tasks on ${project.client}`,
            source: 'gap',
            confidence: 0.88,
            leadDays: 10,
          },
          ctx,
          leads,
        ),
      )
    }

    // 2. Natural successors to recently completed work.
    const recentlyDone = mine
      .filter((t) => t.completedAt && Math.abs(daysBetween(t.completedAt, new Date())) <= 21)
      .sort((a, b) => +new Date(b.completedAt!) - +new Date(a.completedAt!))
    for (const done of recentlyDone) {
      const follow = FOLLOW_ONS.find((f) => done.title.toLowerCase().includes(f.match))
      if (!follow || exists(follow.title, project.id, ctx)) continue
      out.push(
        draft(
          {
            title: follow.title,
            description: follow.desc,
            division: done.division,
            projectId: project.id,
            priority: done.priority === 'critical' ? 'high' : done.priority,
            estimateHours: follow.est,
            reason: `Follows "${done.title}", closed ${Math.abs(daysBetween(done.completedAt!, new Date()))} days ago`,
            source: 'follow_on',
            confidence: 0.82,
            leadDays: 12,
          },
          ctx,
          leads,
        ),
      )
    }

    // 3. Lapsed cadence work.
    for (const division of project.divisions) {
      const cadence = CADENCE.find((c) => c.division === division)
      if (!cadence || exists(cadence.title, project.id, ctx)) continue
      const last = mine
        .filter((t) => similarity(t.title, cadence.title) > 0.4)
        .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0]
      const elapsed = last ? Math.abs(daysBetween(last.createdAt, new Date())) : Math.abs(daysBetween(project.onboardedAt, new Date()))
      if (elapsed < cadence.days) continue
      out.push(
        draft(
          {
            title: cadence.title,
            description: cadence.desc,
            division,
            projectId: project.id,
            priority: 'medium',
            estimateHours: cadence.est,
            reason: last
              ? `Last run ${elapsed} days ago — cadence is every ${cadence.days}`
              : `Never run on ${project.client}, and the account is ${elapsed} days old`,
            source: 'cadence',
            confidence: 0.74,
            leadDays: 7,
          },
          ctx,
          leads,
        ),
      )
    }

    // 4. Target date approaching with nothing scheduled to land near it.
    if (daysToTarget > 0 && daysToTarget <= 35) {
      const landing = liveMine.filter((t) => daysUntil(t.endDate) <= daysToTarget && daysUntil(t.endDate) >= daysToTarget - 14)
      const title = `${project.client} — pre-handover readiness review`
      if (!landing.length && !exists(title, project.id, ctx)) {
        out.push(
          draft(
            {
              title,
              description: `The programme target is ${daysToTarget} days out and nothing is scheduled to close in the two weeks before it. Walk every workstream, confirm what actually ships, and re-baseline anything that will not.`,
              division: project.divisions[0],
              projectId: project.id,
              priority: 'high',
              estimateHours: 6,
              reason: `Target date in ${daysToTarget} days with no work landing in the run-up`,
              source: 'deadline',
              confidence: 0.8,
              leadDays: Math.max(5, daysToTarget - 10),
            },
            ctx,
            leads,
          ),
        )
      }
    }
  }

  // 5. Recovery work where a division is carrying repeated overruns.
  const byDivision = new Map<Division, { late: number; total: number }>()
  for (const t of ctx.tasks) {
    if (!t.completedAt) continue
    const cur = byDivision.get(t.division) ?? { late: 0, total: 0 }
    cur.total += 1
    if (daysBetween(t.slaDueAt ?? t.endDate, t.completedAt) > 0) cur.late += 1
    byDivision.set(t.division, cur)
  }
  for (const [division, stat] of byDivision) {
    if (stat.total < 5 || stat.late / stat.total < 0.4) continue
    const project = ctx.projects.find((p) => p.divisions.includes(division) && p.status === 'active')
    if (!project) continue
    const title = `${DIVISION_META[division].label} — estimation reset`
    if (exists(title, project.id, ctx)) continue
    out.push(
      draft(
        {
          title,
          description: `${Math.round((stat.late / stat.total) * 100)}% of ${DIVISION_META[division].label} work has closed late. Re-estimate the standard task shapes for this division against what they actually took, and publish the revised numbers so future dates are honest.`,
          division,
          projectId: project.id,
          priority: 'medium',
          estimateHours: 4,
          reason: `${stat.late} of ${stat.total} completions in this division landed late`,
          source: 'recovery',
          confidence: 0.7,
          leadDays: 14,
        },
        ctx,
        leads,
      ),
    )
  }

  // De-duplicate, then rank by confidence weighted by priority.
  const seen = new Set<string>()
  return out
    .filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)))
    .filter((s) => !live.some((t) => t.projectId === s.projectId && similarity(t.title, s.title) > 0.5))
    .sort((a, b) => b.confidence * PRIORITY_META[b.priority].weight - a.confidence * PRIORITY_META[a.priority].weight)
    .slice(0, 12)
}
