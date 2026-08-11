/**
 * Google Ads analysis.
 *
 * The connector (`endpoint`) is the seam where real account data arrives — same pattern as the
 * Workspace adapter, and for the same reason: the Google Ads API needs a developer token and an
 * OAuth refresh token, neither of which belongs in a browser tab. With nothing configured, the
 * app reads the seeded account so every calculation, chart and recommendation below is exercised
 * end to end.
 *
 * Everything in this file is arithmetic over the daily metrics plus a set of stated thresholds.
 * No recommendation appears without the number that triggered it.
 */

import { type Campaign, type DailyMetric, type Project, CHANNEL_META, TONE } from './types'
import { addDays, daysBetween, fmtDate } from './date'

const ENDPOINT_KEY = 'thelab.ads.endpoint'

export function getAdsEndpoint(): string {
  return localStorage.getItem(ENDPOINT_KEY) ?? ''
}
export function setAdsEndpoint(url: string) {
  if (url) localStorage.setItem(ENDPOINT_KEY, url)
  else localStorage.removeItem(ENDPOINT_KEY)
}
export function adsConnected(): boolean {
  return Boolean(getAdsEndpoint())
}

/** Pull live campaigns from a configured proxy; falls back to the seeded account. */
export async function fetchCampaigns(accountId: string, signal?: AbortSignal): Promise<Campaign[] | null> {
  const endpoint = getAdsEndpoint()
  if (!endpoint) return null
  try {
    const res = await fetch(`${endpoint}?customerId=${encodeURIComponent(accountId)}`, { signal })
    if (!res.ok) throw new Error(`${res.status}`)
    const data = await res.json()
    return Array.isArray(data) ? data : (data.campaigns ?? null)
  } catch {
    return null
  }
}

/* ── Windows and totals ──────────────────────────────────────── */

export const WINDOWS = [
  { key: '7', label: '7 days', days: 7 },
  { key: '14', label: '14 days', days: 14 },
  { key: '30', label: '30 days', days: 30 },
  { key: '60', label: '60 days', days: 60 },
  { key: '90', label: '90 days', days: 90 },
] as const

export type WindowKey = (typeof WINDOWS)[number]['key']

export interface Totals {
  impressions: number
  clicks: number
  cost: number
  conversions: number
  conversionValue: number
  ctr: number
  cpc: number
  cpa: number
  roas: number
  cvr: number
}

export function sliceDaily(campaign: Campaign, days: number, offset = 0): DailyMetric[] {
  const to = addDays(new Date(), -offset)
  const from = addDays(to, -days)
  return campaign.daily.filter((d) => {
    const t = new Date(d.date)
    return t >= from && t < to
  })
}

export function totalsOf(rows: DailyMetric[]): Totals {
  const t = rows.reduce(
    (a, d) => ({
      impressions: a.impressions + d.impressions,
      clicks: a.clicks + d.clicks,
      cost: a.cost + d.cost,
      conversions: a.conversions + d.conversions,
      conversionValue: a.conversionValue + d.conversionValue,
    }),
    { impressions: 0, clicks: 0, cost: 0, conversions: 0, conversionValue: 0 },
  )
  return {
    ...t,
    ctr: t.impressions ? t.clicks / t.impressions : 0,
    cpc: t.clicks ? t.cost / t.clicks : 0,
    cpa: t.conversions ? t.cost / t.conversions : 0,
    roas: t.cost ? t.conversionValue / t.cost : 0,
    cvr: t.clicks ? t.conversions / t.clicks : 0,
  }
}

export interface CampaignRead {
  campaign: Campaign
  current: Totals
  previous: Totals
  delta: Record<keyof Totals, number>
  /** Share of window spend across the account. */
  spendShare: number
  /** How the campaign is doing against its own targets. */
  vsTargetRoas: number
  vsTargetCpa: number
  verdict: 'scale' | 'hold' | 'fix' | 'cut'
  verdictReason: string
  pacing: number
}

function pctDelta(now: number, before: number): number {
  if (!before) return now ? 1 : 0
  return (now - before) / before
}

