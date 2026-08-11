import {
  type Campaign,
  type CampaignChannel,
  type DailyMetric,
  type Division,
  type Project,
  type Stage,
  type Task,
  type User,
  type Priority,
  DIVISIONS,
} from './types'
import { addDays, iso } from './date'

/** Deterministic PRNG so the demo dataset is identical on every cold start. */
function mulberry(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const rnd = mulberry(20240807)
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)]
const chance = (p: number) => rnd() < p

const DOMAIN = 'finessse.digital'
const mail = (n: string) => `${n}@${DOMAIN}`

export const USERS: User[] = [
  {
    id: 'u-admin',
    name: 'Leena Grover',
    initials: 'LG',
    role: 'admin',
    divisions: [...DIVISIONS],
    title: 'Director — Operations',
    email: mail('leena'),
    capacityHours: 40,
  },
  // Senior management — CC'd on escalations, never assigned work.
  {
    id: 'u-exec-founder',
    name: 'Arjun Malhotra',
    initials: 'AM',
    role: 'exec',
    divisions: [],
    title: 'Founder & CEO',
    email: mail('arjun'),
    capacityHours: 0,
  },
  {
    id: 'u-exec-growth',
    name: 'Priya Nair',
    initials: 'PN',
    role: 'exec',
    divisions: [],
    title: 'VP — Client Growth',
    email: mail('priya'),
    capacityHours: 0,
  },
  // Division leads — own a centre of excellence and carry delivery work themselves.
  {
    id: 'u-ritik',
    name: 'Ritik Soni',
    initials: 'RS',
    role: 'lead',
    divisions: ['SEO', 'GEO', 'AEO', 'AIO'],
    title: 'Lead — Search Intelligence',
    email: mail('ritik'),
    capacityHours: 38,
    managerId: 'u-admin',
  },
  {
    id: 'u-anaya',
    name: 'Anaya Kapoor',
    initials: 'AK',
    role: 'lead',
    divisions: ['SEM', 'SOCIAL_MEDIA'],
    title: 'Lead — Performance & Social',
    email: mail('anaya'),
    capacityHours: 36,
    managerId: 'u-admin',
  },
  {
    id: 'u-tara',
    name: 'Tara Iyer',
    initials: 'TI',
    role: 'lead',
    divisions: ['CONTENT_PROJECTS', 'ORM'],
    title: 'Lead — Reputation & Content',
    email: mail('tara'),
    capacityHours: 34,
    managerId: 'u-admin',
  },
  {
    id: 'u-devansh',
    name: 'Devansh Mehta',
    initials: 'DM',
    role: 'lead',
    divisions: ['WEB_DEVELOPMENT', 'GRAPHICS_DESIGNING'],
    title: 'Lead — Build & Craft',
    email: mail('devansh'),
    capacityHours: 40,
    managerId: 'u-admin',
  },
  // Executors.
  {
    id: 'u-kabir',
    name: 'Kabir Rao',
    initials: 'KR',
    role: 'assignee',
    divisions: ['GRAPHICS_DESIGNING', 'SOCIAL_MEDIA'],
    title: 'Designer — Visual Systems',
    email: mail('kabir'),
    capacityHours: 36,
    managerId: 'u-devansh',
  },
  {
    id: 'u-meher',
    name: 'Meher Dutt',
    initials: 'MD',
    role: 'assignee',
    divisions: ['SEO', 'AEO', 'CONTENT_PROJECTS'],
    title: 'Specialist — Organic Search',
    email: mail('meher'),
    capacityHours: 38,
    managerId: 'u-ritik',
  },
  {
    id: 'u-veer',
    name: 'Veer Chadha',
    initials: 'VC',
    role: 'assignee',
    divisions: ['SEM', 'AIO'],
    title: 'Specialist — Paid Media',
    email: mail('veer'),
    capacityHours: 38,
    managerId: 'u-anaya',
  },
  {
    id: 'u-ishaan',
    name: 'Ishaan Bose',
    initials: 'IB',
    role: 'assignee',
    divisions: ['WEB_DEVELOPMENT'],
    title: 'Engineer — Front of House',
    email: mail('ishaan'),
    capacityHours: 40,
    managerId: 'u-devansh',
  },
  // Contributors.
  {
    id: 'u-simran',
    name: 'Simran Bedi',
    initials: 'SB',
    role: 'collaborator',
    divisions: ['SEO', 'CONTENT_PROJECTS', 'AIO'],
    title: 'Analyst — Insights',
    email: mail('simran'),
    capacityHours: 30,
    managerId: 'u-ritik',
  },
  {
    id: 'u-noor',
    name: 'Noor Sheikh',
    initials: 'NS',
    role: 'collaborator',
    divisions: ['SEM', 'GRAPHICS_DESIGNING'],
    title: 'Coordinator — Client Success',
    email: mail('noor'),
    capacityHours: 28,
    managerId: 'u-anaya',
  },
]

