import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { ArrowUpRight, LifeBuoy, Mail, Sparkles } from 'lucide-react'
import clsx from 'clsx'

import { useCtx, useStore } from '@/lib/store'
import { allLoads, generateInsights, riskFor, slaByUser, throughput } from '@/lib/ai'
import { supportSignal, supportTone } from '@/lib/evaluate'
import { DIVISION_META, STAGE_META, TONE } from '@/lib/types'
import { daysUntil, dueLabel, fmtDate } from '@/lib/date'
import { Avatar, Card, CardHead, Dot, Meter, Ring, Spark, Stat, spring } from '@/components/ui'

const SEV_TONE: Record<string, string> = {
  critical: TONE.red,
  high: TONE.orange,
  medium: TONE.yellow,
  low: TONE.blue,
}

export function Pulse() {
  const ctx = useCtx()
  const me = useStore((s) => s.me())
  const openTask = useStore((s) => s.openTask)
  const setView = useStore((s) => s.setView)
  const setFilters = useStore((s) => s.setFilters)
  const resetFilters = useStore((s) => s.resetFilters)
  const updateTask = useStore((s) => s.updateTask)
  const toast = useStore((s) => s.toast)
  const queued = useStore((s) => s.outbox.filter((m) => m.status === 'queued').length)
  const oversees = me.role === 'admin' || me.role === 'exec'

  const scope = useMemo(
    () => (oversees ? ctx.tasks : ctx.tasks.filter((t) => t.assigneeId === me.id || t.collaboratorIds.includes(me.id))),
    [ctx.tasks, oversees, me.id],
  )

  const live = scope.filter((t) => t.stage !== 'completed')
  const overdue = live.filter((t) => daysUntil(t.endDate) < 0)
  const blocked = live.filter((t) => t.blockers.some((b) => !b.resolvedAt))
  const review = live.filter((t) => t.stage === 'in_review')

  const insights = useMemo(() => generateInsights(ctx), [ctx])
  const loads = useMemo(() => allLoads(ctx), [ctx])
  const flow = useMemo(() => throughput(ctx, 12), [ctx])
  const sla = useMemo(() => slaByUser(ctx), [ctx])

  const signals = useMemo(
    () =>
      ctx.users
        .filter((u) => u.role === 'lead' || u.role === 'assignee')
        .map((u) => ({ user: u, signal: supportSignal(u, ctx) }))
        .filter((x) => x.signal.level === 'needs_help' || x.signal.level === 'critical')
        .sort((a, b) => b.signal.score - a.signal.score),
    [ctx],
  )

  const myRate = sla.find((r) => r.userId === me.id)
  const orgRate = sla.length
    ? sla.reduce((a, r) => a + r.onTimeRate * r.completed, 0) / Math.max(1, sla.reduce((a, r) => a + r.completed, 0))
    : 0

  const queue = useMemo(
    () =>
      live
        .map((t) => ({ t, r: riskFor(t, ctx) }))
        .sort((a, b) => b.r.score - a.r.score)
        .slice(0, 6),
    [live, ctx],
  )

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="space-y-5">
      {/* Masthead */}
      <div className="pb-1">
        <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="label mb-3">
          {greeting}, {me.name.split(' ')[0]} · {fmtDate(new Date())}
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...spring, delay: 0.05 }}
          className="display text-balance text-[30px] text-bone md:text-[46px]"
        >
          {overdue.length > 0 ? (
            <>
              {overdue.length} thing{overdue.length === 1 ? '' : 's'} slipped.{' '}
              <span className="text-[var(--text-4)]">Everything else is holding.</span>
            </>
          ) : blocked.length > 0 ? (
            <>
              Nothing is late. <span className="text-[var(--text-4)]">{blocked.length} blocked and waiting.</span>
            </>
          ) : (
            <>
              Clean board. <span className="text-[var(--text-4)]">{live.length} in flight, none past due.</span>
            </>
          )}
        </motion.h1>
      </div>

      {/* Stat row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="In flight"
          value={live.length}
          sub={`${live.reduce((a, t) => a + t.estimateHours, 0)}h of effort committed`}
          delay={0}
          onClick={() => {
            resetFilters()
            setView('board')
          }}
          aside={<Ring value={scope.length ? (scope.length - live.length) / scope.length : 0} size={38} />}
        />
        <Stat
          label="Overdue"
          value={overdue.length}
          tone={overdue.length ? TONE.red : undefined}
          delay={0.05}
          sub={
            overdue.length
              ? `Worst is ${Math.abs(daysUntil([...overdue].sort((a, b) => daysUntil(a.endDate) - daysUntil(b.endDate))[0].endDate))} days over`
              : 'Nothing past its date'
          }
          onClick={() => {
            resetFilters()
            setFilters({ onlyOverdue: true })
            setView('board')
          }}
        />
        <Stat
          label="Blocked"
          value={blocked.length}
          tone={blocked.length ? TONE.orange : undefined}
          delay={0.1}
          sub={
            blocked.length
              ? `${blocked.filter((t) => t.blockers.some((b) => !b.resolvedAt && b.side === 'client')).length} on the client side`
              : 'Nothing frozen'
          }
          onClick={() => {
            resetFilters()
            setFilters({ onlyBlocked: true })
            setView('board')
          }}
        />
        <Stat
          label={oversees ? 'Org on-time rate' : 'My on-time rate'}
          value={`${Math.round(((oversees ? orgRate : (myRate?.onTimeRate ?? 0)) || 0) * 100)}%`}
          delay={0.15}
          sub={oversees ? 'Last 6 months, all assignees' : `${myRate?.completed ?? 0} completed, ${myRate?.late ?? 0} late`}
          onClick={() => setView('reports')}
          aside={<Spark data={(oversees ? sla[0]?.trend : myRate?.trend) ?? []} width={60} height={24} tone={TONE.green} />}
        />
      </div>

      {/* Support alert — the thing upper management should see before anything else */}
      {oversees && signals.length > 0 && (
        <Card className="overflow-hidden">
          <CardHead
            title="Someone needs support"
            hint="Live read, not a retrospective"
            icon={<LifeBuoy size={13} />}
            action={
              <button onClick={() => setView('people')} className="btn-ghost btn-sm">
                Open People
              </button>
            }
          />
          <div className="divide-hair">
            {signals.slice(0, 3).map(({ user, signal }) => (
              <button
                key={user.id}
                onClick={() => {
                  resetFilters()
                  setFilters({ assigneeIds: [user.id] })
                  setView('people')
                }}
                className="flex w-full items-start gap-3 px-5 py-3.5 text-left transition-colors hover:bg-white/[0.025]"
              >
                <Avatar user={user} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="text-[13px] text-bone">{user.name}</span>
                    <span className="chip-mono" style={{ borderColor: `color-mix(in srgb, ${supportTone(signal.level)} 32%, transparent)`, color: supportTone(signal.level) }}>
                      {signal.level.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">{signal.reasons.slice(0, 2).join(' · ')}</p>
                  {signal.actions[0] && (
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--text-2)]">
                      → {signal.actions[0].label}. {signal.actions[0].detail}
                    </p>
                  )}
                </div>
                <span className="numeral shrink-0 text-[15px]" style={{ color: supportTone(signal.level) }}>
                  {signal.score}
                </span>
              </button>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        {/* Priority queue */}
        <Card className="overflow-hidden">
          <CardHead title="What needs you first" hint="Ranked by slip risk" />
          <div className="px-2 pb-3">
            {queue.length === 0 && <p className="py-10 text-center text-[12px] text-[var(--text-4)]">Nothing in flight. Enjoy it.</p>}
            {queue.map(({ t, r }, i) => {
              const assignee = ctx.users.find((u) => u.id === t.assigneeId)
              const tone = r.band === 'safe' ? TONE.green : r.band === 'watch' ? TONE.yellow : r.band === 'at_risk' ? TONE.orange : TONE.red
              return (
                <motion.button
                  key={t.id}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.04, ...spring }}
                  onClick={() => openTask(t.id)}
                  className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/[0.03]"
                >
                  <span
                    className="numeral grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[11.5px]"
                    style={{ background: `color-mix(in srgb, ${tone} 14%, transparent)`, color: tone }}
                  >
                    {r.score}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] leading-snug text-bone">{t.title}</p>
                    <p className="truncate text-[11px] text-[var(--text-4)]">
                      {DIVISION_META[t.division].label} · {STAGE_META[t.stage].label} · {r.reasons[0]}
                    </p>
                  </div>
                  <Avatar user={assignee} size={22} />
                  <span className={clsx('numeral hidden shrink-0 text-[11px] sm:block')} style={daysUntil(t.endDate) < 0 ? { color: TONE.red } : { color: 'var(--text-4)' }}>
                    {dueLabel(t.endDate)}
                  </span>
                  <ArrowUpRight size={13} className="shrink-0 text-transparent transition-colors group-hover:text-bone" />
                </motion.button>
              )
            })}
          </div>
        </Card>

        {/* Insights */}
        <Card className="overflow-hidden">
          <CardHead
            title="The Lab noticed"
            icon={<Sparkles size={13} />}
            action={
              <button onClick={() => setView('intelligence')} className="label hover:text-bone">
                All {insights.length} →
              </button>
            }
          />
          <div className="space-y-2.5 px-4 pb-4">
            {insights.slice(0, 4).map((ins, i) => (
              <motion.div
                key={ins.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08 + i * 0.05, ...spring }}
                className="card-2 relative overflow-hidden p-3.5"
              >
                <span className="absolute inset-y-0 left-0 w-[2px]" style={{ background: SEV_TONE[ins.severity] }} />
                <p className="mb-1 text-[12.5px] font-medium leading-snug text-bone">{ins.title}</p>
                <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">{ins.detail}</p>
                {ins.action?.type === 'reassign' && ins.action.payload && (
                  <button
                    className="btn-ghost btn-sm mt-2.5"
                    onClick={() => {
                      updateTask(ins.action!.payload!.taskId, { assigneeId: ins.action!.payload!.userId }, 'Reassigned on workload recommendation')
                      toast('Workload rebalanced', 'ok')
                    }}
                  >
                    {ins.action.label}
                  </button>
                )}
                {ins.action?.type === 'open' && ins.taskIds[0] && (
                  <button className="btn-ghost btn-sm mt-2.5" onClick={() => openTask(ins.taskIds[0])}>
                    {ins.action.label}
                  </button>
                )}
              </motion.div>
            ))}
            {insights.length === 0 && <p className="py-10 text-center text-[12px] text-[var(--text-4)]">Nothing worth flagging. The board is behaving.</p>}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHead title="Delivery flow" hint="12 weeks · created vs closed" />
          <div className="px-5 pb-5">
            <FlowChart data={flow} />
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHead title="Capacity, next 14 days" hint="Effort remaining ÷ weekly capacity" />
          <div className="space-y-3 px-5 pb-5">
            {loads.map((l, i) => {
              const u = ctx.users.find((x) => x.id === l.userId)!
              const tone = l.ratio > 1.15 ? TONE.red : l.ratio > 0.9 ? TONE.yellow : TONE.green
              return (
                <motion.button
                  key={l.userId}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.04 }}
                  onClick={() => {
                    resetFilters()
                    setFilters({ assigneeIds: [l.userId] })
                    setView('board')
                  }}
                  className="flex w-full items-center gap-3 text-left"
                >
                  <Avatar user={u} size={24} />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex items-baseline gap-2">
                      <span className="truncate text-[12px] text-[var(--text-2)]">{u.name}</span>
                      <span className="numeral ml-auto shrink-0 text-[11px]" style={{ color: tone }}>
                        {Math.round(l.ratio * 100)}%
                      </span>
                      <span className="numeral shrink-0 text-[10.5px] text-[var(--text-4)]">{l.hours}h</span>
                    </div>
                    <Meter value={Math.min(1.6, l.ratio) / 1.6} tone={tone} mark={0.625} delay={i * 0.04} />
                  </div>
                </motion.button>
              )
            })}
          </div>
        </Card>
      </div>

      {/* Admin nudges */}
      {me.role === 'admin' && (review.length > 0 || queued > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {review.length > 0 && (
            <Card className="flex flex-wrap items-center gap-3 p-4">
              <Dot tone={TONE.violet} />
              <p className="flex-1 text-[12.5px] leading-relaxed text-[var(--text-2)]">
                <span className="text-bone">{review.length} task{review.length === 1 ? '' : 's'}</span> finished and waiting on your approval —{' '}
                {review.reduce((a, t) => a + t.estimateHours, 0)}h of delivered work that is not counting yet.
              </p>
              <button
                className="btn-primary btn-sm"
                onClick={() => {
                  resetFilters()
                  setView('board')
                }}
              >
                Review queue
              </button>
            </Card>
          )}
          {queued > 0 && (
            <Card className="flex flex-wrap items-center gap-3 p-4">
              <Mail size={14} className="text-[var(--text-3)]" />
              <p className="flex-1 text-[12.5px] leading-relaxed text-[var(--text-2)]">
                <span className="text-bone">{queued} message{queued === 1 ? '' : 's'}</span> waiting in the outbox — reminders, follow-ups and escalations
                composed from the board.
              </p>
              <button className="btn-ghost btn-sm" onClick={() => setView('tools')}>
                Open outbox
              </button>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}

function FlowChart({ data }: { data: { label: string; done: number; created: number }[] }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.done, d.created]))
  return (
    <div>
      <div className="flex h-24 items-end gap-1.5">
        {data.map((d, i) => (
          <div key={d.label} className="group relative flex flex-1 flex-col justify-end gap-0.5">
            <motion.div
              className="w-full rounded-t-[3px] bg-white/[0.1]"
              initial={{ height: 0 }}
              animate={{ height: `${(d.created / max) * 46}%` }}
              transition={{ duration: 0.55, delay: i * 0.025, ease: [0.32, 0.72, 0, 1] }}
              title={`${d.created} created`}
            />
            <motion.div
              className="w-full rounded-b-[3px]"
              style={{ background: TONE.green }}
              initial={{ height: 0 }}
              animate={{ height: `${(d.done / max) * 46}%` }}
              transition={{ duration: 0.55, delay: i * 0.025 + 0.08, ease: [0.32, 0.72, 0, 1] }}
              title={`${d.done} closed`}
            />
            <span className="numeral pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] text-[var(--text-2)] opacity-0 transition group-hover:opacity-100">
              {d.done}/{d.created}
            </span>
          </div>
        ))}
      </div>
      <div className="label mt-4 flex items-center gap-4">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-[2px]" style={{ background: TONE.green }} /> Closed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-[2px] bg-white/[0.14]" /> Created
        </span>
        <span className="ml-auto">{data[data.length - 1]?.label}</span>
      </div>
    </div>
  )
}
