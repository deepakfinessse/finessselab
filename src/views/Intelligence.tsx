import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Copy, GitMerge, Radar, RefreshCw, Server, Shuffle, Sparkles, Zap } from 'lucide-react'

import { useCtx, useStore } from '@/lib/store'
import { allLoads, findDuplicates, generateInsights, riskFor } from '@/lib/ai'
import { getEndpoint, isLive, setEndpoint } from '@/lib/llm'
import { DIVISION_META, STAGE_META, TONE } from '@/lib/types'
import { dueLabel } from '@/lib/date'
import { Avatar, Card, Meter, Segmented, Tag, spring } from '@/components/ui'

const SEV: Record<string, { color: string; label: string }> = {
  critical: { color: TONE.red, label: 'Critical' },
  high: { color: TONE.orange, label: 'High' },
  medium: { color: TONE.yellow, label: 'Medium' },
  low: { color: TONE.blue, label: 'Low' },
}

export function Intelligence() {
  const ctx = useCtx()
  const openTask = useStore((s) => s.openTask)
  const updateTask = useStore((s) => s.updateTask)
  const setFilters = useStore((s) => s.setFilters)
  const resetFilters = useStore((s) => s.resetFilters)
  const setView = useStore((s) => s.setView)
  const resetDemo = useStore((s) => s.resetDemo)
  const toast = useStore((s) => s.toast)
  const role = useStore((s) => s.role())

  const [tab, setTab] = useState<'signals' | 'radar' | 'balance' | 'settings'>('signals')
  const [endpoint, setEndpointState] = useState(getEndpoint())

  const insights = useMemo(() => generateInsights(ctx), [ctx])
  const loads = useMemo(() => allLoads(ctx), [ctx])
  const dupes = useMemo(() => findDuplicates(ctx), [ctx])

  const radar = useMemo(
    () =>
      ctx.tasks
        .filter((t) => t.stage !== 'completed')
        .map((t) => ({ t, r: riskFor(t, ctx) }))
        .sort((a, b) => b.r.score - a.r.score)
        .slice(0, 24),
    [ctx],
  )

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-1 flex items-center gap-2">
          <Sparkles size={14} className="text-[var(--text-3)]" />
          <h1 className="display text-[26px] text-bone md:text-[34px]">Intelligence</h1>
          <Tag className="ml-2" tone={isLive() ? TONE.green : undefined}>
            {isLive() ? 'Model connected' : 'Local engine'}
          </Tag>
        </div>
        <p className="mt-2 max-w-2xl text-[12.5px] leading-relaxed text-[var(--text-3)]">
          Every recommendation below is derived from live task state and shows the reasoning that produced it.
          Nothing here is a black box.
        </p>
      </div>

      <Segmented
        size="sm"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'signals', label: `Signals ${insights.length}` },
          { value: 'radar', label: 'Risk radar' },
          { value: 'balance', label: 'Rebalance' },
          { value: 'settings', label: 'Engine' },
        ]}
      />

      {tab === 'signals' && (
        <div className="grid gap-3 md:grid-cols-2">
          {insights.map((ins, i) => (
            <motion.div
              key={ins.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05, ...spring }}
            >
              <Card className="specular relative h-full overflow-hidden p-4">
                <span className="absolute inset-y-0 left-0 w-[2px]" style={{ background: SEV[ins.severity].color }} />
                <div className="mb-2 flex items-center gap-2">
                  <span
                    className="chip !px-2 !py-0.5"
                    style={{
                      borderColor: `${SEV[ins.severity].color}44`,
                      background: `${SEV[ins.severity].color}14`,
                      color: SEV[ins.severity].color,
                    }}
                  >
                    {SEV[ins.severity].label}
                  </span>
                  <span className="label">{ins.kind}</span>
                  <span className="numeral ml-auto text-[10.5px] text-[var(--text-4)]">{ins.score}</span>
                </div>

                <h3 className="mb-1.5 text-[14px] font-medium leading-snug tracking-[-0.02em] text-bone">{ins.title}</h3>
                <p className="mb-3 text-[12px] leading-relaxed text-[var(--text-3)]">{ins.detail}</p>

                {ins.taskIds.length > 0 && (
                  <div className="mb-3 space-y-1">
                    {ins.taskIds.slice(0, 3).map((id) => {
                      const t = ctx.tasks.find((x) => x.id === id)
                      if (!t) return null
                      return (
                        <button
                          key={id}
                          onClick={() => openTask(id)}
                          className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/[0.04]"
                        >
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ background: DIVISION_META[t.division].tone }}
                          />
                          <span className="min-w-0 flex-1 truncate text-[11.5px] text-[var(--text-2)]">{t.title}</span>
                          <span className="numeral shrink-0 text-[10px] text-[var(--text-4)]">{dueLabel(t.endDate)}</span>
                        </button>
                      )
                    })}
                    {ins.taskIds.length > 3 && (
                      <p className="label px-2">+{ins.taskIds.length - 3} more</p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {ins.action?.type === 'reassign' && ins.action.payload && (
                    <button
                      className="btn-ghost btn-sm"
                      onClick={() => {
                        updateTask(
                          ins.action!.payload!.taskId,
                          { assigneeId: ins.action!.payload!.userId },
                          'Reassigned on workload recommendation',
                        )
                        toast('Reassigned — load rebalanced', 'ok')
                      }}
                    >
                      <Shuffle size={11} /> {ins.action.label}
                    </button>
                  )}
                  {ins.taskIds.length > 1 && (
                    <button
                      className="btn-ghost btn-sm"
                      onClick={() => {
                        resetFilters()
                        if (ins.kind === 'overdue') setFilters({ onlyOverdue: true })
                        else if (ins.kind === 'blocker') setFilters({ onlyBlocked: true })
                        setView('board')
                      }}
                    >
                      <Zap size={11} /> Filter the board
                    </button>
                  )}
                </div>
              </Card>
            </motion.div>
          ))}

          {insights.length === 0 && (
            <Card className="p-10 text-center md:col-span-2">
              <p className="text-[13px] text-[var(--text-2)]">Nothing to flag.</p>
              <p className="mt-1.5 text-[12px] text-[var(--text-4)]">
                No overdue work, no aging approvals, no capacity blowouts, no duplicates.
              </p>
            </Card>
          )}
        </div>
      )}

      {tab === 'radar' && (
        <Card className="overflow-hidden p-0">
          <div className="flex items-center gap-2 border-b border-white/[0.07] px-5 py-3.5">
            <Radar size={13} className="text-[var(--text-3)]" />
            <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">Slip risk, every live task</h2>
            <span className="label ml-auto hidden md:block">Score = deadline pressure + blockers + staleness + load</span>
          </div>
          <div className="divide-y divide-white/[0.03]">
            {radar.map(({ t, r }, i) => {
              const tone = r.band === 'critical' ? TONE.red : r.band === 'at_risk' ? TONE.orange : r.band === 'watch' ? TONE.yellow : TONE.green
              return (
                <motion.button
                  key={t.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.02 }}
                  onClick={() => openTask(t.id)}
                  className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-white/[0.02]"
                >
                  <div className="w-10 shrink-0">
                    <span className="numeral text-[13.5px]" style={{ color: tone }}>
                      {r.score}
                    </span>
                  </div>
                  <div className="hidden w-24 shrink-0 sm:block">
                    <Meter value={r.score / 100} tone={tone} delay={i * 0.02} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] text-bone">{t.title}</p>
                    <p className="truncate text-[11px] text-[var(--text-4)]">{r.reasons.join(' · ')}</p>
                  </div>
                  <span className="label hidden shrink-0 md:block">
                    {STAGE_META[t.stage].label}
                  </span>
                  <Avatar user={ctx.users.find((u) => u.id === t.assigneeId)} size={22} />
                </motion.button>
              )
            })}
          </div>
        </Card>
      )}

      {tab === 'balance' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4 md:p-5">
            <div className="mb-4 flex items-center gap-2">
              <Shuffle size={13} className="text-[var(--text-3)]" />
              <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">Capacity distribution</h2>
            </div>
            <div className="space-y-3">
              {loads.map((l, i) => {
                const u = ctx.users.find((x) => x.id === l.userId)!
                const tone = l.ratio > 1.15 ? TONE.red : l.ratio > 0.9 ? TONE.yellow : TONE.green
                return (
                  <motion.div
                    key={l.userId}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="card-2 p-3.5"
                  >
                    <div className="mb-2 flex items-center gap-2.5">
                      <Avatar user={u} size={26} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] text-bone">{u.name}</p>
                        <p className="label truncate">{u.title}</p>
                      </div>
                      <span className="numeral text-[13.5px]" style={{ color: tone }}>
                        {Math.round(l.ratio * 100)}%
                      </span>
                    </div>
                    <div className="mb-2.5">
                      <Meter value={Math.min(1.6, l.ratio) / 1.6} tone={tone} height={4} mark={0.625} delay={i * 0.05} />
                    </div>
                    <div className="label flex gap-3">
                      <span>{l.activeTasks} tasks</span>
                      <span>{l.hours}h left</span>
                      {l.overdue > 0 && <span style={{ color: TONE.red }}>{l.overdue} overdue</span>}
                      {l.atRisk > 0 && <span style={{ color: TONE.yellow }}>{l.atRisk} at risk</span>}
                    </div>
                  </motion.div>
                )
              })}
            </div>
          </Card>

          <Card className="p-4 md:p-5">
            <div className="mb-4 flex items-center gap-2">
              <GitMerge size={13} className="text-[var(--text-3)]" />
              <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">Possible duplicates</h2>
              <span className="label ml-auto">Token overlap on the same project</span>
            </div>
            {dupes.length === 0 && (
              <p className="py-10 text-center text-[12px] text-[var(--text-4)]">No overlapping work detected.</p>
            )}
            <div className="space-y-2.5">
              {dupes.map((d) => (
                <div key={`${d.a.id}-${d.b.id}`} className="card-2 p-3.5">
                  <div className="mb-2 flex items-center gap-2">
                    <Tag tone={TONE.violet}>{Math.round(d.score * 100)}% overlap</Tag>
                    <span className="label">
                      {ctx.projects.find((p) => p.id === d.a.projectId)?.client}
                    </span>
                  </div>
                  {[d.a, d.b].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => openTask(t.id)}
                      className="mb-1 flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition hover:bg-white/[0.04]"
                    >
                      <span className="label">{t.code}</span>
                      <span className="min-w-0 flex-1 truncate text-[11.5px] text-[var(--text-2)]">{t.title}</span>
                      <Avatar user={ctx.users.find((u) => u.id === t.assigneeId)} size={18} />
                    </button>
                  ))}
                  <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-4)]">
                    Shared terms: {sharedTerms(d.a.title, d.b.title)}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'settings' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <Server size={13} className="text-[var(--text-3)]" />
              <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">Hosted model endpoint</h2>
            </div>
            <p className="mb-4 text-[12.5px] leading-relaxed text-[var(--text-3)]">
              The Lab runs entirely on its local engine — deterministic scoring over your own operating rules, with no
              network call and no key. Point it at a proxy you control and the prose surfaces (stand-ups, client
              updates, escalations) get refined by a hosted model instead. The endpoint is expected to hold the API key
              server-side; a key in the browser is a key in public.
            </p>
            <div className="flex gap-2">
              <input
                value={endpoint}
                onChange={(e) => setEndpointState(e.target.value)}
                placeholder="https://your-proxy.example.com/api/refine"
                className="field text-[12px]"
              />
              <button
                className="btn-ghost shrink-0"
                onClick={() => {
                  setEndpoint(endpoint.trim())
                  toast(endpoint.trim() ? 'Endpoint saved' : 'Endpoint cleared — back to local engine', 'info')
                }}
              >
                Save
              </button>
            </div>
            <p className="label mt-3">
              POST {`{ intent, instruction, draft, context }`} → {`{ text }`}
            </p>
          </Card>

          <Card className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <RefreshCw size={13} className="text-[var(--text-3)]" />
              <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">Workspace data</h2>
            </div>
            <p className="mb-4 text-[12.5px] leading-relaxed text-[var(--text-3)]">
              Everything lives in this browser's local storage — tasks, projects, comments, attachments and the audit
              trail. Resetting rebuilds the seeded agency dataset and discards every change made in this session.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-ghost"
                disabled={role !== 'admin'}
                onClick={() => resetDemo()}
                title={role === 'admin' ? '' : 'Admin only'}
              >
                <RefreshCw size={12} /> Reset workspace
              </button>
              <button
                className="btn-ghost"
                onClick={() => {
                  navigator.clipboard?.writeText(JSON.stringify({ tasks: ctx.tasks, projects: ctx.projects }, null, 2))
                  toast('Workspace JSON copied', 'ok')
                }}
              >
                <Copy size={12} /> Copy JSON
              </button>
            </div>
          </Card>

          <Card className="p-5 lg:col-span-2">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles size={13} className="text-[var(--text-3)]" />
              <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">What the engine actually does</h2>
            </div>
            <div className="grid gap-3 text-[12px] leading-relaxed text-[var(--text-3)] md:grid-cols-2">
              <Explain
                title="Slip prediction"
                body="Converts stage into a percentage of work done, turns the remainder into working days, and compares that against the calendar runway. Open blockers, staleness, priority weight and assignee load adjust the score. Every input is shown on the task."
              />
              <Explain
                title="Natural-language intake"
                body="Parses dates, people, projects, estimates and urgency out of one line of prose, then classifies the division from a weighted keyword lexicon and routes to the least-loaded person who covers it."
              />
              <Explain
                title="Duplicate detection"
                body="Jaccard similarity over stop-word-filtered title tokens, scoped to the same project so unrelated work never collides."
              />
              <Explain
                title="Generated prose"
                body="Stand-ups, client updates and escalations are composed from real task state — dates, blockers and counts are read, never invented. That is why they can be sent without checking."
              />
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}

function Explain({ title, body }: { title: string; body: string }) {
  return (
    <div className="card-2 p-4">
      <p className="label mb-2">{title}</p>
      <p>{body}</p>
    </div>
  )
}

function sharedTerms(a: string, b: string): string {
  const A = new Set(a.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3))
  const B = new Set(b.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3))
  const shared = [...A].filter((w) => B.has(w))
  return shared.length ? shared.join(', ') : '—'
}
