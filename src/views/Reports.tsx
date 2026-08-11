import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Copy, Download, Sparkles, TrendingDown, TrendingUp } from 'lucide-react'

import { useCtx, useStore } from '@/lib/store'
import { slaByUser, generateStandup, generateClientUpdate, throughput } from '@/lib/ai'
import { DIVISION_META, TONE, type Task } from '@/lib/types'
import { addDays, daysBetween, fmtDate, monthKey, monthLabel } from '@/lib/date'
import { Avatar, Card, Meter, Ring, Segmented, Spark, spring } from '@/components/ui'

export function Reports() {
  const ctx = useCtx()
  const users = useStore((s) => s.users)
  const projects = useStore((s) => s.projects)
  const toast = useStore((s) => s.toast)

  const [tab, setTab] = useState<'sla' | 'monthly' | 'briefs'>('sla')

  const sla = useMemo(() => slaByUser(ctx), [ctx])
  const flow = useMemo(() => throughput(ctx, 12), [ctx])

  /** Month × assignee completion history — the flowchart's monthly SLA report. */
  const monthly = useMemo(() => {
    const keys: string[] = []
    for (let i = 5; i >= 0; i--) keys.push(monthKey(addDays(new Date(), -i * 30)))
    const rows = users
      .filter((u) => u.role === 'lead' || u.role === 'assignee' || u.role === 'collaborator')
      .map((u) => {
        const cells = keys.map((k) => {
          const done = ctx.tasks.filter(
            (t) => t.assigneeId === u.id && t.completedAt && monthKey(t.completedAt) === k,
          )
          const onTime = done.filter((t) => daysBetween(t.slaDueAt ?? t.endDate, t.completedAt!) <= 0).length
          return { key: k, total: done.length, onTime, late: done.length - onTime, tasks: done }
        })
        return { user: u, cells, total: cells.reduce((a, c) => a + c.total, 0) }
      })
      .filter((r) => r.total > 0)
    return { keys, rows }
  }, [ctx, users])

  const orgTotals = useMemo(() => {
    const done = ctx.tasks.filter((t) => t.stage === 'completed' && t.completedAt)
    const onTime = done.filter((t) => daysBetween(t.slaDueAt ?? t.endDate, t.completedAt!) <= 0)
    const late = done.filter((t) => daysBetween(t.slaDueAt ?? t.endDate, t.completedAt!) > 0)
    const avgLate = late.length
      ? late.reduce((a, t) => a + daysBetween(t.slaDueAt ?? t.endDate, t.completedAt!), 0) / late.length
      : 0
    const cycle = done.length
      ? done.reduce((a, t) => a + Math.max(0, daysBetween(t.createdAt, t.completedAt!)), 0) / done.length
      : 0
    return {
      done: done.length,
      onTime: onTime.length,
      late: late.length,
      rate: done.length ? onTime.length / done.length : 0,
      avgLate: Math.round(avgLate * 10) / 10,
      cycle: Math.round(cycle),
    }
  }, [ctx.tasks])

  function copy(text: string, label: string) {
    navigator.clipboard?.writeText(text)
    toast(`${label} copied`, 'info')
  }

  function exportCsv() {
    const header = ['Assignee', 'Completed', 'On time', 'Late', 'On-time rate', 'Avg days late', 'Active now']
    const rows = sla.map((r) => {
      const u = users.find((x) => x.id === r.userId)!
      return [u.name, r.completed, r.onTime, r.late, `${Math.round(r.onTimeRate * 100)}%`, r.avgDaysLate, r.activeNow]
    })
    const csv = [header, ...rows].map((r) => r.join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `the-lab-sla-${fmtDate(new Date()).replace(' ', '-')}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast('SLA report exported', 'ok')
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'sla', label: 'Delivery SLA' },
            { value: 'monthly', label: 'Monthly history' },
            { value: 'briefs', label: 'Generated briefs' },
          ]}
        />
        {tab !== 'briefs' && (
          <button className="btn-ghost ml-auto" onClick={exportCsv}>
            <Download size={12} /> Export CSV
          </button>
        )}
      </div>

      {tab === 'sla' && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4">
              <div className="label mb-2">On-time rate</div>
              <div className="flex items-end justify-between">
                <span className="numeral text-[30px] text-bone">{Math.round(orgTotals.rate * 100)}%</span>
                <Ring value={orgTotals.rate} size={42} tone={orgTotals.rate > 0.75 ? TONE.green : TONE.yellow} />
              </div>
              <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">
                {orgTotals.onTime} of {orgTotals.done} completions landed on or before the due date
              </p>
            </Card>
            <Card className="p-4">
              <div className="label mb-2">Late completions</div>
              <span className="numeral text-[30px]" style={{ color: TONE.yellow }}>{orgTotals.late}</span>
              <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">Average overrun of {orgTotals.avgLate} days when a task slips</p>
            </Card>
            <Card className="p-4">
              <div className="label mb-2">Cycle time</div>
              <span className="numeral text-[30px] text-bone">
                {orgTotals.cycle}
                <span className="ml-1 text-[15px] text-[var(--text-4)]">days</span>
              </span>
              <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">Created → completed, averaged across all closed work</p>
            </Card>
            <Card className="p-4">
              <div className="label mb-2">Weekly throughput</div>
              <span className="numeral text-[30px] text-bone">
                {Math.round(flow.slice(-4).reduce((a, f) => a + f.done, 0) / 4)}
              </span>
              <p className="mt-2.5 text-[11.5px] text-[var(--text-3)]">Tasks closed per week, 4-week rolling average</p>
            </Card>
          </div>

          <Card className="overflow-hidden p-0">
            <div className="border-b border-white/[0.07] px-5 py-3.5">
              <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">Assignee scorecard</h2>
              <p className="mt-1 text-[11.5px] text-[var(--text-3)]">
                Six months of completion history. On-time is measured against the due date at the moment of completion,
                so later date edits cannot rewrite the record.
              </p>
            </div>
            <div className="scroll-x overflow-x-auto">
              <table className="w-full min-w-[720px] text-left">
                <thead>
                  <tr className="border-b border-white/[0.05]">
                    {['Assignee', 'Completed', 'On time', 'Late', 'On-time rate', 'Avg overrun', 'Trend', 'Active'].map(
                      (h) => (
                        <th key={h} className="label px-5 py-3">
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {sla.map((r, i) => {
                    const u = users.find((x) => x.id === r.userId)!
                    const tone = r.onTimeRate >= 0.85 ? TONE.green : r.onTimeRate >= 0.65 ? TONE.yellow : TONE.red
                    return (
                      <motion.tr
                        key={r.userId}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.05, ...spring }}
                        className="border-b border-white/[0.03] transition-colors last:border-0 hover:bg-white/[0.02]"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar user={u} size={26} />
                            <div className="min-w-0">
                              <p className="truncate text-[12.5px] text-bone">{u.name}</p>
                              <p className="label truncate">
                                {u.divisions.map((d) => DIVISION_META[d].label).join(' · ')}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="numeral px-5 py-3 text-[12.5px] text-[var(--text-2)]">{r.completed}</td>
                        <td className="numeral px-5 py-3 text-[12.5px]" style={{ color: TONE.green }}>{r.onTime}</td>
                        <td className="numeral px-5 py-3 text-[12.5px]" style={{ color: TONE.red }}>{r.late}</td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-16">
                              <Meter value={r.onTimeRate} tone={tone} delay={i * 0.05} />
                            </div>
                            <span
                              className="numeral text-[11.5px]"
                              style={{ color: r.completed ? tone : 'rgba(255,255,255,0.2)' }}
                            >
                              {r.completed ? `${Math.round(r.onTimeRate * 100)}%` : '—'}
                            </span>
                          </div>
                        </td>
                        <td className="numeral px-5 py-3 text-[12.5px] text-[var(--text-3)]">
                          {r.avgDaysLate ? `${r.avgDaysLate}d` : '—'}
                        </td>
                        <td className="px-5 py-3">
                          <Spark data={r.trend} tone={tone} width={72} height={22} />
                        </td>
                        <td className="px-5 py-3">
                          <span className="chip">{r.activeNow}</span>
                        </td>
                      </motion.tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {tab === 'monthly' && (
        <Card className="overflow-hidden p-0">
          <div className="border-b border-white/[0.07] px-5 py-3.5">
            <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">Monthly completion history</h2>
            <p className="mt-1 text-[11.5px] text-[var(--text-3)]">
              Each cell splits into on-time and overdue. Hover a bar to see the underlying tasks.
            </p>
          </div>
          <div className="scroll-x overflow-x-auto p-5">
            <div className="min-w-max">
              <div className="mb-3 flex pl-[190px]">
                {monthly.keys.map((k) => (
                  <div key={k} className="w-[104px] shrink-0 text-center">
                    <span className="label">{monthLabel(k)}</span>
                  </div>
                ))}
              </div>
              {monthly.rows.map((row, i) => {
                const max = Math.max(1, ...row.cells.map((c) => c.total))
                return (
                  <motion.div
                    key={row.user.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.06, ...spring }}
                    className="mb-2 flex items-center border-b border-white/[0.03] pb-2 last:border-0"
                  >
                    <div className="flex w-[190px] shrink-0 items-center gap-2.5 pr-4">
                      <Avatar user={row.user} size={24} />
                      <div className="min-w-0">
                        <p className="truncate text-[12px] text-[var(--text-2)]">{row.user.name}</p>
                        <p className="label">{row.total} closed</p>
                      </div>
                    </div>
                    {row.cells.map((c) => (
                      <div key={c.key} className="group relative w-[104px] shrink-0 px-2">
                        <div className="flex h-[46px] items-end gap-1">
                          <div className="flex flex-1 flex-col justify-end">
                            <motion.div
                              className="w-full rounded-t-[3px]" style={{ background: TONE.green }}
                              initial={{ height: 0 }}
                              animate={{ height: `${(c.onTime / max) * 100}%` }}
                              transition={{ duration: 0.7, delay: i * 0.06 }}
                            />
                          </div>
                          <div className="flex flex-1 flex-col justify-end">
                            <motion.div
                              className="w-full rounded-t-[3px]" style={{ background: TONE.red }}
                              initial={{ height: 0 }}
                              animate={{ height: `${(c.late / max) * 100}%` }}
                              transition={{ duration: 0.7, delay: i * 0.06 + 0.05 }}
                            />
                          </div>
                        </div>
                        <p className="numeral mt-1.5 text-center text-[10px] text-[var(--text-4)]">
                          {c.total ? `${c.onTime}/${c.total}` : '—'}
                        </p>
                        {c.total > 0 && (
                          <div className="veil pointer-events-none absolute bottom-full left-1/2 z-40 mb-1 w-56 -translate-x-1/2 rounded-xl p-3 opacity-0 transition-opacity group-hover:opacity-100">
                            <p className="label mb-1.5">
                              {monthLabel(c.key)} — {c.onTime} on time, {c.late} late
                            </p>
                            {c.tasks.slice(0, 4).map((t: Task) => (
                              <p key={t.id} className="truncate text-[11px] text-[var(--text-3)]">
                                · {t.title}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </motion.div>
                )
              })}
              <div className="label mt-5 flex items-center gap-5 pl-[190px]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-[2px]" style={{ background: TONE.green }} /> On time
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-[2px]" style={{ background: TONE.red }} /> Overdue
                </span>
              </div>
            </div>
          </div>
        </Card>
      )}

      {tab === 'briefs' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4 md:p-5">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles size={13} className="text-[var(--text-3)]" />
              <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">Stand-ups</h2>
              <span className="label ml-auto">Composed from live state</span>
            </div>
            <div className="space-y-2.5">
              {users
                .filter((u) => u.role === 'lead' || u.role === 'assignee')
                .map((u) => {
                  const text = generateStandup(u.id, ctx)
                  return (
                    <details key={u.id} className="group card-2">
                      <summary className="flex cursor-pointer list-none items-center gap-2.5 p-3">
                        <Avatar user={u} size={24} />
                        <span className="flex-1 text-[12.5px] text-[var(--text-2)]">{u.name}</span>
                        <button
                          onClick={(e) => {
                            e.preventDefault()
                            copy(text, `${u.name.split(' ')[0]}'s stand-up`)
                          }}
                          className="text-[var(--text-4)] transition hover:text-bone"
                        >
                          <Copy size={12} />
                        </button>
                      </summary>
                      <pre className="whitespace-pre-wrap border-t border-white/[0.05] px-3.5 py-3.5 font-sans text-[11.5px] leading-relaxed text-[var(--text-3)]">
                        {text}
                      </pre>
                    </details>
                  )
                })}
            </div>
          </Card>

          <Card className="p-4 md:p-5">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles size={13} className="text-[var(--text-3)]" />
              <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">Client status updates</h2>
              <span className="label ml-auto">Ready to send</span>
            </div>
            <div className="space-y-2.5">
              {projects.map((p) => {
                const text = generateClientUpdate(p.id, ctx)
                return (
                  <details key={p.id} className="group card-2">
                    <summary className="flex cursor-pointer list-none items-center gap-2.5 p-3">
                      <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-white/30" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] text-[var(--text-2)]">{p.name}</p>
                        <p className="label truncate">{p.client}</p>
                      </div>
                      <button
                        onClick={(e) => {
                          e.preventDefault()
                          copy(text, `${p.client} update`)
                        }}
                        className="text-[var(--text-4)] transition hover:text-bone"
                      >
                        <Copy size={12} />
                      </button>
                    </summary>
                    <pre className="whitespace-pre-wrap border-t border-white/[0.05] px-3.5 py-3.5 font-sans text-[11.5px] leading-relaxed text-[var(--text-3)]">
                      {text}
                    </pre>
                  </details>
                )
              })}
            </div>
          </Card>

          <Card className="p-4 md:p-5 lg:col-span-2">
            <div className="mb-3 flex items-center gap-2">
              {orgTotals.rate >= 0.75 ? (
                <TrendingUp size={13} style={{ color: TONE.green }} />
              ) : (
                <TrendingDown size={13} style={{ color: TONE.yellow }} />
              )}
              <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">Where the time actually goes</h2>
            </div>
            <DivisionBreakdown />
          </Card>
        </div>
      )}
    </div>
  )
}