/** Who owns each centre of excellence. Editable by the admin in Tools. */
export const DIVISION_LEADS: Record<Division, string> = {
  SEO: 'u-ritik',
  GEO: 'u-ritik',
  AEO: 'u-ritik',
  AIO: 'u-ritik',
  SEM: 'u-anaya',
  SOCIAL_MEDIA: 'u-anaya',
  ORM: 'u-tara',
  CONTENT_PROJECTS: 'u-tara',
  WEB_DEVELOPMENT: 'u-devansh',
  GRAPHICS_DESIGNING: 'u-devansh',
}

export const PROJECTS: Project[] = [
  {
    id: 'p-arcline',
    name: 'Arcline Commerce Rebuild',
    client: 'Arcline Retail Group',
    divisions: ['WEB_DEVELOPMENT', 'SEO', 'GRAPHICS_DESIGNING', 'CONTENT_PROJECTS'],
    onboardedAt: iso(addDays(new Date(), -84)),
    targetAt: iso(addDays(new Date(), 46)),
    retainerHours: 320,
    status: 'active',
    brief: 'Shopify Plus replatform with conversion orchestration and a full IA rewrite.',
    adsAccountId: '412-889-3310',
  },
  {
    id: 'p-vantage',
    name: 'Vantage AIO Dominance',
    client: 'Vantage Financial',
    divisions: ['AIO', 'AEO', 'GEO', 'SEO', 'CONTENT_PROJECTS'],
    onboardedAt: iso(addDays(new Date(), -120)),
    targetAt: iso(addDays(new Date(), 74)),
    retainerHours: 260,
    status: 'active',
    brief: 'Own the answer layer across ChatGPT, Gemini and AI Overviews for lending queries.',
    adsAccountId: '556-201-7742',
  },
  {
    id: 'p-lumen',
    name: 'Lumen Launch Sprint',
    client: 'Lumen Wellness',
    divisions: ['SEM', 'SOCIAL_MEDIA', 'GRAPHICS_DESIGNING'],
    onboardedAt: iso(addDays(new Date(), -38)),
    targetAt: iso(addDays(new Date(), 20)),
    retainerHours: 180,
    status: 'active',
    brief: 'D2C launch: paid ecosystem, creator seeding and a 60-asset content engine.',
    adsAccountId: '778-450-1129',
  },
  {
    id: 'p-meridian',
    name: 'Meridian Reputation Shield',
    client: 'Meridian Hospitality',
    divisions: ['ORM', 'CONTENT_PROJECTS', 'SOCIAL_MEDIA'],
    onboardedAt: iso(addDays(new Date(), -61)),
    targetAt: iso(addDays(new Date(), 32)),
    retainerHours: 140,
    status: 'active',
    brief: 'Sentiment recovery across review platforms plus an owned-media authority push.',
    adsAccountId: '903-117-6654',
  },
]

type Blueprint = { title: string; div: Division; est: number; desc: string }

