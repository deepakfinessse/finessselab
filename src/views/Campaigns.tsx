import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Copy, Download, Plug } from 'lucide-react'
import clsx from 'clsx'

import { useStore } from '@/lib/store'
import {
  VERDICT_META,
  WINDOWS,
  accountSeries,
  adsConnected,
  buildRoadmap,
  byWeekday,
  deltaTone,
  fmtMoney,
  fmtNum,
  fmtPct,
  funnelOf,
  readAccount,
  scatterOf,
  termFindings,
  windowLabel,
  type AccountRead,
  type AccountSeries,
  type RoadmapItem,
  type WindowKey,
} from '@/lib/ads'
import { CHANNEL_META, TONE } from '@/lib/types'
import { fmtDate } from '@/lib/date'
import { CategoryBars, ChartCarousel, Funnel, Scatter, TimeChart, type Slide } from '@/components/charts'
import { Card, CardHead, Delta, Meter, Ring, Segmented, Tag, spring } from '@/components/ui'

const PAGES = [
  { key: '1', label: 'Executive summary' },
  { key: '2', label: 'Campaign performance' },
  { key: '3', label: 'Audience & creative' },
  { key: '4', label: 'Efficiency & waste' },
  { key: '5', label: 'Roadmap' },
] as const

type PageKey = (typeof PAGES)[number]['key']

const money = (n: number) => fmtMoney(n)
const num = (n: number) => fmtNum(n)
const pct = (n: number) => fmtPct(n, 2)
const mult = (n: number) => `${n.toFixed(2)}x`

