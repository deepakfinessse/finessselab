/**
 * Domain model for The Lab.
 * Mirrors the node-workflow architecture in the Finessse PM flowchart:
 * roles & governance → project/division setup → task entity → lifecycle → admin intelligence.
 *
 * Colour policy: exactly one palette, defined here. Powdered VIBGYOR, used only where a value
 * carries state. Nothing in the interface should introduce a colour that is not on this page.
 */

export type Role = 'admin' | 'lead' | 'assignee' | 'collaborator' | 'exec'

/** Powdered VIBGYOR. Desaturated on purpose — these are indicators, not decoration. */
export const TONE = {
  violet: '#9B8FB5',
  indigo: '#7F8BB8',
  blue: '#7BA3C0',
  green: '#85AF95',
  yellow: '#C9B77E',
  orange: '#C79A78',
  red: '#BE8585',
  slate: '#6E6E76',
  bone: '#FFFFFF',
} as const

export const DIVISIONS = [
  'SEO',
  'GEO',
  'AEO',
  'AIO',
  'ORM',
  'SEM',
  'SOCIAL_MEDIA',
  'WEB_DEVELOPMENT',
  'CONTENT_PROJECTS',
  'GRAPHICS_DESIGNING',
] as const

export type Division = (typeof DIVISIONS)[number]

/** Grouping used by the flowchart's "Division Assignment" node. */
export const DIVISION_GROUPS: Record<string, Division[]> = {
  'Search Intelligence': ['SEO', 'GEO', 'AEO', 'AIO'],
  'Performance & Social': ['SEM', 'SOCIAL_MEDIA'],
  'Reputation & Content': ['ORM', 'CONTENT_PROJECTS'],
  'Build & Craft': ['WEB_DEVELOPMENT', 'GRAPHICS_DESIGNING'],
}

export const DIVISION_META: Record<Division, { label: string; short: string; tone: string; blurb: string }> = {
  SEO: { label: 'SEO', short: 'SEO', tone: TONE.green, blurb: 'Organic search architecture' },
  GEO: { label: 'GEO', short: 'GEO', tone: TONE.green, blurb: 'Generative engine optimisation' },
  AEO: { label: 'AEO', short: 'AEO', tone: TONE.blue, blurb: 'Answer engine optimisation' },
  AIO: { label: 'AIO', short: 'AIO', tone: TONE.blue, blurb: 'AI overview visibility' },
  ORM: { label: 'ORM', short: 'ORM', tone: TONE.orange, blurb: 'Reputation management' },
  SEM: { label: 'SEM', short: 'SEM', tone: TONE.yellow, blurb: 'Paid search & programmatic' },
  SOCIAL_MEDIA: { label: 'Social Media', short: 'SOC', tone: TONE.violet, blurb: 'Community & creator ops' },
  WEB_DEVELOPMENT: { label: 'Web Development', short: 'WEB', tone: TONE.indigo, blurb: 'Full-stack & commerce' },
  CONTENT_PROJECTS: { label: 'Content Projects', short: 'CON', tone: TONE.violet, blurb: 'Editorial & narrative' },
  GRAPHICS_DESIGNING: { label: 'Graphics Designing', short: 'GRA', tone: TONE.indigo, blurb: 'Visual systems & motion' },
}

/** Task lifecycle / state machine from section 4 of the flowchart. */
export const STAGES = ['open', 'start', 'in_progress', 'in_review', 'completed'] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_META: Record<Stage, { label: string; short: string; tone: string; description: string }> = {
  open: { label: 'Open', short: 'OPN', tone: TONE.slate, description: 'Created, not yet picked up' },
  start: { label: 'Start', short: 'STR', tone: TONE.indigo, description: 'Accepted by the assignee' },
  in_progress: { label: 'In Progress', short: 'WIP', tone: TONE.yellow, description: 'Execution underway' },
  in_review: { label: 'In Review', short: 'REV', tone: TONE.violet, description: 'Awaiting admin approval' },
  completed: { label: 'Completed', short: 'DNE', tone: TONE.green, description: 'Approved and closed' },
}

export type Priority = 'critical' | 'high' | 'medium' | 'low'

export const PRIORITY_META: Record<Priority, { label: string; tone: string; weight: number }> = {
  critical: { label: 'Critical', tone: TONE.red, weight: 4 },
  high: { label: 'High', tone: TONE.orange, weight: 3 },
  medium: { label: 'Medium', tone: TONE.blue, weight: 2 },
  low: { label: 'Low', tone: TONE.slate, weight: 1 },
}

