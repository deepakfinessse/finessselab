import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import clsx from 'clsx'

import { useStore, useVisibleTasks } from '@/lib/store'
import { DIVISIONS, DIVISION_META, STAGES, STAGE_META, TONE, type Task } from '@/lib/types'
import { addDays, daysBetween, daysUntil, fmtDate, startOfDay } from '@/lib/date'
import { Avatar, Card, Segmented } from '@/components/ui'

type Mode = 'due' | 'status' | 'load'

/** Intensity → colour. Red for overdue, amber for the approaching edge, teal for healthy. */
/** Intensity → colour. One tone per meaning, opacity carries the magnitude. */
function cellStyle(count: number, max: number, kind: 'risk' | 'warn' | 'good' | 'info') {
  if (count === 0) return { background: 'rgba(255,255,255,0.025)' }
  const t = Math.min(1, count / Math.max(1, max))
  const tone = { risk: TONE.red, warn: TONE.yellow, good: TONE.green, info: TONE.blue }[kind]
  return { background: `color-mix(in srgb, ${tone} ${Math.round(18 + t * 62)}%, transparent)` }
}

export function Heatmap() {
  const tasks = useVisibleTasks()
  const users = useStore((s) => s.users)
  const openTask = useStore((s) => s.openTask)
  const setFilters = useStore((s) => s.setFilters)
  const resetFilters = useStore((s) => s.resetFilters)
  const setView = useStore((s) => s.setView)

  const [mode, setMode] = useState<Mode>('due')
  const [hover, setHover] = useState<{ label: string; tasks: Task[]; x: number; y: number } | null>(null)

  // Only people who actually carry work appear as rows.
  const people = users.filter((u) => u.role === 'lead' || u.role === 'assignee')
  const start = useMemo(() => startOfDay(addDays(new Date(), -13)), [])
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(start, i)), [start])

  /** Due-date density per person per day. */
  const dueGrid = useMemo(() => {
    const grid = new Map<string, Task[]>()
    for (const t of tasks) {
      if (t.stage === 'completed') continue
      const idx = daysBetween(start, t.endDate)
      if (idx < 0 || idx >= days.length) continue
      const key = `${t.assigneeId}:${idx}`
      grid.set(key, [...(grid.get(key) ?? []), t])
    }
    return grid
  }, [tasks, start, days.length])

  /** Active-work density: a task occupies every day between start and end. */
  const loadGrid = useMemo(() => {
    const grid = new Map<string, Task[]>()
    for (const t of tasks) {
      if (t.stage === 'completed') continue
      const s = Math.max(0, daysBetween(start, t.startDate))
      const e = Math.min(days.length - 1, daysBetween(start, t.endDate))
      for (let i = s; i <= e; i++) {
        const key = `${t.assigneeId}:${i}`
        grid.set(key, [...(grid.get(key) ?? []), t])
      }
    }
    return grid
  }, [tasks, start, days.length])

  const statusGrid = useMemo(() => {
    const grid = new Map<string, Task[]>()
    for (const t of tasks) {
      const key = `${t.division}:${t.stage}`
      grid.set(key, [...(grid.get(key) ?? []), t])
    }
    return grid
  }, [tasks])

  const activeGrid = mode === 'load' ? loadGrid : dueGrid
  const maxCell = Math.max(1, ...[...activeGrid.values()].map((v) => v.length))
  const maxStatus = Math.max(1, ...[...statusGrid.values()].map((v) => v.length))

  return (
    <div className="space-y-4" onMouseLeave={() => setHover(null)}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'due', label: 'Due dates' },
            { value: 'load', label: 'Active load' },
            { value: 'status', label: 'Status matrix' },
          ]}
        />
        <p className="label ml-auto">
          {mode === 'due'
            ? 'Where the deadlines pile up'
            : mode === 'load'
              ? 'Who is carrying what, day by day'
              : 'Division × stage distribution'}
        </p>
      </div>

      {mode !== 'status' ? (
        <Card className="overflow-hidden p-0">
          <div className="scroll-x overflow-x-auto">
            <div className="min-w-max p-4">
              {/* Month ruler */}
              <div className="mb-1 flex pl-[150px]">
                {days.map((d, i) => {
                  const first = d.getDate() === 1 || i === 0
                  return (
                    <div key={+d} className="w-[18px] shrink-0">
                      {first && (
                        <span className="label whitespace-nowrap">
                          {d.toLocaleDateString('en-GB', { month: 'short' })}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Day ruler */}
              <div className="mb-2 flex pl-[150px]">
                {days.map((d) => {
                  const isToday = daysBetween(d, new Date()) === 0
                  return (
                    <div key={+d} className="w-[18px] shrink-0 text-center">
                      <span
                        className={clsx(
                          'numeral text-[9.5px]',
                          isToday ? 'text-bone' : d.getDay() === 0 || d.getDay() === 6 ? 'text-[var(--text-4)]' : 'text-[var(--text-3)]',
                        )}
                      >
                        {d.getDate()}
                      </span>
                    </div>
                  )
                })}
              </div>

              {people.map((u, row) => (
                <div key={u.id} className="mb-1 flex items-center">
                  <div className="flex w-[150px] shrink-0 items-center gap-2 pr-3">
                    <Avatar user={u} size={20} />
                    <span className="truncate text-[12px] text-[var(--text-2)]">{u.name}</span>
                  </div>
                  {days.map((d, col) => {
                    const key = `${u.id}:${col}`
                    const cell = activeGrid.get(key) ?? []
                    const past = daysUntil(d) < 0
                    const soon = daysUntil(d) >= 0 && daysUntil(d) <= 3
                    const tone = past && cell.length ? 'risk' : soon && cell.length ? 'warn' : mode === 'load' ? 'info' : 'good'
                    return (
                      <motion.button
                        key={+d}
                        initial={{ opacity: 0, scale: 0.6 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: (row * 6 + col) * 0.001, duration: 0.3 }}
                        whileHover={{ scale: 1.35, zIndex: 20 }}
                        onMouseEnter={(e) =>
                          cell.length &&
                          setHover({
                            label: `${u.name.split(' ')[0]} · ${fmtDate(d)}`,
                            tasks: cell,
                            x: e.clientX,
                            y: e.clientY,
                          })
                        }
                        onClick={() => {
                          if (!cell.length) return
                          if (cell.length === 1) openTask(cell[0].id)
                          else {
                            resetFilters()
                            setFilters({ assigneeIds: [u.id] })
                            setView('board')
                          }
                        }}
                        className="mr-[2px] h-[16px] w-[16px] shrink-0 rounded-[3px] transition-colors"
                        style={cellStyle(cell.length, maxCell, tone as 'risk')}
                      />
                    )
                  })}
                </div>
              ))}

              {/* Legend */}
              <div className="label mt-6 flex flex-wrap items-center gap-5 pl-[150px]">
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-[3px]" style={cellStyle(maxCell, maxCell, 'risk')} /> Overdue
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-[3px]" style={cellStyle(maxCell, maxCell, 'warn')} /> Due ≤3 days
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-[3px]" style={cellStyle(maxCell, maxCell, mode === 'load' ? 'info' : 'good')} />{' '}
                  Scheduled
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-[3px]" style={cellStyle(0, maxCell, 'good')} /> Clear
                </span>
              </div>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="scroll-x overflow-x-auto">
            <div className="min-w-max p-5">
              <div className="mb-2 flex pl-[170px]">
                {STAGES.map((s) => (
                  <div key={s} className="w-[92px] shrink-0 px-1 text-center">
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em]" style={{ color: STAGE_META[s].tone }}>
                      {STAGE_META[s].short}
                    </span>
                  </div>
                ))}
                <div className="w-[70px] shrink-0 text-center">
                  <span className="label">Total</span>
                </div>
              </div>

              {DIVISIONS.map((d, row) => {
                const rowTotal = STAGES.reduce((a, s) => a + (statusGrid.get(`${d}:${s}`)?.length ?? 0), 0)
                if (rowTotal === 0) return null
                return (
                  <div key={d} className="mb-1.5 flex items-center">
                    <div className="flex w-[170px] shrink-0 items-center gap-2 pr-3">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ background: DIVISION_META[d].tone }}
                      />
                      <span className="truncate text-[12px] text-[var(--text-2)]">{DIVISION_META[d].label}</span>
                    </div>
                    {STAGES.map((s, col) => {
                      const cell = statusGrid.get(`${d}:${s}`) ?? []
                      const overdueCount = cell.filter((t) => t.stage !== 'completed' && daysUntil(t.endDate) < 0).length
                      return (
                        <motion.button
                          key={s}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: (row * 5 + col) * 0.012 }}
                          whileHover={{ scale: 1.04 }}
                          onClick={() => {
                            if (!cell.length) return
                            resetFilters()
                            setFilters({ divisions: [d] })
                            setView('board')
                          }}
                          className="mr-1.5 grid h-[42px] w-[86px] shrink-0 place-items-center rounded-lg transition-colors"
                          style={cellStyle(cell.length, maxStatus, overdueCount ? 'risk' : s === 'completed' ? 'good' : 'info')}
                        >
                          <span className="numeral text-[14px] text-bone">{cell.length || ''}</span>
                          {overdueCount > 0 && (
                            <span className="numeral text-[9px]" style={{ color: TONE.red }}>{overdueCount} late</span>
                          )}
                        </motion.button>
                      )
                    })}
                    <div className="grid w-[70px] shrink-0 place-items-center">
                      <span className="numeral text-[12px] text-[var(--text-3)]">{rowTotal}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </Card>
      )}

      {/* Floating tooltip */}
      {hover && (
        <div
          className="veil pointer-events-none fixed z-[70] max-w-xs rounded-2xl p-3.5"
          style={{ left: Math.min(hover.x + 14, window.innerWidth - 280), top: hover.y + 14 }}
        >
          <p className="label mb-2">{hover.label}</p>
          {hover.tasks.slice(0, 5).map((t) => (
            <p key={t.id} className="truncate text-[11.5px] leading-relaxed text-[var(--text-2)]">
              · {t.title}
            </p>
          ))}
          {hover.tasks.length > 5 && (
            <p className="label mt-1.5">+{hover.tasks.length - 5} more</p>
          )}
        </div>
      )}
    </div>
  )
}