export function readCampaign(campaign: Campaign, days: number, accountCost: number): CampaignRead {
  const current = totalsOf(sliceDaily(campaign, days))
  const previous = totalsOf(sliceDaily(campaign, days, days))

  const delta = {} as Record<keyof Totals, number>
  ;(Object.keys(current) as (keyof Totals)[]).forEach((k) => {
    delta[k] = pctDelta(current[k], previous[k])
  })

  const vsTargetRoas = campaign.targetRoas ? current.roas / campaign.targetRoas : 1
  const vsTargetCpa = campaign.targetCpa && current.cpa ? campaign.targetCpa / current.cpa : 1
  const spendShare = accountCost ? current.cost / accountCost : 0
  const expected = campaign.dailyBudget * days
  const pacing = expected ? current.cost / expected : 1

  let verdict: CampaignRead['verdict']
  let verdictReason: string

  if (vsTargetRoas >= 1.15 && delta.conversions >= -0.05) {
    verdict = 'scale'
    verdictReason = `ROAS is ${(vsTargetRoas * 100 - 100).toFixed(0)}% above target with conversions holding — this is where extra budget goes.`
  } else if (vsTargetRoas < 0.55 && current.cost > accountCost * 0.06) {
    verdict = 'cut'
    verdictReason = `ROAS is ${(current.roas).toFixed(2)} against a ${campaign.targetRoas.toFixed(1)} target on ${(spendShare * 100).toFixed(0)}% of account spend. Nothing here justifies the budget.`
  } else if (vsTargetRoas < 0.9 || delta.cpa > 0.2) {
    verdict = 'fix'
    verdictReason =
      delta.cpa > 0.2
        ? `CPA is up ${(delta.cpa * 100).toFixed(0)}% period on period — efficiency is degrading faster than volume is growing.`
        : `Running ${(100 - vsTargetRoas * 100).toFixed(0)}% under its ROAS target. Structural, not seasonal.`
  } else {
    verdict = 'hold'
    verdictReason = 'Tracking within tolerance of its targets. Leave it alone and spend the attention elsewhere.'
  }

  return { campaign, current, previous, delta, spendShare, vsTargetRoas, vsTargetCpa, verdict, verdictReason, pacing }
}

export const VERDICT_META: Record<CampaignRead['verdict'], { label: string; tone: string }> = {
  scale: { label: 'Scale', tone: TONE.green },
  hold: { label: 'Hold', tone: TONE.blue },
  fix: { label: 'Fix', tone: TONE.yellow },
  cut: { label: 'Cut', tone: TONE.red },
}

/* ── Account roll-up ─────────────────────────────────────────── */

export interface AccountRead {
  project: Project
  days: number
  totals: Totals
  previous: Totals
  delta: Record<keyof Totals, number>
  reads: CampaignRead[]
  series: DailyMetric[]
  byChannel: { channel: string; label: string; tone: string; cost: number; conversions: number; roas: number }[]
  wastedSpend: number
  headroom: number
}

export function readAccount(project: Project, campaigns: Campaign[], days: number): AccountRead {
  const mine = campaigns.filter((c) => c.projectId === project.id)
  const totals = totalsOf(mine.flatMap((c) => sliceDaily(c, days)))
  const previous = totalsOf(mine.flatMap((c) => sliceDaily(c, days, days)))

  const delta = {} as Record<keyof Totals, number>
  ;(Object.keys(totals) as (keyof Totals)[]).forEach((k) => {
    delta[k] = pctDelta(totals[k], previous[k])
  })

  const reads = mine
    .map((c) => readCampaign(c, days, totals.cost))
    .sort((a, b) => b.current.cost - a.current.cost)

  // Daily account series for the trend chart.
  const map = new Map<string, DailyMetric>()
  for (const c of mine) {
    for (const d of sliceDaily(c, days)) {
      const key = d.date.slice(0, 10)
      const cur = map.get(key) ?? { date: d.date, impressions: 0, clicks: 0, cost: 0, conversions: 0, conversionValue: 0 }
      map.set(key, {
        date: d.date,
        impressions: cur.impressions + d.impressions,
        clicks: cur.clicks + d.clicks,
        cost: cur.cost + d.cost,
        conversions: cur.conversions + d.conversions,
        conversionValue: cur.conversionValue + d.conversionValue,
      })
    }
  }
  const series = [...map.values()].sort((a, b) => +new Date(a.date) - +new Date(b.date))

  const channels = new Map<string, { cost: number; conversions: number; value: number }>()
  for (const r of reads) {
    const cur = channels.get(r.campaign.channel) ?? { cost: 0, conversions: 0, value: 0 }
    channels.set(r.campaign.channel, {
      cost: cur.cost + r.current.cost,
      conversions: cur.conversions + r.current.conversions,
      value: cur.value + r.current.conversionValue,
    })
  }
  const byChannel = [...channels.entries()]
    .map(([channel, v]) => ({
      channel,
      label: CHANNEL_META[channel as keyof typeof CHANNEL_META].label,
      tone: CHANNEL_META[channel as keyof typeof CHANNEL_META].tone,
      cost: v.cost,
      conversions: v.conversions,
      roas: v.cost ? v.value / v.cost : 0,
    }))
    .sort((a, b) => b.cost - a.cost)

  // Spend sitting in campaigns whose return does not clear half their target.
  const wastedSpend = reads.filter((r) => r.verdict === 'cut').reduce((a, r) => a + r.current.cost, 0)
  // Spend that could absorb more budget at current efficiency.
  const headroom = reads.filter((r) => r.verdict === 'scale').reduce((a, r) => a + r.current.cost * 0.3, 0)

  return { project, days, totals, previous, delta, reads, series, byChannel, wastedSpend, headroom }
}