export type BlockerSide = 'internal' | 'client'

export interface Blocker {
  id: string
  side: BlockerSide
  description: string
  raisedAt: string
  raisedBy: string
  resolvedAt?: string
  resolutionNote?: string
}

export interface Attachment {
  id: string
  kind: 'file' | 'link'
  name: string
  /** Object URL for uploads, or the pasted Google Doc / Drive URL. */
  url: string
  size?: number
  mime?: string
  addedAt: string
  addedBy: string
}

export interface Comment {
  id: string
  authorId: string
  body: string
  createdAt: string
  /** Set when The Lab's engine generated the note rather than a person. */
  system?: boolean
}

export type ActivityKind =
  | 'created'
  | 'stage'
  | 'priority'
  | 'dates'
  | 'assignee'
  | 'blocker_raised'
  | 'blocker_resolved'
  | 'attachment'
  | 'comment'
  | 'approved'
  | 'revisions'
  | 'deleted'
  | 'restored'
  | 'undo'
  | 'notified'
  | 'ai'

export interface ActivityEntry {
  id: string
  kind: ActivityKind
  actorId: string
  at: string
  summary: string
  meta?: Record<string, string>
}

export interface Task {
  id: string
  code: string
  title: string
  description: string
  projectId: string
  division: Division
  assigneeId: string
  collaboratorIds: string[]
  /** Admin-controlled per the flowchart. */
  startDate: string
  endDate: string
  priority: Priority
  stage: Stage
  blockers: Blocker[]
  attachments: Attachment[]
  comments: Comment[]
  activity: ActivityEntry[]
  estimateHours: number
  /** Set the moment the task lands in `completed`; drives the SLA report. */
  completedAt?: string
  /** Snapshot of `endDate` when completed, so later date edits can't rewrite history. */
  slaDueAt?: string
  /** How many times admin sent this back from review — a quality signal. */
  revisionCount?: number
  createdAt: string
  updatedAt: string
  order: number
  archived?: boolean
  /** Written by the AI engine so the UI can show why a suggestion was made. */
  aiNotes?: string[]
  /** Rule keys already fired for this task, so reminders don't repeat. */
  notified?: string[]
}

export interface Project {
  id: string
  name: string
  client: string
  divisions: Division[]
  onboardedAt: string
  targetAt: string
  retainerHours: number
  status: 'active' | 'paused' | 'closed'
  brief: string
  /** Google Ads customer id this project's campaigns roll up to. */
  adsAccountId?: string
}

export interface User {
  id: string
  name: string
  initials: string
  role: Role
  divisions: Division[]
  title: string
  email: string
  /** Hours of capacity per week — feeds the workload balancer. */
  capacityHours: number
  /** Reporting line, used to build the CC chain on escalations. */
  managerId?: string
}

export type ViewKey =
  | 'pulse'
  | 'board'
  | 'timeline'
  | 'heatmap'
  | 'people'
  | 'reports'
  | 'campaigns'
  | 'projects'
  | 'intelligence'
  | 'tools'

/** A single machine-generated recommendation surfaced across the app. */
export interface Insight {
  id: string
  kind:
    | 'risk'
    | 'overdue'
    | 'workload'
    | 'blocker'
    | 'stale'
    | 'unassigned'
    | 'duplicate'
    | 'sequencing'
    | 'quality'
    | 'support'
  severity: 'critical' | 'high' | 'medium' | 'low'
  title: string
  detail: string
  taskIds: string[]
  userIds?: string[]
  action?: {
    label: string
    type: 'reassign' | 'reprioritise' | 'extend' | 'nudge' | 'open'
    payload?: Record<string, string>
  }
  score: number
}

/* ────────────────────────────────────────────────────────────────
   Notifications — Google Workspace delivery
   ──────────────────────────────────────────────────────────────── */

export const NOTIFY_RULES = [
  'assigned',
  'stage_changed',
  'due_soon',
  'due_tomorrow',
  'overdue',
  'blocker_raised',
  'blocker_aging',
  'review_waiting',
  'revisions_requested',
  'completed',
  'weekly_digest',
] as const

export type NotifyRule = (typeof NOTIFY_RULES)[number]

export const RULE_META: Record<
  NotifyRule,
  { label: string; kind: 'update' | 'reminder' | 'follow_up' | 'escalation' | 'digest'; detail: string; tone: string }