const BLUEPRINTS: Record<Division, Blueprint[]> = {
  SEO: [
    { title: 'Technical crawl audit — 12k URL sweep', div: 'SEO', est: 10, desc: 'Full Screaming Frog crawl, log-file diff and a prioritised remediation backlog for the dev queue.' },
    { title: 'Internal linking architecture rewrite', div: 'SEO', est: 14, desc: 'Rebuild hub-and-spoke linking around the money clusters; ship a linking rules doc for content.' },
    { title: 'Core Web Vitals remediation brief', div: 'SEO', est: 6, desc: 'LCP and INP field-data breakdown per template with engineering-ready acceptance criteria.' },
    { title: 'Cluster expansion — 40 net-new briefs', div: 'SEO', est: 16, desc: 'Keyword-to-intent mapping and brief generation for the next editorial quarter.' },
  ],
  GEO: [
    { title: 'Generative engine citation audit', div: 'GEO', est: 8, desc: 'Map which sources the major engines cite for our 60 priority prompts and where we are absent.' },
    { title: 'Entity consolidation across knowledge graphs', div: 'GEO', est: 9, desc: 'Align Wikidata, Crunchbase and schema entities so engines resolve one canonical brand node.' },
  ],
  AEO: [
    { title: 'Answer-block schema rollout', div: 'AEO', est: 7, desc: 'FAQPage, HowTo and QAPage markup across 120 templates with validation gates in CI.' },
    { title: 'Featured snippet reclamation sprint', div: 'AEO', est: 6, desc: 'Reformat 30 pages to snippet-shaped answers and re-request indexing.' },
  ],
  AIO: [
    { title: 'AI Overview visibility benchmark', div: 'AIO', est: 12, desc: 'Baseline share-of-answer across 200 prompts, segmented by funnel stage and engine.' },
    { title: 'Prompt-set expansion for lending intents', div: 'AIO', est: 8, desc: 'Add 80 mid-funnel prompts and wire them into the weekly tracking cadence.' },
    { title: 'Competitor answer-gap teardown', div: 'AIO', est: 9, desc: 'Where competitors get cited and we do not — with the content moves that close each gap.' },
  ],
  ORM: [
    { title: 'Review velocity programme — Q3', div: 'ORM', est: 11, desc: 'Post-stay review capture flow across 14 properties with sentiment routing.' },
    { title: 'Negative sentiment response playbook', div: 'ORM', est: 5, desc: 'Tiered response templates plus an escalation matrix signed off by legal.' },
    { title: 'SERP suppression asset build', div: 'ORM', est: 13, desc: 'Owned and earned properties engineered to occupy positions 1–8 on brand queries.' },
  ],
  SEM: [
    { title: 'PMax asset group restructure', div: 'SEM', est: 9, desc: 'Split by margin tier, rebuild signals and rewrite the listing group exclusions.' },
    { title: 'Incrementality test design — geo holdout', div: 'SEM', est: 7, desc: '4-week matched-market holdout with a pre-registered read-out plan.' },
    { title: 'Landing page CRO experiment queue', div: 'SEM', est: 8, desc: 'Six-variant hypothesis backlog scored by ICE, ready for the build team.' },
  ],
  SOCIAL_MEDIA: [
    { title: 'Creator seeding wave 2 — 24 profiles', div: 'SOCIAL_MEDIA', est: 10, desc: 'Shortlist, outreach, contracting and brief distribution for the launch window.' },
    { title: 'Always-on content calendar — 6 weeks', div: 'SOCIAL_MEDIA', est: 12, desc: 'Platform-native calendar with hooks, formats and a repurposing chain per asset.' },
    { title: 'Community response SLA rollout', div: 'SOCIAL_MEDIA', est: 4, desc: 'Sub-2-hour response routing with a tone guide and escalation triggers.' },
  ],
  WEB_DEVELOPMENT: [
    { title: 'Checkout flow rebuild — 3 step', div: 'WEB_DEVELOPMENT', est: 22, desc: 'Collapse the 5-step checkout, add express wallets and instrument each drop-off.' },
    { title: 'Headless PDP migration', div: 'WEB_DEVELOPMENT', est: 26, desc: 'Move product detail templates to Hydrogen with ISR and edge caching.' },
    { title: 'Analytics layer — server-side GTM', div: 'WEB_DEVELOPMENT', est: 14, desc: 'Server container, consent mode v2 and a de-duplicated conversion pipeline.' },
    { title: 'Design system component pass', div: 'WEB_DEVELOPMENT', est: 16, desc: 'Tokenise spacing and type, then rebuild 18 components against the tokens.' },
  ],
  CONTENT_PROJECTS: [
    { title: 'Pillar page: The Answer Engine Playbook', div: 'CONTENT_PROJECTS', est: 15, desc: '4,000-word flagship with original data, expert quotes and a downloadable framework.' },
    { title: 'Thought leadership series — 6 parts', div: 'CONTENT_PROJECTS', est: 18, desc: 'Founder-voice series mapped to the AIO prompt set, with LinkedIn cut-downs.' },
    { title: 'Editorial style guide refresh', div: 'CONTENT_PROJECTS', est: 6, desc: 'Voice, structure and AI-assist rules so output stays consistent across freelancers.' },
  ],
  GRAPHICS_DESIGNING: [
    { title: 'Launch key visual system', div: 'GRAPHICS_DESIGNING', est: 14, desc: 'Master KV plus 9 adaptations across paid, organic and OOH ratios.' },
    { title: 'Motion kit — 12 animated cutdowns', div: 'GRAPHICS_DESIGNING', est: 16, desc: 'After Effects templates with editable text layers handed to the social team.' },
    { title: 'Pitch deck visual overhaul', div: 'GRAPHICS_DESIGNING', est: 8, desc: 'Rebuild the 32-slide capability deck against the new brand system.' },
  ],
}