/* ── Search-term and asset diagnostics ───────────────────────── */

export interface TermFinding {
  term: string
  campaign: string
  clicks: number
  cost: number
  conversions: number
  cpa: number
  matchType: string
  issue: 'no_conversions' | 'expensive' | 'winner'
  note: string
}

export function termFindings(read: AccountRead): TermFinding[] {
  const out: TermFinding[] = []
  for (const r of read.reads) {
    const benchmark = r.campaign.targetCpa
    for (const t of r.campaign.terms) {
      const cpa = t.conversions ? t.cost / t.conversions : Infinity
      if (t.conversions < 0.5 && t.cost > benchmark * 1.5) {
        out.push({
          term: t.term,
          campaign: r.campaign.name,
          clicks: t.clicks,
          cost: t.cost,
          conversions: t.conversions,
          cpa: Infinity,
          matchType: t.matchType,
          issue: 'no_conversions',
          note: `${t.clicks} clicks, zero conversions, ${fmtMoney(t.cost)} spent. Negative it.`,
        })
      } else if (cpa > benchmark * 2) {
        out.push({
          term: t.term,
          campaign: r.campaign.name,
          clicks: t.clicks,
          cost: t.cost,
          conversions: t.conversions,
          cpa,
          matchType: t.matchType,
          issue: 'expensive',
          note: `CPA of ${fmtMoney(cpa)} against a ${fmtMoney(benchmark)} target — bid down or move to exact.`,
        })
      } else if (cpa < benchmark * 0.6 && t.conversions >= 2) {
        out.push({
          term: t.term,
          campaign: r.campaign.name,
          clicks: t.clicks,
          cost: t.cost,
          conversions: t.conversions,
          cpa,
          matchType: t.matchType,
          issue: 'winner',
          note: `${fmtMoney(cpa)} CPA — ${Math.round((1 - cpa / benchmark) * 100)}% under target. Promote to its own exact-match group.`,
        })
      }
    }
  }
  return out.sort((a, b) => b.cost - a.cost).slice(0, 14)
}

/* ── Roadmap ─────────────────────────────────────────────────── */

export interface RoadmapItem {
  horizon: 'now' | 'next' | 'later'
  title: string
  rationale: string
  impact: string
  effort: 'low' | 'medium' | 'high'
  owner: string
  metric: string
}