export function Campaigns() {
  const projects = useStore((s) => s.projects)
  const campaigns = useStore((s) => s.campaigns)
  const toast = useStore((s) => s.toast)

  const [projectId, setProjectId] = useState(projects[0]?.id ?? '')
  const [windowKey, setWindowKey] = useState<WindowKey>('30')
  const [page, setPage] = useState<PageKey>('1')

  const project = projects.find((p) => p.id === projectId) ?? projects[0]
  const days = WINDOWS.find((w) => w.key === windowKey)!.days

  const read = useMemo(() => (project ? readAccount(project, campaigns, days) : null), [project, campaigns, days])
  const series = useMemo(() => (read ? accountSeries(read, campaigns) : null), [read, campaigns])
  const terms = useMemo(() => (read ? termFindings(read) : []), [read])
  const roadmap = useMemo(() => (read && terms ? buildRoadmap(read, terms) : []), [read, terms])

  if (!project || !read || !series) {
    return <Card className="p-10 text-center text-[13px] text-[var(--text-3)]">No projects with a linked Ads account.</Card>
  }

  const pageIndex = PAGES.findIndex((p) => p.key === page)

  function exportReport() {
    if (!read) return
    const lines = [
      `${project.client} — Google Ads performance report`,
      `${windowLabel(days)} · account ${project.adsAccountId ?? '—'} · prepared ${fmtDate(new Date())}`,
      '',
      'HEADLINE',
      `  Spend            ${fmtMoney(read.totals.cost)} (${read.delta.cost >= 0 ? '+' : ''}${fmtPct(read.delta.cost, 0)} vs previous ${days} days)`,
      `  Conversions      ${fmtNum(read.totals.conversions)} (${read.delta.conversions >= 0 ? '+' : ''}${fmtPct(read.delta.conversions, 0)})`,
      `  ROAS             ${read.totals.roas.toFixed(2)}x`,
      `  CPA              ${fmtMoney(read.totals.cpa)}`,
      `  Wasted spend     ${fmtMoney(read.wastedSpend)}`,
      '',
      'CAMPAIGNS',
      ...read.reads.map(
        (r) =>
          `  [${VERDICT_META[r.verdict].label.toUpperCase().padEnd(5)}] ${r.campaign.name.padEnd(34)} ${fmtMoney(r.current.cost).padStart(8)}  ROAS ${r.current.roas.toFixed(2)}  CPA ${fmtMoney(r.current.cpa)}`,
      ),
      '',
      'ROADMAP',
      ...roadmap.map((r) => `  [${r.horizon.toUpperCase()}] ${r.title}\n      Why: ${r.rationale}\n      Impact: ${r.impact}`),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${project.client.toLowerCase().replace(/\s+/g, '-')}-ads-report.txt`
    a.click()
    URL.revokeObjectURL(url)
    toast('Report exported', 'ok')
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-2">
            <h1 className="display text-[26px] text-bone md:text-[34px]">Campaigns</h1>
            <Tag tone={adsConnected() ? TONE.green : undefined}>{adsConnected() ? 'Ads connected' : 'Seeded account'}</Tag>
          </div>
          <p className="text-[12.5px] text-[var(--text-3)]">
            {project.client} · account {project.adsAccountId ?? '—'} · {windowLabel(days)}
          </p>
        </div>
        <button className="btn-ghost" onClick={exportReport}>
          <Download size={12} /> Export
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="field w-auto appearance-none pr-8">
          {projects.map((p) => (
            <option key={p.id} value={p.id} className="bg-ink-850">
              {p.client}
            </option>
          ))}
        </select>
        <Segmented id="adswindow" size="sm" value={windowKey} onChange={(v) => setWindowKey(v)} options={WINDOWS.map((w) => ({ value: w.key, label: w.label }))} />
      </div>

      <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-full border border-white/[0.06] bg-black/25 p-1">
        {PAGES.map((p, i) => (
          <button
            key={p.key}
            onClick={() => setPage(p.key)}
            className={clsx(
              'relative shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-[11.5px] transition-colors',
              page === p.key ? 'text-ink-950' : 'text-[var(--text-3)] hover:text-bone',
            )}
          >
            {page === p.key && <motion.span layoutId="adspage" className="absolute inset-0 rounded-full bg-bone" transition={spring} />}
            <span className="relative">
              <span className="numeral mr-1.5 opacity-50">{i + 1}</span>
              {p.label}
            </span>
          </button>
        ))}
      </div>

      <motion.div key={page} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}>
        {page === '1' && <PageSummary read={read} series={series} />}
        {page === '2' && <PagePerformance read={read} />}
        {page === '3' && <PageAudience read={read} />}
        {page === '4' && <PageEfficiency read={read} terms={terms} />}
        {page === '5' && <PageRoadmap read={read} roadmap={roadmap} />}
      </motion.div>

      <div className="flex items-center gap-3 pt-2">
        <button className="btn-ghost btn-sm" disabled={pageIndex === 0} onClick={() => setPage(PAGES[Math.max(0, pageIndex - 1)].key)}>
          <ArrowLeft size={12} /> Previous
        </button>
        <span className="label mx-auto">
          Page {pageIndex + 1} of {PAGES.length} — {PAGES[pageIndex].label}
        </span>
        <button className="btn-ghost btn-sm" disabled={pageIndex === PAGES.length - 1} onClick={() => setPage(PAGES[Math.min(PAGES.length - 1, pageIndex + 1)].key)}>
          Next <ArrowRight size={12} />
        </button>
      </div>
    </div>
  )
}

/* ── Page 1 — headline + the chart deck ──────────────────────── */

function PageSummary({ read, series: s }: { read: AccountRead; series: AccountSeries }) {
  const t = read.totals
  const deck = useChartDeck(read, s)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Spend" value={fmtMoney(t.cost)} delta={read.delta.cost} higherIsBetter={false} sub={`${fmtMoney(t.cost / read.days)} per day`} />
        <MetricCard label="Conversions" value={fmtNum(t.conversions)} delta={read.delta.conversions} sub={`${fmtPct(t.cvr)} conversion rate`} />
        <MetricCard label="ROAS" value={`${t.roas.toFixed(2)}x`} delta={read.delta.roas} sub={`${fmtMoney(t.conversionValue)} returned`} />
        <MetricCard label="CPA" value={fmtMoney(t.cpa)} delta={read.delta.cpa} higherIsBetter={false} sub={`${fmtMoney(t.cpc)} per click`} />
      </div>

      <ChartCarousel slides={deck} storageKey={`${read.project.id}-${read.days}`} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHead title="Where the money goes" hint="By channel, this window" />
          <div className="space-y-3.5 px-5 pb-5">
            {read.byChannel.map((c, i) => (
              <div key={c.channel}>
                <div className="mb-1.5 flex items-baseline gap-2">
                  <span className="h-[5px] w-[5px] rounded-full" style={{ background: c.tone }} />
                  <span className="text-[12px] text-[var(--text-2)]">{c.label}</span>
                  <span className="numeral ml-auto text-[11.5px] text-bone">{fmtMoney(c.cost)}</span>
                  <span className="numeral w-14 text-right text-[11px]" style={{ color: c.roas >= 3 ? TONE.green : c.roas >= 1.5 ? TONE.yellow : TONE.red }}>
                    {c.roas.toFixed(1)}x
                  </span>
                </div>
                <Meter value={c.cost / Math.max(1, read.totals.cost)} tone={c.tone} delay={i * 0.05} />
              </div>
            ))}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHead title="The read" hint="Written from the numbers on this page" />
          <div className="space-y-3 px-5 pb-5 text-[12.5px] leading-relaxed text-[var(--text-2)]">
            <p>
              The account spent <strong className="text-bone">{fmtMoney(t.cost)}</strong> over {read.days} days and returned{' '}
              <strong className="text-bone">{fmtMoney(t.conversionValue)}</strong> — a blended ROAS of {t.roas.toFixed(2)}x on {fmtNum(t.conversions)} conversions.
              Spend is {read.delta.cost >= 0 ? 'up' : 'down'} {fmtPct(Math.abs(read.delta.cost), 0)} against the previous {read.days} days while conversions moved{' '}
              {read.delta.conversions >= 0 ? 'up' : 'down'} {fmtPct(Math.abs(read.delta.conversions), 0)}.
            </p>
            {read.wastedSpend > 0 && (
              <p>
                <strong className="text-bone">{fmtMoney(read.wastedSpend)}</strong> of that sits in {read.reads.filter((r) => r.verdict === 'cut').length} campaign
                {read.reads.filter((r) => r.verdict === 'cut').length === 1 ? '' : 's'} returning less than half their target — {fmtPct(read.wastedSpend / Math.max(1, t.cost), 0)} of
                the account earning nothing.
              </p>
            )}
            {read.reads.some((r) => r.verdict === 'scale') && (
              <p>
                {read.reads
                  .filter((r) => r.verdict === 'scale')
                  .map((b) => b.campaign.name)
                  .join(' and ')}{' '}
                {read.reads.filter((r) => r.verdict === 'scale').length === 1 ? 'is' : 'are'} clearing target with volume holding — budget-constrained rather than
                demand-constrained. Roughly <strong className="text-bone">{fmtMoney(read.headroom)}</strong> could move there at today's efficiency.
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}

/**
 * The deck. Ten charts, each with its own stat header and a written read, so the carousel is
 * a report you page through rather than a gallery of shapes.
 */
function useChartDeck(read: AccountRead, s: AccountSeries): Slide[] {
  return useMemo(() => {
    const t = read.totals
    const weekday = byWeekday(read)
    const funnel = funnelOf(read)
    const scatter = scatterOf(read)

    const finite = (arr: number[]) => arr.filter((v) => Number.isFinite(v))
    const avg = (arr: number[]) => (finite(arr).length ? finite(arr).reduce((a, b) => a + b, 0) / finite(arr).length : 0)
    const peak = (arr: number[]) => {
      const f = finite(arr)
      return f.length ? Math.max(...f) : 0
    }
    const trough = (arr: number[]) => {
      const f = finite(arr)
      return f.length ? Math.min(...f) : 0
    }

    const bestDay = [...weekday].sort((a, b) => b.roas - a.roas)[0]
    const worstDay = [...weekday].sort((a, b) => a.roas - b.roas)[0]
    const bestRoasIdx = s.roas.reduce((best, v, i) => (Number.isFinite(v) && v > (s.roas[best] ?? -1) ? i : best), 0)
    const worstRoasIdx = s.roas.reduce((worst, v, i) => (Number.isFinite(v) && v < (s.roas[worst] ?? Infinity) ? i : worst), 0)
    const pacingEnd = s.cumCost[s.cumCost.length - 1] / Math.max(1, s.cumBudget[s.cumBudget.length - 1])
    const breakEven = 1

    return [
      {
        id: 'spend-return',
        title: 'Spend against return, daily',
        hint: 'Money out vs money back, with a 7-day average through the noise',
        stats: [
          { label: 'Total spend', value: fmtMoney(t.cost) },
          { label: 'Total return', value: fmtMoney(t.conversionValue), tone: TONE.green },
          { label: 'Net', value: fmtMoney(t.conversionValue - t.cost), tone: t.conversionValue >= t.cost ? TONE.green : TONE.red },
          { label: 'Best day', value: fmtMoney(peak(s.conversionValue)) },
        ],
        render: () => (
          <TimeChart
            labels={s.labels}
            height={280}
            leftFormat={money}
            leftLabel="currency per day"
            series={[
              { key: 'cost', label: 'Spend', tone: 'rgba(255,255,255,0.72)', values: s.cost, kind: 'area', format: money },
              { key: 'value', label: 'Conversion value', tone: TONE.green, values: s.conversionValue, kind: 'line', format: money },
              { key: 'costMa', label: 'Spend · 7-day avg', tone: 'rgba(255,255,255,0.6)', values: s.costMa, kind: 'dashed', format: money },
              { key: 'valueMa', label: 'Return · 7-day avg', tone: TONE.green, values: s.valueMa, kind: 'dashed', format: money },
            ]}
            footnote="Hover anywhere on the plot for that day's exact figures. Click a legend entry to drop a series."
          />
        ),
        read: (
          <>
            <p>
              Daily spend averaged <strong className="text-bone">{fmtMoney(avg(s.cost))}</strong> and daily return{' '}
              <strong className="text-bone">{fmtMoney(avg(s.conversionValue))}</strong>. Return sat above spend on{' '}
              {s.conversionValue.filter((v, i) => v > s.cost[i]).length} of {s.labels.length} days.
            </p>
            <p>
              The gap between the two dashed averages is the real signal — the raw lines cross constantly because
              conversions land in clusters, not evenly. Where the averages diverge is where something structural changed.
            </p>
          </>
        ),
      },
      {
        id: 'roas',
        title: 'ROAS trend',
        hint: 'Return per unit of spend, against break-even and the blended target',
        stats: [
          { label: 'Blended ROAS', value: mult(t.roas), tone: t.roas >= scatter.targetRoas ? TONE.green : TONE.yellow },
          { label: 'Target', value: mult(scatter.targetRoas) },
          { label: 'Best day', value: `${mult(s.roas[bestRoasIdx] ?? 0)} · ${s.labels[bestRoasIdx]}`, tone: TONE.green },
          { label: 'Worst day', value: `${mult(s.roas[worstRoasIdx] ?? 0)} · ${s.labels[worstRoasIdx]}`, tone: TONE.red },
        ],
        render: () => (
          <TimeChart
            labels={s.labels}
            height={280}
            leftFormat={mult}
            rightFormat={money}
            leftLabel="ROAS"
            rightLabel="spend"
            markers={[
              { value: breakEven, label: 'break-even 1.00x', tone: `color-mix(in srgb, ${TONE.red} 60%, transparent)` },
              { value: scatter.targetRoas, label: `target ${mult(scatter.targetRoas)}`, tone: 'rgba(255,255,255,0.35)' },
            ]}
            series={[
              { key: 'spend', label: 'Spend', tone: 'rgba(255,255,255,0.2)', values: s.cost, kind: 'bar', axis: 'right', format: money },
              { key: 'roas', label: 'ROAS', tone: TONE.green, values: s.roas, kind: 'line', format: mult },
              { key: 'roasMa', label: 'ROAS · 7-day avg', tone: TONE.blue, values: s.roasMa, kind: 'dashed', format: mult },
            ]}
            footnote="Bars are daily spend on the right axis — a ROAS spike on a tiny spend day is noise, not a win."
          />
        ),
        read: (
          <>
            <p>
              ROAS cleared its blended target of {mult(scatter.targetRoas)} on{' '}
              <strong className="text-bone">{s.roas.filter((v) => Number.isFinite(v) && v >= scatter.targetRoas).length}</strong> of {s.labels.length} days, and fell
              below break-even on {s.roas.filter((v) => Number.isFinite(v) && v < 1).length}.
            </p>
            <p>
              Read the blue average, not the green line. A single day swinging between {mult(trough(s.roas))} and{' '}
              {mult(peak(s.roas))} is conversion lag, not performance — attribution posts back days after the click.
            </p>
          </>
        ),
      },
      {
        id: 'efficiency',
        title: 'Cost efficiency — CPA and CPC',
        hint: 'What a conversion costs, and what a click costs to get there',
        stats: [
          { label: 'Blended CPA', value: fmtMoney(t.cpa) },
          { label: 'Avg CPC', value: fmtMoney(t.cpc) },
          { label: 'CPA change', value: `${read.delta.cpa >= 0 ? '+' : ''}${fmtPct(read.delta.cpa, 0)}`, tone: deltaTone(read.delta.cpa, false) },
          { label: 'Clicks per conversion', value: t.conversions ? (t.clicks / t.conversions).toFixed(1) : '—' },
        ],
        render: () => (
          <TimeChart
            labels={s.labels}
            height={280}
            leftFormat={money}
            rightFormat={money}
            leftLabel="CPA"
            rightLabel="CPC"
            markers={[{ value: t.cpa, label: `window CPA ${fmtMoney(t.cpa)}`, tone: 'rgba(255,255,255,0.3)' }]}
            series={[
              { key: 'cpa', label: 'Cost per conversion', tone: TONE.orange, values: s.cpa, kind: 'line', format: money },
              { key: 'cpc', label: 'Cost per click', tone: TONE.blue, values: s.cpc, kind: 'line', axis: 'right', format: money },
            ]}
            footnote="Two axes: CPA on the left, CPC on the right. They are an order of magnitude apart, so a shared axis would flatten one of them."
          />
        ),
        read: (
          <>
            <p>
              CPA averaged <strong className="text-bone">{fmtMoney(avg(s.cpa))}</strong> against a window blended figure of {fmtMoney(t.cpa)}, ranging from{' '}
              {fmtMoney(trough(s.cpa))} to {fmtMoney(peak(s.cpa))}.
            </p>
            <p>
              When CPC is flat and CPA rises, the auction has not changed — the landing page or the offer has. When both
              rise together, it is competition, and the response is bidding, not creative.
            </p>
          </>
        ),
      },
      {
        id: 'volume',
        title: 'Volume — impressions, clicks, conversions',
        hint: 'The three stages of the account at daily resolution',
        stats: [
          { label: 'Impressions', value: fmtNum(t.impressions) },
          { label: 'Clicks', value: fmtNum(t.clicks) },
          { label: 'Conversions', value: fmtNum(t.conversions) },
          { label: 'Impressions per conversion', value: t.conversions ? fmtNum(t.impressions / t.conversions) : '—' },
        ],
        render: () => (
          <TimeChart
            labels={s.labels}
            height={280}
            leftFormat={num}
            rightFormat={num}
            leftLabel="clicks & conversions"
            rightLabel="impressions"
            series={[
              { key: 'impr', label: 'Impressions', tone: 'rgba(255,255,255,0.42)', values: s.impressions, kind: 'area', axis: 'right', format: num },
              { key: 'clicks', label: 'Clicks', tone: TONE.blue, values: s.clicks, kind: 'line', format: num },
              { key: 'conv', label: 'Conversions', tone: TONE.green, values: s.conversions, kind: 'bar', format: (n) => n.toFixed(1) },
            ]}
            footnote="Impressions sit on the right axis because they are roughly two orders of magnitude larger than clicks."
          />
        ),
        read: (
          <>
            <p>
              It took <strong className="text-bone">{fmtNum(t.impressions / Math.max(1, t.clicks))}</strong> impressions to earn a click and{' '}
              <strong className="text-bone">{(t.clicks / Math.max(0.1, t.conversions)).toFixed(1)}</strong> clicks to earn a conversion across the window.
            </p>
            <p>
              Impressions moving without clicks following means reach is being bought that the creative cannot convert —
              the fix is upstream of bidding.
            </p>
          </>
        ),
      },
      {
        id: 'rates',
        title: 'Rates — click-through and conversion',
        hint: 'The two percentages that decide whether volume is worth buying',
        stats: [
          { label: 'CTR', value: fmtPct(t.ctr), tone: TONE.blue },
          { label: 'CVR', value: fmtPct(t.cvr), tone: TONE.green },
          { label: 'CTR change', value: `${read.delta.ctr >= 0 ? '+' : ''}${fmtPct(read.delta.ctr, 0)}`, tone: deltaTone(read.delta.ctr) },
          { label: 'CVR change', value: `${read.delta.cvr >= 0 ? '+' : ''}${fmtPct(read.delta.cvr, 0)}`, tone: deltaTone(read.delta.cvr) },
        ],
        render: () => (
          <TimeChart
            labels={s.labels}
            height={280}
            leftFormat={(n) => `${(n * 100).toFixed(1)}%`}
            leftLabel="rate"
            markers={[
              { value: t.ctr, label: `window CTR ${fmtPct(t.ctr)}`, tone: `color-mix(in srgb, ${TONE.blue} 55%, transparent)` },
              { value: t.cvr, label: `window CVR ${fmtPct(t.cvr)}`, tone: `color-mix(in srgb, ${TONE.green} 55%, transparent)` },
            ]}
            series={[
              { key: 'ctr', label: 'Click-through rate', tone: TONE.blue, values: s.ctr, kind: 'line', format: pct },
              { key: 'cvr', label: 'Conversion rate', tone: TONE.green, values: s.cvr, kind: 'line', format: pct },
            ]}
            footnote="Both on one axis on purpose — the distance between them is the shape of the funnel."
          />
        ),
        read: (
          <>
            <p>
              CTR held at <strong className="text-bone">{fmtPct(avg(s.ctr))}</strong> and CVR at{' '}
              <strong className="text-bone">{fmtPct(avg(s.cvr))}</strong> on average.
            </p>
            <p>
              CTR is an ad problem and CVR is a page problem. They move independently, which is why they belong on the
              same chart: whichever one is drifting tells you which team to talk to.
            </p>
          </>
        ),
      },
      {
        id: 'pacing',
        title: 'Cumulative spend against budget',
        hint: 'Whether the account is pacing to plan, and when the return caught up',
        stats: [
          { label: 'Spent to date', value: fmtMoney(s.cumCost[s.cumCost.length - 1] ?? 0) },
          { label: 'Budgeted to date', value: fmtMoney(s.cumBudget[s.cumBudget.length - 1] ?? 0) },
          {
            label: 'Pacing',
            value: `${(pacingEnd * 100).toFixed(0)}%`,
            tone: Math.abs(pacingEnd - 1) < 0.1 ? TONE.green : pacingEnd > 1 ? TONE.red : TONE.yellow,
          },
          { label: 'Cumulative return', value: fmtMoney(s.cumValue[s.cumValue.length - 1] ?? 0), tone: TONE.green },
        ],
        render: () => (
          <TimeChart
            labels={s.labels}
            height={280}
            leftFormat={money}
            leftLabel="cumulative currency"
            series={[
              { key: 'cumValue', label: 'Cumulative return', tone: TONE.green, values: s.cumValue, kind: 'area', format: money },
              { key: 'cumCost', label: 'Cumulative spend', tone: 'rgba(255,255,255,0.78)', values: s.cumCost, kind: 'line', format: money },
              { key: 'cumBudget', label: 'Budget if paced evenly', tone: TONE.yellow, values: s.cumBudget, kind: 'dashed', format: money },
            ]}
            footnote="The dashed line is what an evenly-paced budget would have spent by each day."
          />
        ),
        read: (
          <>
            <p>
              The account is pacing at <strong className="text-bone">{(pacingEnd * 100).toFixed(0)}%</strong> of an even
              budget — {pacingEnd > 1.05 ? 'ahead of plan, so the month will run out early' : pacingEnd < 0.95 ? 'behind plan, leaving budget unspent' : 'on plan'}.
            </p>
            <p>
              The point where the green area crosses above the spend line is where the window turned profitable
              cumulatively. If it never crosses, the account is buying volume it has not yet earned back.
            </p>
          </>
        ),
      },
      {
        id: 'channels',
        title: 'Channel mix over time',
        hint: 'Stacked daily spend — where budget actually sits day to day',
        stats: read.byChannel.slice(0, 4).map((c) => ({
          label: c.label,
          value: fmtMoney(c.cost),
          tone: c.tone,
        })),
        render: () => (
          <TimeChart
            labels={s.labels}
            height={280}
            leftFormat={money}
            leftLabel="spend per day"
            series={s.channels.map((c) => ({
              key: c.key,
              label: c.label,
              tone: c.tone,
              values: c.values,
              stacked: true,
              format: money,
            }))}
            footnote="Bands stack, so the top edge is total daily spend. Toggle a channel off in the legend to see the rest re-stack."
          />
        ),
        read: (
          <>
            <p>
              {read.byChannel[0]?.label} carries <strong className="text-bone">{fmtPct((read.byChannel[0]?.cost ?? 0) / Math.max(1, t.cost), 0)}</strong> of spend at{' '}
              {read.byChannel[0]?.roas.toFixed(2)}x, against a blended {t.roas.toFixed(2)}x.
            </p>
            <p>
              Concentration is not automatically wrong — but if the largest band is also below blended ROAS, the account
              is heaviest exactly where it is weakest.
            </p>
          </>
        ),
      },
      {
        id: 'weekday',
        title: 'Day-of-week performance',
        hint: 'Spend by weekday with the ROAS each day actually returned',
        stats: [
          { label: 'Strongest day', value: `${bestDay.day} · ${mult(bestDay.roas)}`, tone: TONE.green },
          { label: 'Weakest day', value: `${worstDay.day} · ${mult(worstDay.roas)}`, tone: TONE.red },
          { label: 'Weekend spend', value: fmtMoney(weekday.filter((d) => d.day === 'Sat' || d.day === 'Sun').reduce((a, d) => a + d.cost, 0)) },
          { label: 'Spread', value: `${(bestDay.roas - worstDay.roas).toFixed(2)}x` },
        ],
        render: () => (
          <CategoryBars
            height={250}
            rows={weekday.map((d) => ({
              label: d.day,
              value: d.cost,
              secondary: d.roas,
              tone: d.roas >= t.roas ? TONE.green : TONE.orange,
              note: `${fmtMoney(d.cost)} spent · ${mult(d.roas)} returned · ${fmtNum(d.conversions)} conversions`,
            }))}
            format={money}
            secondaryFormat={mult}
            footnote="Bars are spend; the figure above each bar is the ROAS that spend returned. Green means at or above the blended rate."
          />
        ),
        read: (
          <>
            <p>
              {bestDay.day} returns <strong className="text-bone">{mult(bestDay.roas)}</strong> against {worstDay.day}'s{' '}
              {mult(worstDay.roas)} — a spread of {(bestDay.roas - worstDay.roas).toFixed(2)}x on the same creative and
              the same targeting.
            </p>
            <p>
              A spread above roughly 1.0x is worth an ad schedule bid adjustment. Below that, it is sample noise and
              adjusting will cost more in lost volume than it saves.
            </p>
          </>
        ),
      },
      {
        id: 'funnel',
        title: 'The funnel',
        hint: 'Impressions to clicks to conversions, with the drop-off at each step',
        stats: [
          { label: 'Impressions', value: fmtNum(t.impressions) },
          { label: 'Click-through', value: fmtPct(t.ctr), tone: TONE.blue },
          { label: 'Conversion', value: fmtPct(t.cvr), tone: TONE.green },
          { label: 'End-to-end', value: fmtPct(t.impressions ? t.conversions / t.impressions : 0, 3) },
        ],
        render: () => (
          <Funnel
            steps={funnel}
            format={fmtNum}
            footnote="Bar width is relative to impressions, so the collapse between stages is shown at true scale rather than normalised."
          />
        ),
        read: (
          <>
            <p>
              Of {fmtNum(t.impressions)} impressions, <strong className="text-bone">{fmtNum(t.clicks)}</strong> became clicks and{' '}
              <strong className="text-bone">{fmtNum(t.conversions)}</strong> became conversions — an end-to-end rate of{' '}
              {fmtPct(t.impressions ? t.conversions / t.impressions : 0, 3)}.
            </p>
            <p>
              The larger drop is between impression and click, which is normal. The one worth acting on is the second
              step: every percentage point of CVR recovered is worth {fmtMoney(t.cost / Math.max(1, t.conversions))} per
              conversion at current CPA.
            </p>
          </>
        ),
      },
      {
        id: 'scatter',
        title: 'Spend against ROAS, by campaign',
        hint: 'Bubble size is conversion volume — the one chart that ranks the account',
        stats: [
          { label: 'Above target', value: `${scatter.points.filter((p) => p.y >= scatter.targetRoas).length} campaigns`, tone: TONE.green },
          { label: 'Below target', value: `${scatter.points.filter((p) => p.y < scatter.targetRoas).length} campaigns`, tone: TONE.red },
          { label: 'Wasted', value: fmtMoney(read.wastedSpend), tone: TONE.red },
          { label: 'Headroom', value: fmtMoney(read.headroom), tone: TONE.green },
        ],
        render: () => (
          <Scatter
            points={scatter.points}
            targetY={scatter.targetRoas}
            xFormat={money}
            yFormat={mult}
            xLabel="spend"
            yLabel="ROAS"
            height={300}
            footnote="Hover a bubble for the campaign. The green band is above blended target; the red band is below it."
          />
        ),
        read: (
          <>
            <p>
              The campaigns worth attention are the large bubbles sitting in the red band — high spend, low return. There{' '}
              {scatter.points.filter((p) => p.y < scatter.targetRoas && p.x > read.totals.cost * 0.1).length === 1 ? 'is' : 'are'}{' '}
              <strong className="text-bone">
                {scatter.points.filter((p) => p.y < scatter.targetRoas && p.x > read.totals.cost * 0.1).length}
              </strong>{' '}
              of those, taking more than a tenth of account spend each.
            </p>
            <p>
              Small bubbles high in the green band are the opposite problem: they work and are not being funded. That is
              where the freed budget on page 5 goes.
            </p>
          </>
        ),
      },
    ]
  }, [read, s])
}

function MetricCard({
  label,
  value,
  delta,
  sub,
  higherIsBetter = true,
}: {
  label: string
  value: string
  delta: number
  sub?: string
  higherIsBetter?: boolean
}) {
  return (
    <Card className="p-4">
      <div className="label mb-3">{label}</div>
      <div className="flex items-end justify-between gap-2">
        <span className="numeral text-[26px] text-bone">{value}</span>
        <Delta value={delta} higherIsBetter={higherIsBetter} />
      </div>
      {sub && <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">{sub}</p>}
    </Card>
  )
}

/* ── Page 2 ──────────────────────────────────────────────────── */

function PagePerformance({ read }: { read: AccountRead }) {
  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <CardHead title="Spend and return by campaign" hint="Bars are spend; the figure above each is the ROAS it returned" />
        <div className="px-5 pb-5">
          <CategoryBars
            height={250}
            rows={read.reads.map((r) => ({
              label: r.campaign.name.split('—')[1]?.trim().slice(0, 12) ?? r.campaign.name.slice(0, 12),
              value: r.current.cost,
              secondary: r.current.roas,
              tone: VERDICT_META[r.verdict].tone,
              note: `${r.campaign.name} · ${fmtMoney(r.current.cost)} · ${r.current.roas.toFixed(2)}x vs ${r.campaign.targetRoas.toFixed(1)}x target`,
            }))}
            format={fmtMoney}
            secondaryFormat={(n) => `${n.toFixed(1)}x`}
            footnote="Bar colour is the verdict: green scale, blue hold, yellow fix, red cut."
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHead title="Campaign ledger" hint="Sorted by spend · verdict from target vs actual" />
        <div className="scroll-x overflow-x-auto">
          <table className="w-full min-w-[860px] text-left">
            <thead>
              <tr className="border-b border-white/[0.05]">
                {['Campaign', 'Channel', 'Spend', 'Share', 'Conv.', 'CPA', 'ROAS', 'vs target', 'Pacing', 'Verdict'].map((h) => (
                  <th key={h} className="label px-4 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {read.reads.map((r, i) => (
                <motion.tr
                  key={r.campaign.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.035 }}
                  className="border-b border-white/[0.03] last:border-0 hover:bg-white/[0.02]"
                >
                  <td className="px-4 py-3">
                    <p className="text-[12.5px] text-bone">{r.campaign.name}</p>
                    <p className="label mt-0.5">{r.campaign.status}</p>
                  </td>
                  <td className="px-4 py-3">
                    <Tag tone={CHANNEL_META[r.campaign.channel].tone}>{CHANNEL_META[r.campaign.channel].label}</Tag>
                  </td>
                  <td className="numeral px-4 py-3 text-[12.5px] text-[var(--text-2)]">{fmtMoney(r.current.cost)}</td>
                  <td className="px-4 py-3">
                    <div className="w-14">
                      <Meter value={r.spendShare} tone="rgba(255,255,255,0.6)" delay={i * 0.03} />
                    </div>
                  </td>
                  <td className="numeral px-4 py-3 text-[12.5px] text-[var(--text-2)]">{fmtNum(r.current.conversions)}</td>
                  <td className="numeral px-4 py-3 text-[12.5px] text-[var(--text-2)]">{fmtMoney(r.current.cpa)}</td>
                  <td className="numeral px-4 py-3 text-[12.5px] text-bone">{r.current.roas.toFixed(2)}x</td>
                  <td className="px-4 py-3">
                    <span className="numeral text-[12px]" style={{ color: r.vsTargetRoas >= 1 ? TONE.green : r.vsTargetRoas >= 0.7 ? TONE.yellow : TONE.red }}>
                      {(r.vsTargetRoas * 100).toFixed(0)}%
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="numeral text-[12px]" style={{ color: Math.abs(r.pacing - 1) < 0.15 ? 'var(--text-3)' : TONE.yellow }}>
                      {(r.pacing * 100).toFixed(0)}%
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <Tag tone={VERDICT_META[r.verdict].tone}>{VERDICT_META[r.verdict].label}</Tag>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        {read.reads.map((r, i) => (
          <motion.div key={r.campaign.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, ...spring }}>
            <Card className="h-full p-4">
              <div className="mb-2.5 flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium tracking-[-0.02em] text-bone">{r.campaign.name}</p>
                  <p className="label mt-1">
                    Target {r.campaign.targetRoas.toFixed(1)}x · {fmtMoney(r.campaign.targetCpa)} CPA · {fmtMoney(r.campaign.dailyBudget)}/day
                  </p>
                </div>
                <Ring value={Math.min(1, r.vsTargetRoas)} size={38} tone={VERDICT_META[r.verdict].tone} label={`${Math.round(r.vsTargetRoas * 100)}`} />
              </div>
              <p className="text-[12px] leading-relaxed text-[var(--text-3)]">{r.verdictReason}</p>
              <div className="mt-3 grid grid-cols-4 gap-2 border-t border-white/[0.05] pt-3">
                <MiniStat label="Clicks" value={fmtNum(r.current.clicks)} delta={r.delta.clicks} />
                <MiniStat label="CTR" value={fmtPct(r.current.ctr)} delta={r.delta.ctr} />
                <MiniStat label="CPC" value={fmtMoney(r.current.cpc)} delta={r.delta.cpc} higherIsBetter={false} />
                <MiniStat label="CVR" value={fmtPct(r.current.cvr)} delta={r.delta.cvr} />
              </div>
            </Card>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

function MiniStat({ label, value, delta, higherIsBetter = true }: { label: string; value: string; delta: number; higherIsBetter?: boolean }) {
  return (
    <div>
      <p className="label mb-1">{label}</p>
      <p className="numeral text-[13px] text-bone">{value}</p>
      <p className="numeral text-[10px]" style={{ color: deltaTone(delta, higherIsBetter) }}>
        {delta > 0 ? '+' : ''}
        {fmtPct(delta, 0)}
      </p>
    </div>
  )
}

/* ── Page 3 ──────────────────────────────────────────────────── */

function PageAudience({ read }: { read: AccountRead }) {
  const devices = useMemo(() => {
    const map = new Map<string, { clicks: number; cost: number; conversions: number }>()
    for (const r of read.reads) {
      for (const d of r.campaign.devices) {
        const cur = map.get(d.device) ?? { clicks: 0, cost: 0, conversions: 0 }
        map.set(d.device, { clicks: cur.clicks + d.clicks, cost: cur.cost + d.cost, conversions: cur.conversions + d.conversions })
      }
    }
    return [...map.entries()].map(([device, v]) => ({ device, ...v, cvr: v.clicks ? v.conversions / v.clicks : 0 }))
  }, [read])

  const demos = useMemo(() => {
    const map = new Map<string, { clicks: number; conversions: number }>()
    for (const r of read.reads) {
      for (const d of r.campaign.demographics) {
        const cur = map.get(d.bucket) ?? { clicks: 0, conversions: 0 }
        map.set(d.bucket, { clicks: cur.clicks + d.clicks, conversions: cur.conversions + d.conversions })
      }
    }
    return [...map.entries()].map(([bucket, v]) => ({ bucket, ...v, cvr: v.clicks ? v.conversions / v.clicks : 0 }))
  }, [read])

  const assets = useMemo(() => read.reads.flatMap((r) => r.campaign.assets.map((a) => ({ ...a, campaign: r.campaign.name }))), [read])
  const bestCvr = Math.max(...devices.map((d) => d.cvr), 0.0001)

  const slides: Slide[] = [
    {
      id: 'device',
      title: 'Device',
      hint: 'Where clicks land versus where they convert',
      stats: devices.map((d) => ({ label: d.device, value: fmtPct(d.cvr), tone: d.cvr >= bestCvr * 0.9 ? TONE.green : TONE.orange })),
      render: () => (
        <CategoryBars
          height={250}
          rows={devices.map((d) => ({
            label: d.device,
            value: d.clicks,
            secondary: d.cvr,
            tone: d.cvr >= bestCvr * 0.9 ? TONE.green : TONE.orange,
            note: `${fmtNum(d.clicks)} clicks · ${fmtPct(d.cvr)} convert · ${fmtMoney(d.cost)} spent`,
          }))}
          format={fmtNum}
          secondaryFormat={(n) => fmtPct(n)}
          footnote="Bars are click volume; the figure above each is the rate at which those clicks converted."
        />
      ),
      read:
        devices[0] && devices[1] && devices[0].cvr < devices[1].cvr * 0.8 ? (
          <p>
            {devices[0].device} takes the majority of clicks but converts{' '}
            <strong className="text-bone">{Math.round((1 - devices[0].cvr / devices[1].cvr) * 100)}%</strong> below {devices[1].device}. That gap is a
            landing-page problem, not a bidding one — bidding down mobile just buys less of a page that does not work.
          </p>
        ) : (
          <p>Conversion rate is consistent across devices, so no device-level intervention is warranted.</p>
        ),
    },
    {
      id: 'age',
      title: 'Age',
      hint: 'Click volume and conversion rate by bucket',
      stats: [...demos]
        .sort((a, b) => b.clicks - a.clicks)
        .slice(0, 4)
        .map((d) => ({ label: d.bucket, value: fmtNum(d.clicks) })),
      render: () => (
        <CategoryBars
          height={250}
          rows={demos.map((d) => ({
            label: d.bucket,
            value: d.clicks,
            secondary: d.cvr,
            tone: TONE.violet,
            note: `${fmtNum(d.clicks)} clicks · ${fmtPct(d.cvr)} convert`,
          }))}
          format={fmtNum}
          secondaryFormat={(n) => fmtPct(n)}
          footnote="Buckets with high volume but low rate are where a demographic bid adjustment pays for itself."
        />
      ),
      read: (
        <p>
          The heaviest bucket is <strong className="text-bone">{[...demos].sort((a, b) => b.clicks - a.clicks)[0]?.bucket}</strong>, and the highest-converting is{' '}
          <strong className="text-bone">{[...demos].sort((a, b) => b.cvr - a.cvr)[0]?.bucket}</strong>. When those are not the same bucket, there is a bid
          adjustment worth making.
        </p>
      ),
    },
    {
      id: 'assets',
      title: 'Creative rotation',
      hint: 'Impression share by asset, coloured by its performance rating',
      stats: [
        { label: 'Best', value: `${assets.filter((a) => a.performance === 'best').length}`, tone: TONE.green },
        { label: 'Good', value: `${assets.filter((a) => a.performance === 'good').length}`, tone: TONE.blue },
        { label: 'Low', value: `${assets.filter((a) => a.performance === 'low').length}`, tone: TONE.orange },
        { label: 'Total assets', value: `${assets.length}` },
      ],
      render: () => (
        <CategoryBars
          height={260}
          rows={[...assets]
            .sort((a, b) => b.impressions - a.impressions)
            .slice(0, 9)
            .map((a) => ({
              label: a.name.split(' ').slice(0, 2).join(' '),
              value: a.impressions,
              tone: a.performance === 'best' ? TONE.green : a.performance === 'good' ? TONE.blue : TONE.orange,
              note: `${a.name} — ${a.campaign} · ${fmtNum(a.impressions)} impressions · rated ${a.performance}`,
            }))}
          format={fmtNum}
          footnote="Hover a bar for the full asset text and the campaign it runs in."
        />
      ),
      read: (
        <p>
          <strong className="text-bone">{assets.filter((a) => a.performance === 'low').length}</strong> assets are rated Low and still taking impressions. Once
          structure and targeting are right, creative is the constraint — swapping the bottom of the rotation is usually
          the cheapest lift available.
        </p>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <ChartCarousel slides={slides} storageKey={`aud-${read.project.id}-${read.days}`} />

      <Card className="overflow-hidden">
        <CardHead title="Asset detail" hint="Every asset in rotation" />
        <div className="scroll-x overflow-x-auto">
          <table className="w-full min-w-[620px] text-left">
            <thead>
              <tr className="border-b border-white/[0.05]">
                {['Asset', 'Campaign', 'Impressions', 'Rating'].map((h) => (
                  <th key={h} className="label px-4 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {assets.slice(0, 14).map((a, i) => (
                <tr key={`${a.campaign}-${a.name}-${i}`} className="border-b border-white/[0.03] last:border-0">
                  <td className="px-4 py-2.5 text-[12.5px] text-bone">{a.name}</td>
                  <td className="px-4 py-2.5 text-[11.5px] text-[var(--text-3)]">{a.campaign}</td>
                  <td className="numeral px-4 py-2.5 text-[12px] text-[var(--text-2)]">{fmtNum(a.impressions)}</td>
                  <td className="px-4 py-2.5">
                    <Tag tone={a.performance === 'best' ? TONE.green : a.performance === 'good' ? TONE.blue : TONE.orange}>{a.performance}</Tag>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

/* ── Page 4 ──────────────────────────────────────────────────── */

function PageEfficiency({ read, terms }: { read: AccountRead; terms: ReturnType<typeof termFindings> }) {
  const toast = useStore((s) => s.toast)
  const waste = terms.filter((t) => t.issue === 'no_conversions')
  const expensive = terms.filter((t) => t.issue === 'expensive')
  const winners = terms.filter((t) => t.issue === 'winner')
  const wasteTotal = waste.reduce((a, t) => a + t.cost, 0)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <div className="label mb-3">Wasted on terms</div>
          <span className="numeral text-[26px]" style={{ color: wasteTotal ? TONE.red : 'var(--text)' }}>
            {fmtMoney(wasteTotal)}
          </span>
          <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">{waste.length} terms with clicks and no conversions</p>
        </Card>
        <Card className="p-4">
          <div className="label mb-3">Wasted on campaigns</div>
          <span className="numeral text-[26px]" style={{ color: read.wastedSpend ? TONE.red : 'var(--text)' }}>
            {fmtMoney(read.wastedSpend)}
          </span>
          <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">Sitting in campaigns below half their target</p>
        </Card>
        <Card className="p-4">
          <div className="label mb-3">Recoverable</div>
          <span className="numeral text-[26px]" style={{ color: TONE.green }}>
            {fmtMoney(wasteTotal + read.wastedSpend)}
          </span>
          <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">{fmtPct((wasteTotal + read.wastedSpend) / Math.max(1, read.totals.cost), 0)} of window spend</p>
        </Card>
        <Card className="p-4">
          <div className="label mb-3">Scale headroom</div>
          <span className="numeral text-[26px] text-bone">{fmtMoney(read.headroom)}</span>
          <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">Absorbable at today's efficiency</p>
        </Card>
      </div>

      {terms.length > 0 && (
        <Card className="overflow-hidden">
          <CardHead title="Cost by search term" hint="Red bars returned nothing · green bars beat target" />
          <div className="px-5 pb-5">
            <CategoryBars
              height={250}
              rows={[...terms]
                .sort((a, b) => b.cost - a.cost)
                .slice(0, 10)
                .map((t) => ({
                  label: t.term.split(' ').slice(0, 2).join(' '),
                  value: t.cost,
                  tone: t.issue === 'winner' ? TONE.green : t.issue === 'no_conversions' ? TONE.red : TONE.yellow,
                  note: `"${t.term}" · ${fmtNum(t.clicks)} clicks · ${fmtNum(t.conversions)} conv · ${t.note}`,
                }))}
              format={fmtMoney}
              footnote="Hover for the full term and the recommended action."
            />
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <CardHead
          title="Search term findings"
          hint="Thresholds: no conversions above 1.5× target CPA · expensive above 2× · winner below 0.6×"
          action={
            <button
              className="btn-ghost btn-sm"
              onClick={() => {
                navigator.clipboard?.writeText(waste.map((t) => `-"${t.term}"`).join('\n'))
                toast(`${waste.length} negatives copied`, 'ok')
              }}
            >
              <Copy size={11} /> Copy negatives
            </button>
          }
        />
        <div className="scroll-x overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="border-b border-white/[0.05]">
                {['Term', 'Campaign', 'Match', 'Clicks', 'Cost', 'Conv.', 'Action'].map((h) => (
                  <th key={h} className="label px-4 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {terms.map((t, i) => (
                <motion.tr key={`${t.campaign}-${t.term}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.02 }} className="border-b border-white/[0.03] last:border-0">
                  <td className="px-4 py-2.5">
                    <span className="text-[12.5px] text-bone">{t.term}</span>
                  </td>
                  <td className="px-4 py-2.5 text-[11.5px] text-[var(--text-3)]">{t.campaign}</td>
                  <td className="px-4 py-2.5">
                    <Tag>{t.matchType}</Tag>
                  </td>
                  <td className="numeral px-4 py-2.5 text-[12px] text-[var(--text-2)]">{fmtNum(t.clicks)}</td>
                  <td className="numeral px-4 py-2.5 text-[12px] text-[var(--text-2)]">{fmtMoney(t.cost)}</td>
                  <td className="numeral px-4 py-2.5 text-[12px] text-[var(--text-2)]">{fmtNum(t.conversions)}</td>
                  <td className="px-4 py-2.5">
                    <span className="text-[11.5px]" style={{ color: t.issue === 'winner' ? TONE.green : t.issue === 'no_conversions' ? TONE.red : TONE.yellow }}>
                      {t.note}
                    </span>
                  </td>
                </motion.tr>
              ))}
              {terms.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-[12px] text-[var(--text-4)]">
                    No terms breached the thresholds in this window.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        <SummaryNote
          tone={TONE.red}
          title={`${waste.length} to negative`}
          body={waste.length ? `${fmtMoney(wasteTotal)} spent for nothing. Adding these as exact negatives is a five-minute job that pays back every month.` : 'No term is burning budget without returning anything.'}
        />
        <SummaryNote
          tone={TONE.yellow}
          title={`${expensive.length} to bid down`}
          body={expensive.length ? 'These convert, but well above target. Move them to exact match with their own bids rather than cutting them entirely.' : 'Nothing is converting materially above target CPA.'}
        />
        <SummaryNote
          tone={TONE.green}
          title={`${winners.length} to promote`}
          body={winners.length ? 'Converting well under target while competing for budget inside broad groups. Isolate them and raise the ceiling.' : 'No standout terms to isolate this window.'}
        />
      </div>
    </div>
  )
}