const BLOCKER_TEXT = {
  internal: [
    'Waiting on the dev team to clear the staging environment before we can validate.',
    'Blocked on design tokens — the component library merge has not landed yet.',
    'Data pipeline is backfilling; the numbers will not be trustworthy until it finishes.',
  ],
  client: [
    'Client legal has not signed off on the claims language in the copy deck.',
    'Awaiting brand asset pack from the client — three logo lockups still missing.',
    'Client stakeholder review slipped a week; approval meeting moved to next Tuesday.',
  ],
}

const COMMENTS = [
  'Pulled the baseline numbers — sharing the sheet in the thread.',
  'Flagging that scope crept here; we should re-cut the estimate before we go further.',
  'First pass is up for review. Focus feedback on the structure, not the copy polish.',
  'Client asked for a walkthrough on Thursday, adding 30 mins to the plan.',
  'Handing the second half to the collaborator so we can parallelise.',
]

function uid(prefix: string, n: number) {
  return `${prefix}-${n.toString(36)}-${Math.floor(rnd() * 1e6).toString(36)}`
}

const EXECUTORS = USERS.filter((u) => u.role === 'lead' || u.role === 'assignee')

function usersFor(div: Division): User[] {
  const matched = EXECUTORS.filter((u) => u.divisions.includes(div))
  return matched.length ? matched : EXECUTORS
}

function collabsFor(div: Division, excludeId: string): string[] {
  const pool = USERS.filter(
    (u) => u.id !== excludeId && u.role !== 'admin' && u.role !== 'exec' && (u.role === 'collaborator' || u.divisions.includes(div)),
  )
  if (!pool.length || chance(0.3)) return []
  const n = chance(0.25) ? 2 : 1
  const shuffled = [...pool].sort(() => rnd() - 0.5)
  return shuffled.slice(0, n).map((u) => u.id)
}

let counter = 100

