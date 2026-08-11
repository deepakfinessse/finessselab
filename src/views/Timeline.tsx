import { useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { GripVertical, Lock } from 'lucide-react'
import clsx from 'clsx'

import { useCtx, useStore, useVisibleTasks } from '@/lib/store'
import { DIVISION_META, PRIORITY_META, TONE, type Task } from '@/lib/types'
import { addDays, daysBetween, daysUntil, fmtDate, iso, startOfDay } from '@/lib/date'
import { Avatar, Card, Segmented, spring } from '@/components/ui'
import { riskFor } from '@/lib/ai'

const DAY_W = 30
const ROW_H = 34

export function Timeline() {
  const tasks = useVisibleTasks()
  const users = useStore((s) => s.users)
  const projects = useStore((s) => s.projects)
  const role = useStore((s) => s.role())
  const openTask = useStore((s) => s.openTask)
  const updateTask = useStore((s) => s.updateTask)
  const ctx = useCtx()

  const [groupBy, setGroupBy] = useState<'assignee' | 'project' | 'division'>('assignee')
  const [span, setSpan] = useState<'30' | '60' | '90'>('60')
  const scrollRef = useRef<HTMLDivElement>(null)

  const days = Number(span)
  const origin = useMemo(() => startOfDay(addDays(new Date(), -Math.round(days * 0.25))), [days])
  const canEdit = role === 'admin'

  const grid = useMemo(() => Array.from({ length: days }, (_, i) => addDays(origin, i)), [origin, days])

  const groups = useMemo(() => {
    const live = tasks.filter((t) => t.stage !== 'completed' || daysUntil(t.endDate) > -30)
    const map = new Map<string, { label: string; sub?: string; userId?: string; tone: string; tasks: Task[] }>()

    for (const t of live) {
      let key: string
      let label: string
      let sub: string | undefined
      let tone: string
      let userId: string | undefined

      if (groupBy === 'assignee') {
        const u = users.find((x) => x.id === t.assigneeId)
        key = t.assigneeId
        label = u?.name ?? 'Unassigned'
        sub = u?.title
        tone = TONE.slate
        userId = u?.id
      } else if (groupBy === 'project') {
        const p = projects.find((x) => x.id === t.projectId)
        key = t.projectId
        label = p?.name ?? '—'
        sub = p?.client
        tone = TONE.slate
      } else {
        key = t.division
        label = DIVISION_META[t.division].label
        sub = DIVISION_META[t.division].blurb
        tone = DIVISION_META[t.division].tone
      }

      if (!map.has(key)) map.set(key, { label, sub, tone, userId, tasks: [] })
      map.get(key)!.tasks.push(t)
    }

    return [...map.values()]
      .map((g) => ({ ...g, tasks: g.tasks.sort((a, b) => +new Date(a.startDate) - +new Date(b.startDate)) }))
      .sort((a, b) => b.tasks.length - a.tasks.length)
  }, [tasks, groupBy, users, projects])

  const todayOffset = daysBetween(origin, new Date()) * DAY_W

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          size="sm"
          value={groupBy}
          onChange={setGroupBy}
          options={[
            { value: 'assignee', label: 'By person' },
            { value: 'project', label: 'By project' },
            { value: 'division', label: 'By division' },
          ]}
        />
        <Segmented
          size="sm"
          value={span}
          onChange={setSpan}
          options={[
            { value: '30', label: '30d' },
            { value: '60', label: '60d' },
            { value: '90', label: '90d' },
          ]}
        />
        <p className="label ml-auto hidden md:block">
          {canEdit ? 'Drag a bar to move dates · drag the edge to resize' : 'Dates are admin-controlled'}
          {!canEdit && <Lock size={9} className="ml-1.5 inline" />}
        </p>
      </div>

      <Card className="overflow-hidden">
        <div ref={scrollRef} className="scroll-x overflow-x-auto">
          <div style={{ width: days * DAY_W + 200, minWidth: '100%' }}>
            {/* Date ruler */}
            <div className="sticky top-0 z-20 flex border-b border-white/[0.055] bg-ink-950/85 backdrop-blur-xl">
              <div className="sticky left-0 z-30 w-[200px] shrink-0 border-r border-white/[0.07] bg-ink-950/95 px-4 py-2.5 backdrop-blur-xl">
                <span className="label">{groupBy === 'assignee' ? 'Assignee' : groupBy === 'project' ? 'Project' : 'Division'}</span>
              </div>
              <div className="relative flex">
                {grid.map((d) => {
                  const isToday = daysBetween(d, new Date()) === 0
                  const weekend = d.getDay() === 0 || d.getDay() === 6
                  const first = d.getDate() === 1
                  return (
                    <div
                      key={+d}
                      className={clsx(
                        'shrink-0 border-r border-white/[0.03] py-2 text-center',
                        weekend && 'bg-white/[0.018]',
                        first && 'border-l border-white/10',
                      )}
                      style={{ width: DAY_W }}
                    >
                      <div
                        className={clsx(
                          'numeral text-[10px] leading-none',
                          isToday ? 'text-bone' : weekend ? 'text-[var(--text-4)]' : 'text-[var(--text-3)]',
                        )}
                      >
                        {d.getDate()}
                      </div>
                      <div className="mt-1 font-mono text-[8px] uppercase leading-none text-[var(--text-4)]">
                        {d.toLocaleDateString('en-GB', { weekday: 'narrow' })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Rows */}
            <div className="relative">
              {/* Today line */}
              <div
                className="pointer-events-none absolute top-0 z-10 h-full w-px bg-white/30"
                style={{ left: 200 + todayOffset + DAY_W / 2 }}
              >
                <span className="absolute -left-[3px] top-0 h-1.5 w-1.5 rounded-full bg-bone" />
              </div>

              {groups.map((g) => (
                <div key={g.label} className="flex border-b border-white/[0.04] last:border-0">
                  <div className="sticky left-0 z-10 flex w-[200px] shrink-0 items-center gap-2 border-r border-white/[0.07] bg-ink-950/95 px-4 py-3 backdrop-blur-xl">
                    {g.userId ? (
                      <Avatar user={users.find((u) => u.id === g.userId)} size={22} />
                    ) : (
                      <span className="h-[5px] w-[5px] shrink-0 rounded-full" style={{ background: g.tone }} />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-[12px] text-[var(--text-2)]">{g.label}</p>
                      <p className="label truncate">{g.tasks.length} tasks</p>
                    </div>
                  </div>

                  <div className="relative flex-1" style={{ minHeight: g.tasks.length * ROW_H + 12, paddingTop: 6 }}>
                    {/* weekend banding */}
                    <div className="pointer-events-none absolute inset-0 flex">
                      {grid.map((d) => (
                        <div
                          key={+d}
                          className={clsx('shrink-0', (d.getDay() === 0 || d.getDay() === 6) && 'bg-white/[0.014]')}
                          style={{ width: DAY_W }}
                        />
                      ))}
                    </div>

                    {g.tasks.map((t, i) => (
                      <Bar
                        key={t.id}
                        task={t}
                        top={i * ROW_H + 6}
                        origin={origin}
                        days={days}
                        canEdit={canEdit}
                        risk={riskFor(t, ctx).score}
                        onOpen={() => openTask(t.id)}
                        onShift={(dStart, dEnd) =>
                          updateTask(t.id, {
                            startDate: iso(addDays(t.startDate, dStart)),
                            endDate: iso(addDays(t.endDate, dEnd)),
                          })
                        }
                      />
                    ))}
                  </div>
                </div>
              ))}

              {groups.length === 0 && (
                <p className="py-16 text-center text-[12px] text-[var(--text-4)]">Nothing scheduled in this window.</p>
              )}
            </div>
          </div>
        </div>
      </Card>
    </div>
  )
}

function Bar({
  task,
  top,
  origin,
  days,
  canEdit,
  risk,
  onOpen,
  onShift,
}: {
  task: Task
  top: number
  origin: Date
  days: number
  canEdit: boolean
  risk: number
  onOpen: () => void
  onShift: (dStart: number, dEnd: number) => void
}) {
  const startIdx = daysBetween(origin, task.startDate)
  const endIdx = daysBetween(origin, task.endDate)
  const clampedStart = Math.max(0, startIdx)
  const clampedEnd = Math.min(days - 1, endIdx)
  const [dragging, setDragging] = useState(false)

  if (clampedEnd < 0 || clampedStart > days - 1) return null

  const width = Math.max(DAY_W, (clampedEnd - clampedStart + 1) * DAY_W)
  const div = DIVISION_META[task.division]
  const overdue = task.stage !== 'completed' && daysUntil(task.endDate) < 0
  const done = task.stage === 'completed'

  return (
    <motion.div
      className={clsx('absolute z-[5] flex h-[26px] items-center', canEdit && 'cursor-grab active:cursor-grabbing')}
      style={{ left: clampedStart * DAY_W + 1, width: width - 2, top }}
      drag={canEdit ? 'x' : false}
      dragMomentum={false}
      dragElastic={0.04}
      whileDrag={{ scale: 1.02, zIndex: 40 }}
      onDragStart={() => setDragging(true)}
      onDragEnd={(_, info) => {
        setDragging(false)
        const shift = Math.round(info.offset.x / DAY_W)
        if (shift !== 0) onShift(shift, shift)
      }}
      onClick={() => !dragging && onOpen()}
      transition={spring}
    >
      <div
        className={clsx(
          'relative flex h-full w-full items-center gap-1.5 overflow-hidden rounded-[7px] px-2',
          'border backdrop-blur-md transition-shadow',
          dragging && 'shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)]',
        )}
        style={{
          background: done
            ? 'rgba(255,255,255,0.035)'
            : `linear-gradient(100deg, color-mix(in srgb, ${div.tone} 26%, transparent), color-mix(in srgb, ${div.tone} 10%, transparent))`,
          borderColor: overdue
            ? `color-mix(in srgb, ${TONE.red} 55%, transparent)`
            : `color-mix(in srgb, ${div.tone} 30%, transparent)`,
          opacity: done ? 0.42 : 1,
        }}
        title={`${task.title} — ${fmtDate(task.startDate)} → ${fmtDate(task.endDate)}`}
      >
        <span
          className="absolute inset-y-0 left-0 w-[2px]"
          style={{ background: PRIORITY_META[task.priority].tone }}
        />
        {canEdit && <GripVertical size={9} className="shrink-0 text-[var(--text-4)]" />}
        <span className="truncate text-[11px] leading-none text-bone">{task.title}</span>
        {risk >= 45 && !done && (
          <span className="numeral ml-auto shrink-0 text-[9px]" style={{ color: TONE.red }}>{risk}</span>
        )}

        {/* Resize handle — end date only, matching the admin-controlled model */}
        {canEdit && (
          <motion.span
            className="absolute inset-y-0 right-0 w-2 cursor-ew-resize"
            drag="x"
            dragMomentum={false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.5}
            onClick={(e) => e.stopPropagation()}
            onDragEnd={(e, info) => {
              e.stopPropagation()
              const shift = Math.round(info.offset.x / DAY_W)
              if (shift !== 0) onShift(0, shift)
            }}
          >
            <span className="absolute inset-y-1.5 right-[3px] w-[2px] rounded-full bg-white/25" />
          </motion.span>
        )}
      </div>
    </motion.div>
  )
}