function SummaryNote({ title, body, tone }: { title: string; body: string; tone: string }) {
  return (
    <Card className="relative overflow-hidden p-4">
      <span className="absolute inset-y-0 left-0 w-[2px]" style={{ background: tone }} />
      <p className="mb-1.5 text-[13px] font-medium tracking-[-0.02em] text-bone">{title}</p>
      <p className="text-[12px] leading-relaxed text-[var(--text-3)]">{body}</p>
    </Card>
  )
}

/* ── Page 5 ──────────────────────────────────────────────────── */

const HORIZON: Record<RoadmapItem['horizon'], { label: string; window: string; tone: string }> = {
  now: { label: 'This week', window: 'Days 1–7', tone: TONE.red },
  next: { label: 'This month', window: 'Weeks 2–4', tone: TONE.yellow },
  later: { label: 'This quarter', window: 'Months 2–3', tone: TONE.blue },
}

function PageRoadmap({ read, roadmap }: { read: AccountRead; roadmap: RoadmapItem[] }) {
  const toast = useStore((s) => s.toast)
  const createTask = useStore((s) => s.createTask)
  const role = useStore((s) => s.role())

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="label mb-3">The sequence</div>
        <p className="max-w-3xl text-[13px] leading-relaxed text-[var(--text-2)]">
          Ordered by return per hour, not by ambition. Everything in <span className="text-bone">This week</span> is
          reversible and costs nothing but attention; the later items need build time and should not start until the
          cheap wins are banked.
        </p>
      </Card>

      {(['now', 'next', 'later'] as const).map((horizon) => {
        const items = roadmap.filter((r) => r.horizon === horizon)
        if (!items.length) return null
        return (
          <div key={horizon}>
            <div className="mb-2.5 flex items-center gap-2 px-1">
              <span className="h-[5px] w-[5px] rounded-full" style={{ background: HORIZON[horizon].tone }} />
              <span className="text-[12.5px] font-medium text-bone">{HORIZON[horizon].label}</span>
              <span className="label">{HORIZON[horizon].window}</span>
            </div>
            <div className="space-y-3">
              {items.map((item, i) => (
                <motion.div key={item.title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, ...spring }}>
                  <Card className="p-4 md:p-5">
                    <div className="mb-2.5 flex flex-wrap items-start gap-2">
                      <p className="min-w-0 flex-1 text-[14px] font-medium tracking-[-0.02em] text-bone">{item.title}</p>
                      <Tag>{item.effort} effort</Tag>
                      <Tag>{item.owner}</Tag>
                    </div>
                    <div className="space-y-2 text-[12.5px] leading-relaxed">
                      <p className="text-[var(--text-3)]">
                        <span className="label mr-2">Why</span>
                        {item.rationale}
                      </p>
                      <p className="text-[var(--text-2)]">
                        <span className="label mr-2">Impact</span>
                        {item.impact}
                      </p>
                      <p className="text-[var(--text-3)]">
                        <span className="label mr-2">Measured on</span>
                        {item.metric}
                      </p>
                    </div>
                    {role === 'admin' && (
                      <button
                        className="btn-ghost btn-sm mt-3.5"
                        onClick={() => {
                          createTask({
                            title: item.title,
                            description: `${item.rationale}\n\nExpected impact: ${item.impact}\nMeasured on: ${item.metric}`,
                            division: 'SEM',
                            projectId: read.project.id,
                            priority: horizon === 'now' ? 'high' : 'medium',
                            estimateHours: item.effort === 'low' ? 4 : item.effort === 'medium' ? 10 : 20,
                          })
                          toast('Added to the board', 'ok')
                        }}
                      >
                        <Plug size={11} /> Create as a task
                      </button>
                    )}
                  </Card>
                </motion.div>
              ))}
            </div>
          </div>
        )
      })}

      <Card className="p-5">
        <div className="label mb-3">If only three things happen</div>
        <ol className="space-y-2.5">
          {roadmap.slice(0, 3).map((r, i) => (
            <li key={r.title} className="flex gap-3 text-[13px] leading-relaxed text-[var(--text-2)]">
              <span className="numeral text-[12px] text-[var(--text-4)]">{`0${i + 1}`}</span>
              <span>
                <span className="text-bone">{r.title}</span> — {r.impact}
              </span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  )
}