function makeTask(project: Project, blueprint: Blueprint, mode: 'history' | 'live'): Task {
  counter++
  const assignee = pick(usersFor(blueprint.div))
  const div = blueprint.div

  let stage: Stage
  let startOffset: number
  let duration: number

  if (mode === 'history') {
    stage = 'completed'
    startOffset = -Math.floor(20 + rnd() * 130)
    duration = Math.floor(4 + rnd() * 16)
  } else {
    const roll = rnd()
    stage = roll < 0.16 ? 'open' : roll < 0.32 ? 'start' : roll < 0.7 ? 'in_progress' : roll < 0.9 ? 'in_review' : 'completed'
    startOffset = Math.floor(-16 + rnd() * 14)
    duration = Math.floor(12 + rnd() * 22)
  }

  const startDate = addDays(new Date(), startOffset)
  const endDate = addDays(startDate, duration)

  const priority: Priority = (() => {
    const r = rnd()
    if (r < 0.12) return 'critical'
    if (r < 0.42) return 'high'
    if (r < 0.82) return 'medium'
    return 'low'
  })()

  const createdAt = addDays(startDate, -Math.floor(1 + rnd() * 5))
  const blockers = []
  if (chance(mode === 'live' ? 0.24 : 0.12)) {
    const side = chance(0.45) ? 'client' : 'internal'
    const resolved = mode === 'history' || chance(0.4)
    blockers.push({
      id: uid('blk', counter),
      side: side as 'internal' | 'client',
      description: pick(BLOCKER_TEXT[side as 'internal' | 'client']),
      raisedAt: iso(addDays(startDate, Math.floor(rnd() * Math.max(1, duration - 1)))),
      raisedBy: assignee.id,
      ...(resolved
        ? {
            resolvedAt: iso(addDays(startDate, duration)),
            resolutionNote: 'Cleared after the follow-up call; unblocked and back in flow.',
          }
        : {}),
    })
  }

  const comments = []
  const nComments = Math.floor(rnd() * 3)
  for (let i = 0; i < nComments; i++) {
    comments.push({
      id: uid('cmt', counter * 10 + i),
      authorId: chance(0.3) ? 'u-admin' : assignee.id,
      body: pick(COMMENTS),
      createdAt: iso(addDays(startDate, Math.floor(rnd() * Math.max(1, duration)))),
    })
  }

  const attachments = chance(0.55)
    ? [
        {
          id: uid('att', counter),
          kind: 'link' as const,
          name: chance(0.5) ? 'Working doc — scope & notes' : 'Client brief (Google Doc)',
          url: 'https://docs.google.com/document/d/1FinessseTheLabDemoDoc/edit',
          addedAt: iso(createdAt),
          addedBy: assignee.id,
        },
      ]
    : []

  let completedAt: string | undefined
  if (stage === 'completed') {
    const onTime = chance(0.74)
    const delta = onTime ? -Math.floor(rnd() * 4) : Math.floor(1 + rnd() * 9)
    completedAt = iso(addDays(endDate, delta))
  }

  return {
    id: uid('t', counter),
    code: `${div.slice(0, 3)}-${counter}`,
    title: blueprint.title,
    description: blueprint.desc,
    projectId: project.id,
    division: div,
    assigneeId: assignee.id,
    collaboratorIds: collabsFor(div, assignee.id),
    startDate: iso(startDate),
    endDate: iso(endDate),
    priority,
    stage,
    blockers,
    attachments,
    comments,
    activity: [
      {
        id: uid('act', counter),
        kind: 'created' as const,
        actorId: 'u-admin',
        at: iso(createdAt),
        summary: `Task created and routed to ${div.replace(/_/g, ' ')}`,
      },
    ],
    estimateHours: blueprint.est,
    completedAt,
    slaDueAt: completedAt ? iso(endDate) : undefined,
    revisionCount: chance(0.22) ? 1 + Math.floor(rnd() * 2) : 0,
    createdAt: iso(createdAt),
    updatedAt: completedAt ?? iso(addDays(new Date(), -Math.floor(rnd() * 6))),
    order: Math.floor(rnd() * 1000),
    // Seeded work is treated as already announced, so the first sweep surfaces only what is
    // genuinely actionable today rather than re-introducing six months of history.
    notified: ['assigned', `stage:${stage}`, ...(stage === 'completed' ? ['completed'] : [])],
  }
}

/* ── Google Ads synthetic account ────────────────────────────── */

