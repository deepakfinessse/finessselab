import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Copy, Download, LifeBuoy, ShieldCheck } from 'lucide-react'
import clsx from 'clsx'

import { useCtx, useStore } from '@/lib/store'
import { evaluate, bandTone, supportSignal, supportTone, type Evaluation, type SupportSignal } from '@/lib/evaluate'
import { allLoads, generateStandup } from '@/lib/ai'
import { DIVISION_META, TONE, type User } from '@/lib/types'
import { daysUntil, dueLabel, fmtDate } from '@/lib/date'
import { Avatar, Card, CardHead, Empty, Meter, Ring, Segmented, Spark, Tag, spring } from '@/components/ui'

const BAND_LABEL: Record<Evaluation['band'], string> = {
  exceptional: 'Exceptional',
  strong: 'Strong',
  steady: 'Steady',
  needs_attention: 'Needs attention',
}

const LEVEL_LABEL: Record<SupportSignal['level'], string> = {
  ok: 'Steady',
  watch: 'Watch',
  needs_help: 'Needs help',
  critical: 'Critical',
}

export function People() {
  const ctx = useCtx()
  const divisionLeads = useStore((s) => s.divisionLeads)
  const openTask = useStore((s) => s.openTask)
  const updateTask = useStore((s) => s.updateTask)
  const setView = useStore((s) => s.setView)
  const setFilters = useStore((s) => s.setFilters)
  const resetFilters = useStore((s) => s.resetFilters)
  const toast = useStore((s) => s.toast)
  const role = useStore((s) => s.role())

  const [tab, setTab] = useState<'snapshot' | 'evaluation'>('snapshot')
  const [selected, setSelected] = useState<string | null>(null)

  const people = useMemo(() => ctx.users.filter((u) => u.role === 'lead' || u.role === 'assignee' || u.role === 'collaborator'), [ctx.users])

  const rows = useMemo(
    () =>
      people
        .map((user) => ({ user, evaluation: evaluate(user, ctx), signal: supportSignal(user, ctx) }))
        .sort((a, b) => b.signal.score - a.signal.score || b.evaluation.score - a.evaluation.score),
    [people, ctx],
  )

  const loads = useMemo(() => allLoads(ctx), [ctx])
  const active = selected ? rows.find((r) => r.user.id === selected) : null

  const needHelp = rows.filter((r) => r.signal.level === 'needs_help' || r.signal.level === 'critical')
  const teamScore = rows.length ? Math.round(rows.reduce((a, r) => a + r.evaluation.score, 0) / rows.length) : 0

  function exportEvaluations() {
    const header = ['Name', 'Role', 'Score', 'Band', 'Completed', 'Reliability', 'Quality', 'Throughput', 'Support level', 'Support score']
    const body = rows.map((r) => [
      r.user.name,
      r.user.role,
      r.evaluation.score,
      r.evaluation.band,
      r.evaluation.sample,
      `${Math.round((r.evaluation.facets.find((f) => f.key === 'reliability')?.value ?? 0) * 100)}%`,
      `${Math.round((r.evaluation.facets.find((f) => f.key === 'quality')?.value ?? 0) * 100)}%`,
      `${Math.round((r.evaluation.facets.find((f) => f.key === 'throughput')?.value ?? 0) * 100)}%`,
      r.signal.level,
      r.signal.score,
    ])
    const csv = [header, ...body].map((r) => r.join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `the-lab-performance-${fmtDate(new Date()).replace(' ', '-')}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast('Performance report exported', 'ok')
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="display text-[26px] text-bone md:text-[34px]">People</h1>
          <p className="mt-2 max-w-2xl text-[12.5px] leading-relaxed text-[var(--text-3)]">
            Two different questions, kept apart. The snapshot asks whether someone is in trouble today; the evaluation
            asks whether they delivered over the last six months. A strong person can be drowning — that is exactly the
            case worth catching.
          </p>
        </div>
        <button className="btn-ghost" onClick={exportEvaluations}>
          <Download size={12} /> Export
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <div className="label mb-3">Team score</div>
          <div className="flex items-end justify-between">
            <span className="numeral text-[30px] text-bone">{teamScore}</span>
            <Ring value={teamScore / 100} size={38} tone={teamScore >= 70 ? TONE.green : TONE.yellow} />
          </div>
          <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">Weighted across reliability, quality and throughput</p>
        </Card>
        <Card className="p-4">
          <div className="label mb-3">Need support now</div>
          <span className="numeral text-[30px]" style={{ color: needHelp.length ? TONE.orange : 'var(--text)' }}>
            {needHelp.length}
          </span>
          <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">
            {needHelp.length ? needHelp.map((r) => r.user.name.split(' ')[0]).join(', ') : 'Nobody is flagged today'}
          </p>
        </Card>
        <Card className="p-4">
          <div className="label mb-3">Over capacity</div>
          <span className="numeral text-[30px]" style={{ color: loads.filter((l) => l.ratio > 1.1).length ? TONE.red : 'var(--text)' }}>
            {loads.filter((l) => l.ratio > 1.1).length}
          </span>
          <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">Carrying more than a week of capacity in the next 14 days</p>
        </Card>
        <Card className="p-4">
          <div className="label mb-3">Division leads</div>
          <span className="numeral text-[30px] text-bone">{new Set(Object.values(divisionLeads)).size}</span>
          <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">Owning {Object.keys(divisionLeads).length} centres of excellence</p>
        </Card>
      </div>

      <Segmented
        size="sm"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'snapshot', label: 'Live snapshot' },
          { value: 'evaluation', label: 'Evaluation' },
        ]}
      />

      {tab === 'snapshot' && (
        <div className="space-y-3">
          {rows.length === 0 && <Empty title="No people in the workspace" />}
          {rows.map(({ user, signal }, i) => {
            const tone = supportTone(signal.level)
            const leadOf = (Object.keys(divisionLeads) as (keyof typeof divisionLeads)[]).filter((d) => divisionLeads[d] === user.id)
            return (
              <motion.div key={user.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, ...spring }}>
                <Card className="overflow-hidden">
                  <div className="flex flex-wrap items-start gap-3 p-4 md:p-5">
                    <Avatar user={user} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-medium tracking-[-0.02em] text-bone">{user.name}</span>
                        <Tag tone={tone}>{LEVEL_LABEL[signal.level]}</Tag>
                        {leadOf.length > 0 && (
                          <Tag tone={TONE.indigo}>
                            <ShieldCheck size={9} /> Lead · {leadOf.map((d) => DIVISION_META[d].short).join(' ')}
                          </Tag>
                        )}
                      </div>
                      <p className="text-[11.5px] text-[var(--text-4)]">{user.title}</p>
                      <ul className="mt-2.5 space-y-1">
                        {signal.reasons.map((r) => (
                          <li key={r} className="flex gap-2 text-[12px] leading-relaxed text-[var(--text-3)]">
                            <span className="mt-[7px] h-[3px] w-[3px] shrink-0 rounded-full bg-white/25" />
                            {r}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <span className="numeral text-[22px]" style={{ color: tone }}>
                        {signal.score}
                      </span>
                      <span className="label">pressure</span>
                    </div>
                  </div>

                  {signal.actions.length > 0 && (
                    <div className="border-t border-white/[0.05] px-4 py-3.5 md:px-5">
                      <div className="label mb-2.5 flex items-center gap-1.5">
                        <LifeBuoy size={10} /> What would actually help
                      </div>
                      <div className="space-y-2.5">
                        {signal.actions.map((a) => (
                          <div key={a.label} className="flex flex-wrap items-start gap-3">
                            <div className="min-w-0 flex-1">
                              <p className="text-[12.5px] text-bone">{a.label}</p>
                              <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">{a.detail}</p>
                            </div>
                            {a.type === 'approve' && role === 'admin' && (
                              <button
                                className="btn-ghost btn-sm shrink-0"
                                onClick={() => {
                                  resetFilters()
                                  setFilters({ assigneeIds: [user.id] })
                                  setView('board')
                                }}
                              >
                                Open review queue
                              </button>
                            )}
                            {a.type === 'reassign' && role === 'admin' && (
                              <ReassignButton user={user} onDone={(msg) => toast(msg, 'ok')} updateTask={updateTask} />
                            )}
                            {a.type === 'unblock' && (
                              <button
                                className="btn-ghost btn-sm shrink-0"
                                onClick={() => {
                                  const blocked = signal.liveTasks.find((t) => t.blockers.some((b) => !b.resolvedAt && b.side === 'client'))
                                  if (blocked) openTask(blocked.id)
                                }}
                              >
                                Draft escalation
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {signal.liveTasks.length > 0 && (
                    <div className="border-t border-white/[0.05] px-4 py-3 md:px-5">
                      <div className="flex flex-wrap gap-1.5">
                        {signal.liveTasks.slice(0, 6).map((t) => (
                          <button
                            key={t.id}
                            onClick={() => openTask(t.id)}
                            className="chip max-w-[220px] truncate hover:text-bone"
                            style={daysUntil(t.endDate) < 0 ? { borderColor: `color-mix(in srgb, ${TONE.red} 30%, transparent)`, color: TONE.red } : undefined}
                            title={`${t.title} — ${dueLabel(t.endDate)}`}
                          >
                            {t.title}
                          </button>
                        ))}
                        {signal.liveTasks.length > 6 && <span className="label self-center">+{signal.liveTasks.length - 6}</span>}
                      </div>
                    </div>
                  )}
                </Card>
              </motion.div>
            )
          })}
        </div>
      )}

      {tab === 'evaluation' && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.25fr]">
          <Card className="overflow-hidden">
            <CardHead title="Scorecard" hint="Six-month window" />
            <div className="divide-hair">
              {[...rows]
                .sort((a, b) => b.evaluation.score - a.evaluation.score)
                .map(({ user, evaluation }) => (
                  <button
                    key={user.id}
                    onClick={() => setSelected(user.id)}
                    className={clsx('flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors', selected === user.id ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]')}
                  >
                    <Avatar user={user} size={30} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] text-bone">{user.name}</p>
                      <p className="label truncate">{BAND_LABEL[evaluation.band]}{evaluation.provisional ? ' · provisional' : ''}</p>
                    </div>
                    <Spark data={evaluation.trend} tone={bandTone(evaluation.band)} width={54} height={20} />
                    <span className="numeral w-8 text-right text-[15px]" style={{ color: bandTone(evaluation.band) }}>
                      {evaluation.score}
                    </span>
                  </button>
                ))}
            </div>
          </Card>

          {active ? (
            <EvaluationDetail user={active.user} evaluation={active.evaluation} ctx={ctx} />
          ) : (
            <Card className="grid place-items-center p-10">
              <p className="max-w-xs text-center text-[12.5px] leading-relaxed text-[var(--text-3)]">
                Pick someone to see the full evaluation — the six facets behind the score, what is working, and what to
                raise with them.
              </p>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}

function ReassignButton({
  user,
  updateTask,
  onDone,
}: {
  user: User
  updateTask: (id: string, patch: Record<string, unknown>, summary?: string) => void
  onDone: (msg: string) => void
}) {
  const ctx = useCtx()
  const candidate = useMemo(() => {
    const live = ctx.tasks.filter((t) => !t.archived && t.assigneeId === user.id && t.stage !== 'completed' && t.stage !== 'in_review')
    const task = [...live].sort((a, b) => a.estimateHours - b.estimateHours)[0]
    if (!task) return null
    const target = ctx.users
      .filter((u) => u.id !== user.id && (u.role === 'assignee' || u.role === 'lead') && u.divisions.includes(task.division))
      .sort((a, b) => allLoads(ctx).find((l) => l.userId === a.id)!.ratio - allLoads(ctx).find((l) => l.userId === b.id)!.ratio)[0]
    return target ? { task, target } : null
  }, [ctx, user.id])

  if (!candidate) return null

  return (
    <button
      className="btn-ghost btn-sm shrink-0"
      onClick={() => {
        updateTask(candidate.task.id, { assigneeId: candidate.target.id }, `Reassigned to ${candidate.target.name} to relieve ${user.name}`)
        onDone(`Moved "${candidate.task.title}" to ${candidate.target.name.split(' ')[0]}`)
      }}
    >
      Move to {candidate.target.name.split(' ')[0]}
    </button>
  )
}

function EvaluationDetail({ user, evaluation, ctx }: { user: User; evaluation: Evaluation; ctx: ReturnType<typeof useCtx> }) {
  const toast = useStore((s) => s.toast)
  const tone = bandTone(evaluation.band)

  const review = [
    `PERFORMANCE REVIEW — ${user.name}`,
    `${user.title} · ${fmtDate(new Date())}`,
    '',
    `Composite score: ${evaluation.score}/100 (${BAND_LABEL[evaluation.band]})${evaluation.provisional ? ' — provisional, small sample' : ''}`,
    `Sample: ${evaluation.sample} completed tasks over six months`,
    '',
    'SUMMARY',
    ...evaluation.narrative.map((n) => `  ${n}`),
    '',
    'FACETS',
    ...evaluation.facets.map((f) => `  ${f.label.padEnd(20)} ${String(Math.round(f.value * 100)).padStart(3)}%  ${f.detail}`),
    '',
    'WORKING WELL',
    ...(evaluation.strengths.length ? evaluation.strengths.map((s) => `  · ${s}`) : ['  · Nothing scored above the strong threshold this period']),
    '',
    'TO RAISE',
    ...(evaluation.watch.length ? evaluation.watch.map((s) => `  · ${s}`) : ['  · Nothing below the attention threshold']),
  ].join('\n')

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start gap-3.5 p-5">
        <Avatar user={user} size={44} />
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-medium tracking-[-0.03em] text-bone">{user.name}</p>
          <p className="label mt-1">{user.title}</p>
          <p className="mt-2.5 text-[12.5px] leading-relaxed text-[var(--text-2)]">{evaluation.headline}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end">
          <span className="numeral text-[28px]" style={{ color: tone }}>
            {evaluation.score}
          </span>
          <span className="label">{BAND_LABEL[evaluation.band]}</span>
        </div>
      </div>

      {evaluation.provisional && (
        <div className="mx-5 mb-4 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
          <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">
            Only {evaluation.sample} completion{evaluation.sample === 1 ? '' : 's'} in the window. Treat this as a
            direction, not a verdict.
          </p>
        </div>
      )}

      <div className="space-y-3.5 border-t border-white/[0.05] px-5 py-4">
        <div className="label">Facets</div>
        {evaluation.facets.map((f, i) => (
          <div key={f.key}>
            <div className="mb-1.5 flex items-baseline gap-2">
              <span className="text-[12px] text-[var(--text-2)]">{f.label}</span>
              <span className="label ml-auto">weight {Math.round(f.weight * 100)}%</span>
              <span className="numeral w-9 text-right text-[12px]" style={{ color: f.value >= 0.75 ? TONE.green : f.value >= 0.55 ? TONE.yellow : TONE.orange }}>
                {Math.round(f.value * 100)}%
              </span>
            </div>
            <Meter value={f.value} tone={f.value >= 0.75 ? TONE.green : f.value >= 0.55 ? TONE.yellow : TONE.orange} delay={i * 0.05} />
            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-4)]">{f.detail}</p>
          </div>
        ))}
      </div>

      <div className="space-y-2.5 border-t border-white/[0.05] px-5 py-4">
        <div className="label">Narrative</div>
        {evaluation.narrative.map((n) => (
          <p key={n} className="text-[12.5px] leading-relaxed text-[var(--text-2)]">
            {n}
          </p>
        ))}
      </div>

      <div className="grid gap-4 border-t border-white/[0.05] px-5 py-4 md:grid-cols-2">
        <div>
          <div className="label mb-2.5">Working well</div>
          {evaluation.strengths.length ? (
            <ul className="space-y-1.5">
              {evaluation.strengths.map((s) => (
                <li key={s} className="flex gap-2 text-[11.5px] leading-relaxed text-[var(--text-3)]">
                  <span className="mt-[6px] h-[3px] w-[3px] shrink-0 rounded-full" style={{ background: TONE.green }} />
                  {s}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11.5px] text-[var(--text-4)]">Nothing cleared the strong threshold this period.</p>
          )}
        </div>
        <div>
          <div className="label mb-2.5">To raise</div>
          {evaluation.watch.length ? (
            <ul className="space-y-1.5">
              {evaluation.watch.map((s) => (
                <li key={s} className="flex gap-2 text-[11.5px] leading-relaxed text-[var(--text-3)]">
                  <span className="mt-[6px] h-[3px] w-[3px] shrink-0 rounded-full" style={{ background: TONE.orange }} />
                  {s}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11.5px] text-[var(--text-4)]">Nothing below the attention threshold.</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-white/[0.05] px-5 py-4">
        <button
          className="btn-ghost btn-sm"
          onClick={() => {
            navigator.clipboard?.writeText(review)
            toast('Review copied to clipboard', 'info')
          }}
        >
          <Copy size={11} /> Copy review
        </button>
        <button
          className="btn-ghost btn-sm"
          onClick={() => {
            navigator.clipboard?.writeText(generateStandup(user.id, ctx))
            toast(`${user.name.split(' ')[0]}'s stand-up copied`, 'info')
          }}
        >
          <Copy size={11} /> Copy their stand-up
        </button>
      </div>
    </Card>
  )
}