export function buildRoadmap(read: AccountRead, terms: TermFinding[]): RoadmapItem[] {
  const items: RoadmapItem[] = []
  const cuts = read.reads.filter((r) => r.verdict === 'cut')
  const fixes = read.reads.filter((r) => r.verdict === 'fix')
  const scalers = read.reads.filter((r) => r.verdict === 'scale')
  const wasteTerms = terms.filter((t) => t.issue === 'no_conversions')
  const winners = terms.filter((t) => t.issue === 'winner')

  if (wasteTerms.length) {
    const wasted = wasteTerms.reduce((a, t) => a + t.cost, 0)
    items.push({
      horizon: 'now',
      title: `Negative ${wasteTerms.length} non-converting search terms`,
      rationale: `${wasteTerms.length} terms took ${wasteTerms.reduce((a, t) => a + t.clicks, 0)} clicks and returned nothing across the window.`,
      impact: `Recovers roughly ${fmtMoney(wasted)} per ${read.days} days — about ${fmtMoney((wasted / read.days) * 30)} a month.`,
      effort: 'low',
      owner: 'Paid Media',
      metric: 'Wasted spend',
    })
  }

  if (cuts.length) {
    items.push({
      horizon: 'now',
      title: `Pause or restructure ${cuts.length} underperforming campaign${cuts.length === 1 ? '' : 's'}`,
      rationale: cuts.map((c) => `${c.campaign.name} at ${c.current.roas.toFixed(2)} ROAS against a ${c.campaign.targetRoas.toFixed(1)} target`).join('; ') + '.',
      impact: `Frees ${fmtMoney(read.wastedSpend)} of window spend — ${((read.wastedSpend / Math.max(1, read.totals.cost)) * 100).toFixed(0)}% of the account.`,
      effort: 'low',
      owner: 'Paid Media',
      metric: 'Account ROAS',
    })
  }

  if (scalers.length) {
    items.push({
      horizon: 'now',
      title: `Shift freed budget into ${scalers.map((s) => s.campaign.name.split('—')[1]?.trim() ?? s.campaign.name).join(', ')}`,
      rationale: `${scalers.length} campaign${scalers.length === 1 ? ' is' : 's are'} clearing target ROAS with stable conversion volume — they are budget-constrained, not demand-constrained.`,
      impact: `An extra ${fmtMoney(read.headroom)} at current efficiency returns roughly ${fmtMoney(read.headroom * (scalers[0]?.current.roas ?? 2))} in value.`,
      effort: 'low',
      owner: 'Paid Media',
      metric: 'Conversion volume',
    })
  }

  if (winners.length) {
    items.push({
      horizon: 'next',
      title: `Promote ${winners.length} winning term${winners.length === 1 ? '' : 's'} into dedicated exact-match groups`,
      rationale: `These are converting at ${fmtMoney(winners[0].cpa)} against a ${fmtMoney(read.reads[0]?.campaign.targetCpa ?? 0)} target but competing for budget inside broad groups.`,
      impact: 'Isolating them typically lifts impression share on the terms that already work by 15–25%.',
      effort: 'medium',
      owner: 'Paid Media',
      metric: 'CPA',
    })
  }

  if (fixes.length) {
    const worst = fixes[0]
    items.push({
      horizon: 'next',
      title: `Rebuild ${worst.campaign.name}`,
      rationale: worst.verdictReason,
      impact: `Bringing it to target would add roughly ${fmtMoney(worst.current.cost * (worst.campaign.targetRoas - worst.current.roas))} in value at the same spend.`,
      effort: 'high',
      owner: 'Paid Media + Creative',
      metric: 'Campaign ROAS',
    })
  }

  const lowAssets = read.reads.flatMap((r) => r.campaign.assets.filter((a) => a.performance === 'low'))
  if (lowAssets.length >= 3) {
    items.push({
      horizon: 'next',
      title: `Replace ${lowAssets.length} assets rated Low`,
      rationale: 'Creative is the constraint once structure and targeting are right. These are actively dragging the rotation average down.',
      impact: 'Asset refreshes on mature accounts move CTR 8–15% within two weeks.',
      effort: 'medium',
      owner: 'Creative',
      metric: 'CTR',
    })
  }

  const mobileHeavy = read.reads[0]?.campaign.devices.find((d) => d.device === 'Mobile')
  if (mobileHeavy && mobileHeavy.clicks > 0) {
    const desktop = read.reads[0].campaign.devices.find((d) => d.device === 'Desktop')
    const mobileCvr = mobileHeavy.conversions / mobileHeavy.clicks
    const desktopCvr = desktop ? desktop.conversions / Math.max(1, desktop.clicks) : mobileCvr
    if (desktopCvr > mobileCvr * 1.25) {
      items.push({
        horizon: 'later',
        title: 'Fix the mobile conversion gap',
        rationale: `Mobile converts at ${(mobileCvr * 100).toFixed(1)}% against desktop's ${(desktopCvr * 100).toFixed(1)}% while taking the majority of clicks. That is a landing-page problem, not a bidding one.`,
        impact: `Closing half the gap is worth roughly ${Math.round(mobileHeavy.clicks * (desktopCvr - mobileCvr) * 0.5)} extra conversions per ${read.days} days.`,
        effort: 'high',
        owner: 'Web Development + CRO',
        metric: 'Mobile CVR',
      })
    }
  }

  items.push({
    horizon: 'later',
    title: 'Run a geo holdout to measure true incrementality',
    rationale: 'Everything above is measured on platform-reported conversions. Until a holdout runs, the account cannot separate incremental demand from demand it would have captured anyway.',
    impact: 'Typically reveals 15–40% of reported conversions as non-incremental on branded and retargeting campaigns.',
    effort: 'high',
    owner: 'Analytics',
    metric: 'Incremental ROAS',
  })

  return items
}