const CAMPAIGN_SHAPES: {
  name: string
  projectId: string
  channel: CampaignChannel
  budget: number
  roas: number
  cpa: number
  /** Direction of travel over the window, so the report has something to say. */
  trend: number
  quality: number
}[] = [
  { name: 'Arcline — Brand Defence', projectId: 'p-arcline', channel: 'search', budget: 120, roas: 8.4, cpa: 18, trend: 0.04, quality: 0.9 },
  { name: 'Arcline — Non-Brand Category', projectId: 'p-arcline', channel: 'search', budget: 420, roas: 2.6, cpa: 62, trend: -0.18, quality: 0.52 },
  { name: 'Arcline — Shopping Core', projectId: 'p-arcline', channel: 'shopping', budget: 540, roas: 4.1, cpa: 41, trend: 0.11, quality: 0.74 },
  { name: 'Arcline — PMax Full Funnel', projectId: 'p-arcline', channel: 'pmax', budget: 680, roas: 3.2, cpa: 55, trend: 0.22, quality: 0.68 },
  { name: 'Lumen — Launch Prospecting', projectId: 'p-lumen', channel: 'demandgen', budget: 350, roas: 1.4, cpa: 88, trend: 0.31, quality: 0.44 },
  { name: 'Lumen — Retargeting Pool', projectId: 'p-lumen', channel: 'display', budget: 140, roas: 5.6, cpa: 24, trend: -0.06, quality: 0.71 },
  { name: 'Lumen — Founder Story Video', projectId: 'p-lumen', channel: 'video', budget: 210, roas: 0.9, cpa: 132, trend: 0.08, quality: 0.36 },
  { name: 'Vantage — Lending Intent', projectId: 'p-vantage', channel: 'search', budget: 760, roas: 3.8, cpa: 96, trend: 0.14, quality: 0.79 },
  { name: 'Vantage — Comparison Terms', projectId: 'p-vantage', channel: 'search', budget: 290, roas: 1.9, cpa: 148, trend: -0.24, quality: 0.41 },
  { name: 'Meridian — Direct Booking', projectId: 'p-meridian', channel: 'pmax', budget: 380, roas: 6.2, cpa: 34, trend: 0.09, quality: 0.83 },
]

const TERMS = [
  'best {x} online', '{x} near me', 'buy {x}', '{x} reviews', 'cheap {x}', '{x} vs competitor',
  '{x} discount code', 'how to choose {x}', '{x} free trial', 'premium {x}', '{x} pricing', '{x} alternatives',
]

const HEADLINES = [
  'Built for the way you actually work', 'Free returns, always', 'Rated 4.8 by 12,000 customers',
  'Ships in 48 hours', 'Compare in 30 seconds', 'No hidden fees', 'Made to last a decade',
]