> = {
  assigned: { label: 'Task assigned', kind: 'update', detail: 'Sent the moment work is routed to someone', tone: TONE.indigo },
  stage_changed: { label: 'Stage moved', kind: 'update', detail: 'Every transition on the state machine', tone: TONE.indigo },
  due_soon: { label: 'Due in 3 days', kind: 'reminder', detail: 'Early warning while there is still runway', tone: TONE.blue },
  due_tomorrow: { label: 'Due tomorrow', kind: 'reminder', detail: 'Last clean chance to flag a slip', tone: TONE.yellow },
  overdue: { label: 'Overdue', kind: 'escalation', detail: 'Daily until the task moves or the date is re-baselined', tone: TONE.red },
  blocker_raised: { label: 'Blocker raised', kind: 'escalation', detail: 'Immediate, with the blocker text quoted', tone: TONE.orange },
  blocker_aging: { label: 'Blocker open 2+ days', kind: 'escalation', detail: 'Escalates up the CC chain', tone: TONE.red },
  review_waiting: { label: 'Awaiting approval 2+ days', kind: 'follow_up', detail: 'Chases the admin, not the assignee', tone: TONE.violet },
  revisions_requested: { label: 'Revisions requested', kind: 'follow_up', detail: 'Sent back with the admin note attached', tone: TONE.orange },
  completed: { label: 'Task completed', kind: 'update', detail: 'Confirmation with the on-time verdict', tone: TONE.green },
  weekly_digest: { label: 'Weekly digest', kind: 'digest', detail: 'Monday roll-up per person and per client', tone: TONE.blue },
}

export interface MailMessage {
  id: string
  rule: NotifyRule
  taskId?: string
  projectId?: string
  to: string[]
  cc: string[]
  subject: string
  body: string
  createdAt: string
  status: 'queued' | 'sent' | 'failed' | 'suppressed'
  sentAt?: string
  error?: string
  /** True when it went through a configured Workspace endpoint rather than the local queue. */
  live?: boolean
}

export interface NotifySettings {
  enabled: boolean
  rules: Record<NotifyRule, boolean>
  /** Always CC'd on everything. */
  alwaysCcIds: string[]
  /** CC'd only on escalations — senior management. */
  escalationCcIds: string[]
  /** CC the division lead on anything in their division. */
  ccDivisionLead: boolean
  /** Nothing sends outside these hours, local time. */
  quietHours: { from: number; to: number }
  /** Hold everything in the outbox for review instead of sending. */
  reviewBeforeSend: boolean
  senderName: string
  senderEmail: string
}

/* ────────────────────────────────────────────────────────────────
   Google Ads
   ──────────────────────────────────────────────────────────────── */

export type CampaignChannel = 'search' | 'pmax' | 'display' | 'video' | 'shopping' | 'demandgen'

export const CHANNEL_META: Record<CampaignChannel, { label: string; tone: string }> = {
  search: { label: 'Search', tone: TONE.blue },
  pmax: { label: 'Performance Max', tone: TONE.violet },
  display: { label: 'Display', tone: TONE.indigo },
  video: { label: 'Video', tone: TONE.orange },
  shopping: { label: 'Shopping', tone: TONE.green },
  demandgen: { label: 'Demand Gen', tone: TONE.yellow },
}

export interface DailyMetric {
  date: string
  impressions: number
  clicks: number
  cost: number
  conversions: number
  conversionValue: number
}

export interface Campaign {
  id: string
  name: string
  projectId: string
  channel: CampaignChannel
  status: 'enabled' | 'paused' | 'limited'
  dailyBudget: number
  targetRoas: number
  targetCpa: number
  startedAt: string
  daily: DailyMetric[]
  /** Top search terms / placements, used on the audience page. */
  terms: { term: string; clicks: number; cost: number; conversions: number; matchType: string }[]
  devices: { device: string; clicks: number; cost: number; conversions: number }[]
  demographics: { bucket: string; clicks: number; conversions: number }[]
  assets: { name: string; kind: 'headline' | 'description' | 'image' | 'video'; impressions: number; performance: 'best' | 'good' | 'low' }[]
}

/* ────────────────────────────────────────────────────────────────
   Undo history
   ──────────────────────────────────────────────────────────────── */

export interface HistoryEntry {
  id: string
  at: string
  actorId: string
  label: string
  kind: ActivityKind
  taskId?: string
  /** Full pre-change snapshot of the affected tasks — the cheapest correct undo. */
  before: Task[]
  after: Task[]
  undone?: boolean
}