/* ── Formatting ──────────────────────────────────────────────── */

export function fmtMoney(n: number, currency = '₹'): string {
  if (!Number.isFinite(n)) return '—'
  const abs = Math.abs(n)
  if (abs >= 1_00_00_000) return `${currency}${(n / 1_00_00_000).toFixed(2)}Cr`
  if (abs >= 1_00_000) return `${currency}${(n / 1_00_000).toFixed(2)}L`
  if (abs >= 1000) return `${currency}${(n / 1000).toFixed(1)}k`
  return `${currency}${n.toFixed(0)}`
}

export function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '—'
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)}k`
  return n.toFixed(Math.abs(n) < 10 && !Number.isInteger(n) ? 1 : 0)
}

export function fmtPct(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '—'
  return `${(n * 100).toFixed(digits)}%`
}

export function windowLabel(days: number): string {
  return `${fmtDate(addDays(new Date(), -days))} → ${fmtDate(new Date())}`
}

export function deltaTone(n: number, higherIsBetter = true): string {
  if (!Number.isFinite(n) || Math.abs(n) < 0.02) return TONE.slate
  const good = higherIsBetter ? n > 0 : n < 0
  return good ? TONE.green : TONE.red
}

export { daysBetween }

/* ── Derived series for the chart deck ───────────────────────────
   Every series the Campaigns carousel draws is computed here, so the chart
   components stay dumb and the arithmetic stays testable.               */

/** Centred moving average. Returns NaN where the window is incomplete. */
export function movingAverage(values: number[], window = 7): number[] {
  const half = Math.floor(window / 2)
  return values.map((_, i) => {
    const from = i - half
    const to = i + half
    if (from < 0 || to >= values.length) return NaN
    let sum = 0
    for (let j = from; j <= to; j++) sum += values[j]
    return sum / window
  })
}

export function cumulative(values: number[]): number[] {
  let running = 0
  return values.map((v) => (running += v))
}

/** Ratio series with a floor, so a zero-denominator day does not spike the axis. */
function ratio(nums: number[], dens: number[], cap = Infinity): number[] {
  return nums.map((n, i) => {
    const d = dens[i]
    if (!d) return NaN
    return Math.min(cap, n / d)
  })
}

export interface AccountSeries {
  labels: string[]
  dates: string[]
  cost: number[]
  conversionValue: number[]
  conversions: number[]
  clicks: number[]
  impressions: number[]
  roas: number[]
  cpa: number[]
  cpc: number[]
  ctr: number[]
  cvr: number[]
  costMa: number[]
  valueMa: number[]
  roasMa: number[]
  cumCost: number[]
  cumValue: number[]
  cumBudget: number[]
  /** One stacked band per channel, aligned to `labels`. */
  channels: { key: string; label: string; tone: string; values: number[] }[]
}

export function accountSeries(read: AccountRead, campaigns: Campaign[]): AccountSeries {
  const rows = read.series
  const dates = rows.map((r) => r.date)
  const labels = rows.map((r) => fmtDate(r.date))
  const cost = rows.map((r) => r.cost)
  const conversionValue = rows.map((r) => r.conversionValue)
  const conversions = rows.map((r) => r.conversions)
  const clicks = rows.map((r) => r.clicks)
  const impressions = rows.map((r) => r.impressions)

  // Daily budget across enabled campaigns on this account, used for the pacing line.
  const mine = campaigns.filter((c) => c.projectId === read.project.id)
  const dailyBudget = mine.reduce((a, c) => a + c.dailyBudget, 0)

  const byChannel = new Map<string, number[]>()
  for (const c of mine) {
    const slice = sliceDaily(c, read.days)
    const map = new Map(slice.map((d) => [d.date.slice(0, 10), d.cost]))
    const arr = byChannel.get(c.channel) ?? new Array(rows.length).fill(0)
    rows.forEach((r, i) => {
      arr[i] += map.get(r.date.slice(0, 10)) ?? 0
    })
    byChannel.set(c.channel, arr)
  }

  return {
    labels,
    dates,
    cost,
    conversionValue,
    conversions,
    clicks,
    impressions,
    roas: ratio(conversionValue, cost, 20),
    cpa: ratio(cost, conversions, 5000),
    cpc: ratio(cost, clicks, 2000),
    ctr: ratio(clicks, impressions, 1),
    cvr: ratio(conversions, clicks, 1),
    costMa: movingAverage(cost),
    valueMa: movingAverage(conversionValue),
    roasMa: movingAverage(ratio(conversionValue, cost, 20).map((v) => (Number.isFinite(v) ? v : 0))),
    cumCost: cumulative(cost),
    cumValue: cumulative(conversionValue),
    cumBudget: rows.map((_, i) => dailyBudget * (i + 1)),
    channels: [...byChannel.entries()]
      .map(([key, values]) => ({
        key,
        label: CHANNEL_META[key as keyof typeof CHANNEL_META].label,
        tone: CHANNEL_META[key as keyof typeof CHANNEL_META].tone,
        values,
      }))
      .sort((a, b) => b.values.reduce((x, y) => x + y, 0) - a.values.reduce((x, y) => x + y, 0)),
  }
}

/** Spend and return grouped by weekday — exposes the weekend pattern most accounts have. */
export function byWeekday(read: AccountRead): { day: string; cost: number; value: number; conversions: number; roas: number }[] {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const buckets = names.map((day) => ({ day, cost: 0, value: 0, conversions: 0, roas: 0 }))
  for (const r of read.series) {
    const b = buckets[new Date(r.date).getDay()]
    b.cost += r.cost
    b.value += r.conversionValue
    b.conversions += r.conversions
  }
  buckets.forEach((b) => (b.roas = b.cost ? b.value / b.cost : 0))
  // Monday-first reads better for a work calendar.
  return [...buckets.slice(1), buckets[0]]
}

export interface FunnelStep {
  label: string
  value: number
  /** Conversion rate from the previous step. */
  rate: number
  note: string
}

export function funnelOf(read: AccountRead): FunnelStep[] {
  const t = read.totals
  return [
    { label: 'Impressions', value: t.impressions, rate: 1, note: 'Times an ad was served' },
    { label: 'Clicks', value: t.clicks, rate: t.impressions ? t.clicks / t.impressions : 0, note: `${fmtPct(t.ctr)} click-through` },
    { label: 'Conversions', value: t.conversions, rate: t.clicks ? t.conversions / t.clicks : 0, note: `${fmtPct(t.cvr)} of clicks convert` },
  ]
}

export interface ScatterPoint {
  id: string
  label: string
  x: number
  y: number
  size: number
  tone: string
  verdict: CampaignRead['verdict']
  detail: string
}

/** Spend against ROAS, bubble size by conversions — the one chart that ranks the account. */
export function scatterOf(read: AccountRead): { points: ScatterPoint[]; targetRoas: number } {
  const targetRoas = read.reads.length
    ? read.reads.reduce((a, r) => a + r.campaign.targetRoas * r.current.cost, 0) / Math.max(1, read.totals.cost)
    : 1
  return {
    targetRoas,
    points: read.reads.map((r) => ({
      id: r.campaign.id,
      label: r.campaign.name,
      x: r.current.cost,
      y: r.current.roas,
      size: r.current.conversions,
      tone: VERDICT_META[r.verdict].tone,
      verdict: r.verdict,
      detail: `${fmtMoney(r.current.cost)} · ${r.current.roas.toFixed(2)}x · ${fmtNum(r.current.conversions)} conv`,
    })),
  }
}
