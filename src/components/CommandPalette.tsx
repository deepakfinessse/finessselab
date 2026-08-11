import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  BarChart3,
  CalendarRange,
  CornerDownLeft,
  Flame,
  Grid3x3,
  LayoutGrid,
  Mail,
  Search,
  Settings2,
  Sparkles,
  TrendingUp,
  Undo2,
  UserRound,
  Users,
} from 'lucide-react'
import clsx from 'clsx'

import { useCtx, useStore } from '@/lib/store'
import { DIVISION_META, type ViewKey } from '@/lib/types'
import { dueLabel } from '@/lib/date'
import { generateStandup, riskFor } from '@/lib/ai'
import { Dot, spring } from './ui'

type Item = {
  id: string
  label: string
  hint?: string
  icon: React.ReactNode
  group: string
  run: () => void
}

export function CommandPalette() {
  const open = useStore((s) => s.commandOpen)
  const setCommand = useStore((s) => s.setCommand)
  const setView = useStore((s) => s.setView)
  const setComposer = useStore((s) => s.setComposer)
  const openTask = useStore((s) => s.openTask)
  const setUser = useStore((s) => s.setUser)
  const setFilters = useStore((s) => s.setFilters)
  const resetFilters = useStore((s) => s.resetFilters)
  const toast = useStore((s) => s.toast)
  const undo = useStore((s) => s.undo)
  const runSweep = useStore((s) => s.runSweep)
  const queueDigests = useStore((s) => s.queueDigests)
  const users = useStore((s) => s.users)
  const tasks = useStore((s) => s.tasks)
  const me = useStore((s) => s.me())
  const history = useStore((s) => s.history)
  const ctx = useCtx()

  const [q, setQ] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setQ('')
      setCursor(0)
      setTimeout(() => inputRef.current?.focus(), 80)
    }
  }, [open])

  const items = useMemo<Item[]>(() => {
    const views: { key: ViewKey; label: string; icon: React.ReactNode }[] = [
      { key: 'pulse', label: 'Pulse', icon: <Activity size={14} /> },
      { key: 'board', label: 'Board', icon: <LayoutGrid size={14} /> },
      { key: 'timeline', label: 'Timeline', icon: <CalendarRange size={14} /> },
      { key: 'heatmap', label: 'Heatmap', icon: <Grid3x3 size={14} /> },
      { key: 'people', label: 'People', icon: <UserRound size={14} /> },
      { key: 'campaigns', label: 'Campaigns', icon: <BarChart3 size={14} /> },
      { key: 'reports', label: 'Reports', icon: <TrendingUp size={14} /> },
      { key: 'projects', label: 'Projects', icon: <Users size={14} /> },
      { key: 'intelligence', label: 'Intelligence', icon: <Sparkles size={14} /> },
      { key: 'tools', label: 'Tools & Actions', icon: <Settings2 size={14} /> },
    ]

    const lastUndoable = history.find((h) => !h.undone)

    const base: Item[] = [
      {
        id: 'new',
        label: 'New task',
        hint: 'Describe it in plain English',
        icon: <Sparkles size={14} />,
        group: 'Actions',
        run: () => {
          setCommand(false)
          setTimeout(() => setComposer(true), 120)
        },
      },
      ...(me.role === 'admin' && lastUndoable
        ? [
            {
              id: 'undo',
              label: `Undo — ${lastUndoable.label}`,
              hint: 'Reverses the last change',
              icon: <Undo2 size={14} />,
              group: 'Actions',
              run: () => {
                undo()
                setCommand(false)
              },
            },
          ]
        : []),
      {
        id: 'sweep',
        label: 'Run the notification sweep',
        hint: 'Queue every message that is due',
        icon: <Mail size={14} />,
        group: 'Actions',
        run: () => {
          const n = runSweep()
          setCommand(false)
          if (!n) toast('Nothing new to notify', 'info')
        },
      },
      {
        id: 'digest',
        label: 'Queue the weekly digests',
        hint: 'One per assignee and lead',
        icon: <Mail size={14} />,
        group: 'Actions',
        run: () => {
          queueDigests()
          setCommand(false)
          setView('tools')
        },
      },
      {
        id: 'standup',
        label: 'Copy my stand-up',
        hint: 'Generated from live task state',
        icon: <Sparkles size={14} />,
        group: 'Actions',
        run: () => {
          navigator.clipboard?.writeText(generateStandup(me.id, ctx))
          setCommand(false)
          toast('Stand-up copied to clipboard', 'info')
        },
      },
      {
        id: 'mine',
        label: 'Show only my work',
        icon: <Users size={14} />,
        group: 'Actions',
        run: () => {
          setFilters({ onlyMine: true })
          setView('board')
          setCommand(false)
        },
      },
      {
        id: 'overdue',
        label: 'Show overdue only',
        icon: <Flame size={14} />,
        group: 'Actions',
        run: () => {
          resetFilters()
          setFilters({ onlyOverdue: true })
          setView('board')
          setCommand(false)
        },
      },
      {
        id: 'blocked',
        label: 'Show blocked only',
        icon: <Flame size={14} />,
        group: 'Actions',
        run: () => {
          resetFilters()
          setFilters({ onlyBlocked: true })
          setView('board')
          setCommand(false)
        },
      },
      {
        id: 'clear',
        label: 'Clear all filters',
        icon: <Search size={14} />,
        group: 'Actions',
        run: () => {
          resetFilters()
          setCommand(false)
        },
      },
      ...views.map((v) => ({
        id: `view-${v.key}`,
        label: `Go to ${v.label}`,
        icon: v.icon,
        group: 'Navigate',
        run: () => {
          setView(v.key)
          setCommand(false)
        },
      })),
      ...users.map((u) => ({
        id: `user-${u.id}`,
        label: `View as ${u.name}`,
        hint: `${u.role} · ${u.title}`,
        icon: <UserRound size={14} />,
        group: 'Identity',
        run: () => {
          setUser(u.id)
          setCommand(false)
          toast(`Now viewing as ${u.name} (${u.role})`, 'info')
        },
      })),
    ]

    const needle = q.trim().toLowerCase()
    const taskItems: Item[] = tasks
      .filter((t) => !t.archived)
      .filter((t) => (needle ? `${t.title} ${t.code} ${t.division}`.toLowerCase().includes(needle) : false))
      .sort((a, b) => riskFor(b, ctx).score - riskFor(a, ctx).score)
      .slice(0, 6)
      .map((t) => ({
        id: `task-${t.id}`,
        label: t.title,
        hint: `${DIVISION_META[t.division].label} · ${dueLabel(t.endDate)}`,
        icon: <Dot tone={DIVISION_META[t.division].tone} />,
        group: 'Tasks',
        run: () => {
          setCommand(false)
          setTimeout(() => openTask(t.id), 100)
        },
      }))

    const filtered = needle ? base.filter((i) => `${i.label} ${i.hint ?? ''}`.toLowerCase().includes(needle)) : base.filter((i) => i.group !== 'Identity')

    return [...taskItems, ...filtered]
  }, [q, tasks, users, ctx, me.id, me.role, history, setCommand, setComposer, setFilters, setUser, setView, openTask, resetFilters, toast, undo, runSweep, queueDigests])

  useEffect(() => setCursor(0), [q])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCommand(false)
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setCursor((c) => Math.min(items.length - 1, c + 1))
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setCursor((c) => Math.max(0, c - 1))
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        items[cursor]?.run()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, items, cursor, setCommand])

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${cursor}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  let lastGroup = ''

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[95] flex items-start justify-center px-4 pt-[12vh]">
          <motion.div className="absolute inset-0 bg-black/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setCommand(false)} />
          <motion.div
            className="veil relative z-10 w-full max-w-xl overflow-hidden rounded-2xl"
            initial={{ y: -14, scale: 0.98, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: -8, scale: 0.99, opacity: 0 }}
            transition={spring}
          >
            <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-3.5">
              <Search size={15} className="shrink-0 text-[var(--text-4)]" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search tasks, jump to a view, run an action…"
                className="flex-1 bg-transparent text-[13.5px] text-bone outline-none placeholder:text-[var(--text-4)]"
              />
              <kbd className="label hidden shrink-0 rounded border border-white/[0.08] px-1.5 py-0.5 md:block">ESC</kbd>
            </div>

            <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-1.5">
              {items.length === 0 && <p className="px-3 py-8 text-center text-[12px] text-[var(--text-4)]">Nothing matches “{q}”</p>}
              {items.map((item, i) => {
                const showGroup = item.group !== lastGroup
                lastGroup = item.group
                return (
                  <div key={item.id}>
                    {showGroup && <div className="label px-3 pb-1 pt-3">{item.group}</div>}
                    <button
                      data-idx={i}
                      onMouseEnter={() => setCursor(i)}
                      onClick={item.run}
                      className={clsx('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors', cursor === i ? 'bg-white/[0.07]' : 'hover:bg-white/[0.03]')}
                    >
                      <span className="grid w-4 shrink-0 place-items-center text-[var(--text-3)]">{item.icon}</span>
                      <span className="min-w-0 flex-1 truncate text-[13px] text-bone">{item.label}</span>
                      {item.hint && <span className="hidden shrink-0 text-[11px] text-[var(--text-4)] md:block">{item.hint}</span>}
                      {cursor === i && <CornerDownLeft size={11} className="shrink-0 text-[var(--text-3)]" />}
                    </button>
                  </div>
                )
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