function makeCampaign(shape: (typeof CAMPAIGN_SHAPES)[number], days = 120): Campaign {
  const daily: DailyMetric[] = []
  const noun = shape.name.split('—')[1]?.trim().toLowerCase() ?? 'product'

  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(new Date(), -i)
    const progress = (days - i) / days
    // Weekends run softer, and the trend bends the curve across the window.
    const weekend = date.getDay() === 0 || date.getDay() === 6 ? 0.72 : 1
    const drift = 1 + shape.trend * progress
    const wobble = 0.82 + rnd() * 0.36

    const cost = shape.budget * weekend * wobble * (0.86 + progress * 0.2)
    const cpc = (shape.cpa / 22) * (1.9 - shape.quality) * (0.9 + rnd() * 0.2)
    const clicks = Math.max(1, Math.round(cost / cpc))
    const ctr = (0.012 + shape.quality * 0.052) * (0.85 + rnd() * 0.3)
    const impressions = Math.round(clicks / ctr)
    const cvr = (0.008 + shape.quality * 0.058) * drift * (0.8 + rnd() * 0.4)
    const conversions = Math.round(clicks * cvr * 10) / 10
    const aov = (shape.roas * shape.cpa) / Math.max(0.4, 1) / 1.6
    const conversionValue = Math.round(conversions * aov * (0.85 + rnd() * 0.3) * 10) / 10

    daily.push({
      date: iso(date),
      impressions,
      clicks,
      cost: Math.round(cost * 100) / 100,
      conversions,
      conversionValue,
    })
  }

  const terms = TERMS.slice(0, 8).map((t) => {
    const clicks = Math.round(40 + rnd() * 900)
    const conv = Math.round(clicks * (0.005 + rnd() * shape.quality * 0.07) * 10) / 10
    return {
      term: t.replace('{x}', noun),
      clicks,
      cost: Math.round(clicks * (shape.cpa / 20) * (0.8 + rnd() * 0.6) * 100) / 100,
      conversions: conv,
      matchType: pick(['Exact', 'Phrase', 'Broad']),
    }
  })

  const devices = ['Mobile', 'Desktop', 'Tablet'].map((device, i) => {
    const share = i === 0 ? 0.58 : i === 1 ? 0.36 : 0.06
    const clicks = Math.round(daily.reduce((a, d) => a + d.clicks, 0) * share)
    return {
      device,
      clicks,
      cost: Math.round(daily.reduce((a, d) => a + d.cost, 0) * share * 100) / 100,
      conversions: Math.round(daily.reduce((a, d) => a + d.conversions, 0) * share * (i === 1 ? 1.24 : 0.88) * 10) / 10,
    }
  })

  const demographics = ['18–24', '25–34', '35–44', '45–54', '55–64', '65+'].map((bucket, i) => {
    const weight = [0.11, 0.31, 0.27, 0.17, 0.09, 0.05][i]
    const clicks = Math.round(daily.reduce((a, d) => a + d.clicks, 0) * weight)
    return { bucket, clicks, conversions: Math.round(clicks * (0.01 + rnd() * 0.05) * 10) / 10 }
  })

  const assets = HEADLINES.slice(0, 5).map((name, i) => ({
    name,
    kind: 'headline' as const,
    impressions: Math.round(daily.reduce((a, d) => a + d.impressions, 0) * (0.3 - i * 0.045)),
    performance: (i === 0 ? 'best' : i >= 3 ? 'low' : 'good') as 'best' | 'good' | 'low',
  }))

  return {
    id: `c-${shape.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: shape.name,
    projectId: shape.projectId,
    channel: shape.channel,
    status: shape.quality < 0.42 ? 'limited' : 'enabled',
    dailyBudget: shape.budget,
    targetRoas: shape.roas,
    targetCpa: shape.cpa,
    startedAt: iso(addDays(new Date(), -days)),
    daily,
    terms,
    devices,
    demographics,
    assets,
  }
}

export function buildCampaigns(): Campaign[] {
  return CAMPAIGN_SHAPES.map((s) => makeCampaign(s))
}

export function buildSeed(): {
  users: User[]
  projects: Project[]
  tasks: Task[]
  campaigns: Campaign[]
  divisionLeads: Record<Division, string>
} {
  const tasks: Task[] = []

  for (const project of PROJECTS) {
    // Draw without replacement so a project's board reads like real distinct work rather
    // than the same brief repeated. The deliberate near-duplicate is added at the end.
    const pool = project.divisions.flatMap((d) => BLUEPRINTS[d]).sort(() => rnd() - 0.5)
    let cursor = 0
    const next = () => pool[cursor++ % pool.length]

    for (let i = 0; i < 9; i++) tasks.push(makeTask(project, next(), 'history'))
    for (let i = 0; i < 7; i++) tasks.push(makeTask(project, next(), 'live'))
  }

  // One planted overlap so the duplicate detector has something honest to find.
  tasks.push(
    makeTask(PROJECTS[0], { ...BLUEPRINTS.SEO[0], title: 'Technical crawl audit — full URL sweep' }, 'live'),
  )

  // Guarantee the demo shows the states that matter: overdue, blocked, awaiting approval.
  const live = tasks.filter((t) => t.stage !== 'completed')
  if (live[0]) {
    live[0].endDate = iso(addDays(new Date(), -4))
    live[0].priority = 'critical'
    live[0].stage = 'in_progress'
  }
  if (live[1]) {
    live[1].endDate = iso(addDays(new Date(), -1))
    live[1].stage = 'in_review'
  }
  if (live[2]) {
    live[2].endDate = iso(addDays(new Date(), 1))
    live[2].priority = 'high'
    live[2].blockers = [
      {
        id: 'blk-demo-1',
        side: 'client',
        description: 'Client legal has not signed off on the claims language in the copy deck.',
        raisedAt: iso(addDays(new Date(), -3)),
        raisedBy: live[2].assigneeId,
      },
    ]
  }

  return { users: USERS, projects: PROJECTS, tasks, campaigns: buildCampaigns(), divisionLeads: DIVISION_LEADS }
}