function DivisionBreakdown() {
  const tasks = useCtx().tasks

  const rows = useMemo(() => {
    const map = new Map<string, { hours: number; count: number; late: number }>()
    for (const t of tasks) {
      const cur = map.get(t.division) ?? { hours: 0, count: 0, late: 0 }
      cur.hours += t.estimateHours
      cur.count += 1
      if (t.completedAt && daysBetween(t.slaDueAt ?? t.endDate, t.completedAt) > 0) cur.late += 1
      map.set(t.division, cur)
    }
    return [...map.entries()]
      .map(([d, v]) => ({ division: d as keyof typeof DIVISION_META, ...v }))
      .sort((a, b) => b.hours - a.hours)
  }, [tasks])

  const max = Math.max(1, ...rows.map((r) => r.hours))

  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <motion.div
          key={r.division}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: i * 0.04 }}
          className="flex items-center gap-3"
        >
          <span className="w-[150px] shrink-0 truncate text-[12px] text-[var(--text-2)]">
            {DIVISION_META[r.division].label}
          </span>
          <div className="flex-1">
            <Meter value={r.hours / max} tone={DIVISION_META[r.division].tone} height={6} delay={i * 0.04} />
          </div>
          <span className="numeral w-14 shrink-0 text-right text-[11px] text-[var(--text-3)]">{r.hours}h</span>
          <span
            className="numeral w-16 shrink-0 text-right text-[11px]"
            style={{ color: r.late ? TONE.red : 'var(--text-4)' }}
          >
            {r.late ? `${r.late} late` : '—'}
          </span>
        </motion.div>
      ))}
    </div>
  )
}
