import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CalendarRange,
  Check,
  ChevronDown,
  Command,
  Filter,
  Grid3x3,
  Info,
  LayoutGrid,
  Mail,
  Plus,
  Search,
  Settings2,
  Sparkles,
  TrendingUp,
  Undo2,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import clsx from 'clsx'

import { useStore } from '@/lib/store'
import { DIVISIONS, DIVISION_META, PRIORITY_META, TONE, type Priority, type ViewKey } from '@/lib/types'
import { Avatar, Dot, spring } from '@/components/ui'
import { TaskSheet } from '@/components/TaskSheet'
import { Composer } from '@/components/Composer'
import { CommandPalette } from '@/components/CommandPalette'
import { Pulse } from '@/views/Pulse'
import { Board } from '@/views/Board'
import { Timeline } from '@/views/Timeline'
import { Heatmap } from '@/views/Heatmap'
import { People } from '@/views/People'
import { Reports } from '@/views/Reports'
import { Campaigns } from '@/views/Campaigns'
import { Projects } from '@/views/Projects'
import { Intelligence } from '@/views/Intelligence'
import { Tools } from '@/views/Tools'

const NAV: { key: ViewKey; label: string; icon: typeof Activity; group: 'work' | 'insight' | 'admin' }[] = [
  { key: 'pulse', label: 'Pulse', icon: Activity, group: 'work' },
  { key: 'board', label: 'Board', icon: LayoutGrid, group: 'work' },
  { key: 'timeline', label: 'Timeline', icon: CalendarRange, group: 'work' },
  { key: 'heatmap', label: 'Heatmap', icon: Grid3x3, group: 'work' },
  { key: 'people', label: 'People', icon: UserRound, group: 'insight' },
  { key: 'campaigns', label: 'Campaigns', icon: BarChart3, group: 'insight' },
  { key: 'reports', label: 'Reports', icon: TrendingUp, group: 'insight' },
  { key: 'intelligence', label: 'Intelligence', icon: Sparkles, group: 'insight' },
  { key: 'projects', label: 'Projects', icon: Users, group: 'admin' },
  { key: 'tools', label: 'Tools', icon: Settings2, group: 'admin' },
]

const MOBILE_NAV: ViewKey[] = ['pulse', 'board', 'people', 'campaigns', 'tools']

export default function App() {
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const setCommand = useStore((s) => s.setCommand)
  const setComposer = useStore((s) => s.setComposer)
  const undo = useStore((s) => s.undo)
  const runSweep = useStore((s) => s.runSweep)
  const me = useStore((s) => s.me())
  const [booted, setBooted] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setBooted(true), 820)
    return () => clearTimeout(t)
  }, [])

  // Notifications sweep on boot, then every few minutes while the app is open.
  useEffect(() => {
    const first = setTimeout(() => runSweep({ silent: true }), 1400)
    const iv = setInterval(() => runSweep({ silent: true }), 4 * 60 * 1000)
    return () => {
      clearTimeout(first)
      clearInterval(iv)
    }
  }, [runSweep])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommand(true)
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault()
        undo()
        return
      }

      const { composerOpen, commandOpen, openTaskId } = useStore.getState()
      if (typing || composerOpen || commandOpen || openTaskId) return

      if (e.key === 'n' || e.key === 'c') {
        e.preventDefault()
        setComposer(true)
      }
      if (e.key === '/') {
        e.preventDefault()
        setCommand(true)
      }
      const idx = Number(e.key)
      if (e.key.length === 1 && idx >= 1 && idx <= NAV.length) setView(NAV[idx - 1].key)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setCommand, setComposer, setView, undo])

  return (
    <div className="relative flex min-h-dvh flex-col md:flex-row">
      <Curtain done={booted} />

      {/* Desktop rail */}
      <aside className="sticky top-0 z-40 hidden h-dvh w-[74px] shrink-0 flex-col border-r border-white/[0.055] bg-ink-1000/40 py-5 backdrop-blur-xl md:flex xl:w-[208px] xl:px-3.5">
        <button onClick={() => setView('pulse')} className="mb-7 flex items-center gap-2.5 px-2" title="The Lab">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-bone text-[15px] font-semibold tracking-[-0.04em] text-ink-950">
            L
          </span>
          <span className="hidden min-w-0 text-left xl:block">
            <span className="block text-[13px] font-medium leading-none tracking-[-0.03em] text-bone">THE LAB</span>
            <span className="label mt-1 block">Finessse Interactive</span>
          </span>
        </button>

        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-1.5 xl:px-0">
          {NAV.map((n, i) => {
            const active = view === n.key
            const Icon = n.icon
            const newGroup = i > 0 && NAV[i - 1].group !== n.group
            return (
              <div key={n.key}>
                {newGroup && <div className="my-2 h-px bg-white/[0.05] xl:mx-2" />}
                <button
                  onClick={() => setView(n.key)}
                  title={n.label}
                  className={clsx(
                    'relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 transition-colors',
                    active ? 'text-ink-950' : 'text-[var(--text-3)] hover:text-bone',
                  )}
                >
                  {active && <motion.span layoutId="navpill" className="absolute inset-0 rounded-xl bg-bone" transition={spring} />}
                  <Icon size={16} className="relative mx-auto shrink-0 xl:mx-0" strokeWidth={active ? 2.1 : 1.8} />
                  <span className="relative hidden text-[12.5px] font-medium xl:block">{n.label}</span>
                </button>
              </div>
            )
          })}
        </nav>

        <div className="mt-3 px-1.5 xl:px-0">
          <OutboxBadge />
          <RoleSwitcher />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <FilterBar />

        <main className="relative z-10 min-h-0 flex-1 px-4 pb-28 pt-5 md:px-7 md:pb-12 md:pt-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={view}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
            >
              {view === 'pulse' && <Pulse />}
              {view === 'board' && <Board />}
              {view === 'timeline' && <Timeline />}
              {view === 'heatmap' && <Heatmap />}
              {view === 'people' && <People />}
              {view === 'campaigns' && <Campaigns />}
              {view === 'reports' && <Reports />}
              {view === 'projects' && <Projects />}
              {view === 'intelligence' && <Intelligence />}
              {view === 'tools' && <Tools />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <MobileNav />
      <TaskSheet />
      <Composer />
      <CommandPalette />
      <Toasts />
      {me.role === 'exec' && <ExecBanner />}
    </div>
  )
}

/* ─── Chrome ─────────────────────────────────────────────────── */

function TopBar() {
  const filters = useStore((s) => s.filters)
  const setFilters = useStore((s) => s.setFilters)
  const setCommand = useStore((s) => s.setCommand)
  const setComposer = useStore((s) => s.setComposer)
  const undo = useStore((s) => s.undo)
  const history = useStore((s) => s.history)
  const view = useStore((s) => s.view)
  const role = useStore((s) => s.role())
  const [filterOpen, setFilterOpen] = useState(false)

  const label = NAV.find((n) => n.key === view)?.label ?? ''
  const canUndo = role === 'admin' && history.some((h) => !h.undone)

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center gap-2 border-b border-white/[0.055] bg-ink-950/70 px-4 py-3 backdrop-blur-xl md:px-7">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-bone text-[13px] font-semibold text-ink-950 md:hidden">L</span>
        <h1 className="hidden text-[13px] font-medium tracking-[-0.02em] text-[var(--text-2)] md:block">{label}</h1>

        <div className="relative ml-auto flex min-w-0 flex-1 items-center md:ml-5 md:max-w-sm">
          <Search size={13} className="absolute left-3.5 shrink-0 text-[var(--text-4)]" />
          <input
            value={filters.query}
            onChange={(e) => setFilters({ query: e.target.value })}
            placeholder="Search tasks…"
            className="w-full rounded-full border border-white/[0.06] bg-black/25 py-2 pl-9 pr-3 text-[12.5px] text-bone outline-none transition-all placeholder:text-[var(--text-4)] focus:border-white/20"
          />
          {filters.query && (
            <button onClick={() => setFilters({ query: '' })} className="absolute right-3 text-[var(--text-4)] hover:text-bone">
              <X size={12} />
            </button>
          )}
        </div>

        {canUndo && (
          <button
            onClick={() => undo()}
            title={`Undo — ${history.find((h) => !h.undone)?.label ?? ''} (⌘Z)`}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/[0.06] bg-white/[0.03] text-[var(--text-3)] transition hover:text-bone"
          >
            <Undo2 size={14} />
          </button>
        )}

        <button
          onClick={() => setFilterOpen((v) => !v)}
          className={clsx(
            'relative grid h-8 w-8 shrink-0 place-items-center rounded-full border transition-all',
            filterOpen || activeFilterCount(filters) > 0 ? 'border-white/25 bg-white/[0.09] text-bone' : 'border-white/[0.06] bg-white/[0.03] text-[var(--text-3)] hover:text-bone',
          )}
          title="Filters"
        >
          <Filter size={13} />
          {activeFilterCount(filters) > 0 && (
            <span className="numeral absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-bone text-[9px] text-ink-950">
              {activeFilterCount(filters)}
            </span>
          )}
        </button>

        <button
          onClick={() => setCommand(true)}
          className="label hidden shrink-0 items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.03] px-3 py-2 transition hover:text-bone md:flex"
        >
          <Command size={11} /> K
        </button>

        {role !== 'collaborator' && role !== 'exec' && (
          <button onClick={() => setComposer(true)} className="btn-primary shrink-0 !px-3.5 md:!px-4">
            <Plus size={14} />
            <span className="hidden md:inline">New</span>
          </button>
        )}

        <div className="md:hidden">
          <RoleSwitcher compact />
        </div>
      </header>

      <AnimatePresence>
        {filterOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.32, 0.72, 0, 1] }}
            className="relative z-30 overflow-hidden border-b border-white/[0.055] bg-ink-950/60 backdrop-blur-xl"
          >
            <FilterPanel onClose={() => setFilterOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

function activeFilterCount(f: ReturnType<typeof useStore.getState>['filters']) {
  return (
    f.projectIds.length + f.divisions.length + f.assigneeIds.length + f.priorities.length + (f.onlyMine ? 1 : 0) + (f.onlyBlocked ? 1 : 0) + (f.onlyOverdue ? 1 : 0)
  )
}

function FilterPanel({ onClose }: { onClose: () => void }) {
  const filters = useStore((s) => s.filters)
  const setFilters = useStore((s) => s.setFilters)
  const resetFilters = useStore((s) => s.resetFilters)
  const projects = useStore((s) => s.projects)
  const users = useStore((s) => s.users)

  const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  return (
    <div className="space-y-5 px-4 py-4 md:px-7">
      <div className="flex flex-wrap gap-2">
        <Chip active={filters.onlyMine} onClick={() => setFilters({ onlyMine: !filters.onlyMine })}>
          My work
        </Chip>
        <Chip active={filters.onlyOverdue} tone={TONE.red} onClick={() => setFilters({ onlyOverdue: !filters.onlyOverdue })}>
          Overdue
        </Chip>
        <Chip active={filters.onlyBlocked} tone={TONE.orange} onClick={() => setFilters({ onlyBlocked: !filters.onlyBlocked })}>
          Blocked
        </Chip>
        <button onClick={() => resetFilters()} className="btn-quiet btn-sm">
          Clear all
        </button>
        <button onClick={onClose} className="btn-quiet btn-sm ml-auto">
          <ChevronDown size={13} />
        </button>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        <div>
          <div className="label mb-2">Project</div>
          <div className="flex flex-wrap gap-1.5">
            {projects.map((p) => (
              <Chip key={p.id} active={filters.projectIds.includes(p.id)} onClick={() => setFilters({ projectIds: toggle(filters.projectIds, p.id) })}>
                {p.client}
              </Chip>
            ))}
          </div>
        </div>

        <div>
          <div className="label mb-2">Assignee</div>
          <div className="flex flex-wrap gap-1.5">
            {users
              .filter((u) => u.role === 'lead' || u.role === 'assignee')
              .map((u) => (
                <Chip key={u.id} active={filters.assigneeIds.includes(u.id)} onClick={() => setFilters({ assigneeIds: toggle(filters.assigneeIds, u.id) })}>
                  {u.name.split(' ')[0]}
                </Chip>
              ))}
          </div>
        </div>

        <div>
          <div className="label mb-2">Priority</div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
              <Chip key={p} active={filters.priorities.includes(p)} tone={PRIORITY_META[p].tone} onClick={() => setFilters({ priorities: toggle(filters.priorities, p) })}>
                {PRIORITY_META[p].label}
              </Chip>
            ))}
          </div>
        </div>
      </div>

      <div>
        <div className="label mb-2">Division</div>
        <div className="flex flex-wrap gap-1.5">
          {DIVISIONS.map((d) => (
            <Chip key={d} active={filters.divisions.includes(d)} tone={DIVISION_META[d].tone} onClick={() => setFilters({ divisions: toggle(filters.divisions, d) })}>
              {DIVISION_META[d].label}
            </Chip>
          ))}
        </div>
      </div>
    </div>
  )
}

function Chip({ active, onClick, children, tone }: { active: boolean; onClick: () => void; children: React.ReactNode; tone?: string }) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-all',
        active ? 'border-transparent text-ink-950' : 'border-white/[0.07] bg-white/[0.025] text-[var(--text-3)] hover:text-bone',
      )}
      style={active ? { background: tone ?? TONE.bone } : undefined}
    >
      {children}
      {active && <Check size={10} />}
    </button>
  )
}

function FilterBar() {
  const filters = useStore((s) => s.filters)
  const setFilters = useStore((s) => s.setFilters)
  const resetFilters = useStore((s) => s.resetFilters)
  const projects = useStore((s) => s.projects)
  const users = useStore((s) => s.users)
  const count = activeFilterCount(filters)

  if (count === 0) return null

  const chips: { key: string; label: string; clear: () => void }[] = [
    ...filters.projectIds.map((id) => ({ key: `p${id}`, label: projects.find((p) => p.id === id)?.client ?? '', clear: () => setFilters({ projectIds: filters.projectIds.filter((x) => x !== id) }) })),
    ...filters.divisions.map((d) => ({ key: `d${d}`, label: DIVISION_META[d].label, clear: () => setFilters({ divisions: filters.divisions.filter((x) => x !== d) }) })),
    ...filters.assigneeIds.map((id) => ({ key: `u${id}`, label: users.find((u) => u.id === id)?.name.split(' ')[0] ?? '', clear: () => setFilters({ assigneeIds: filters.assigneeIds.filter((x) => x !== id) }) })),
    ...filters.priorities.map((p) => ({ key: `pr${p}`, label: PRIORITY_META[p].label, clear: () => setFilters({ priorities: filters.priorities.filter((x) => x !== p) }) })),
    ...(filters.onlyMine ? [{ key: 'mine', label: 'My work', clear: () => setFilters({ onlyMine: false }) }] : []),
    ...(filters.onlyOverdue ? [{ key: 'od', label: 'Overdue', clear: () => setFilters({ onlyOverdue: false }) }] : []),
    ...(filters.onlyBlocked ? [{ key: 'bl', label: 'Blocked', clear: () => setFilters({ onlyBlocked: false }) }] : []),
  ]

  return (
    <div className="no-scrollbar relative z-20 flex items-center gap-1.5 overflow-x-auto border-b border-white/[0.04] px-4 py-2 md:px-7">
      {chips.map((c) => (
        <motion.button
          key={c.key}
          layout
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.94 }}
          onClick={c.clear}
          className="chip shrink-0 hover:text-bone"
        >
          {c.label}
          <X size={10} />
        </motion.button>
      ))}
      <button onClick={() => resetFilters()} className="btn-quiet btn-sm shrink-0">
        Clear
      </button>
    </div>
  )
}

function OutboxBadge() {
  const queued = useStore((s) => s.outbox.filter((m) => m.status === 'queued').length)
  const setView = useStore((s) => s.setView)
  if (!queued) return null
  return (
    <button
      onClick={() => setView('tools')}
      className="mb-2 flex w-full items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-left transition hover:border-white/20"
      title={`${queued} messages waiting to send`}
    >
      <Mail size={14} className="shrink-0 text-[var(--text-2)]" />
      <span className="hidden min-w-0 flex-1 xl:block">
        <span className="block truncate text-[11.5px] text-bone">{queued} queued</span>
        <span className="label">Outbox</span>
      </span>
      <span className="numeral text-[11px] text-[var(--text-3)] xl:hidden">{queued}</span>
    </button>
  )
}

function RoleSwitcher({ compact = false }: { compact?: boolean }) {
  const users = useStore((s) => s.users)
  const me = useStore((s) => s.me())
  const setUser = useStore((s) => s.setUser)
  const [open, setOpen] = useState(false)

  return (
    <div className="relative">
      <button onClick={() => setOpen((v) => !v)} className={clsx('flex w-full items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-white/[0.05]', compact && 'px-0')}>
        <Avatar user={me} size={30} />
        {!compact && (
          <span className="hidden min-w-0 flex-1 text-left xl:block">
            <span className="block truncate text-[11.5px] text-[var(--text-2)]">{me.name}</span>
            <span className="label">{me.role}</span>
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.99 }}
              transition={spring}
              className={clsx('veil absolute z-[61] max-h-[70vh] w-64 overflow-y-auto rounded-2xl p-2', compact ? 'right-0 top-full mt-2' : 'bottom-full left-0 mb-2')}
            >
              <div className="flex items-start gap-2 px-2.5 pb-2 pt-1.5">
                <Info size={11} className="mt-0.5 shrink-0 text-[var(--text-4)]" />
                <p className="text-[11px] leading-relaxed text-[var(--text-4)]">Switch identity to see how role-based access changes the interface.</p>
              </div>
              {users.map((u) => (
                <button
                  key={u.id}
                  onClick={() => {
                    setUser(u.id)
                    setOpen(false)
                  }}
                  className={clsx('flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors', me.id === u.id ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]')}
                >
                  <Avatar user={u} size={26} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] text-bone">{u.name}</p>
                    <p className="label truncate">
                      {u.role} · {u.title}
                    </p>
                  </div>
                  {me.id === u.id && <Check size={12} className="shrink-0 text-bone" />}
                </button>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

function MobileNav() {
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)

  return (
    <nav className="veil fixed inset-x-3 bottom-3 z-[70] flex items-center justify-around rounded-2xl px-1 py-1.5 pb-safe md:hidden">
      {MOBILE_NAV.map((key) => {
        const item = NAV.find((n) => n.key === key)!
        const Icon = item.icon
        const active = view === key
        return (
          <button key={key} onClick={() => setView(key)} className={clsx('relative flex flex-1 flex-col items-center gap-1 rounded-xl py-2 transition-colors', active ? 'text-bone' : 'text-[var(--text-4)]')}>
            {active && <motion.span layoutId="mobilenav" className="absolute inset-0 rounded-xl bg-white/[0.08]" transition={spring} />}
            <Icon size={17} className="relative" strokeWidth={active ? 2.1 : 1.7} />
            <span className="label relative !tracking-[0.08em]">{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

function Toasts() {
  const toasts = useStore((s) => s.toasts)
  const dismiss = useStore((s) => s.dismissToast)
  const undo = useStore((s) => s.undo)
  const role = useStore((s) => s.role())

  const tone = {
    ok: { color: TONE.green, icon: <Check size={12} /> },
    warn: { color: TONE.yellow, icon: <AlertTriangle size={12} /> },
    error: { color: TONE.red, icon: <X size={12} /> },
    info: { color: TONE.blue, icon: <Info size={12} /> },
  }

  return (
    <div className="pointer-events-none fixed bottom-24 left-1/2 z-[100] flex w-[min(92vw,430px)] -translate-x-1/2 flex-col gap-2 md:bottom-6 md:left-auto md:right-6 md:translate-x-0">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={spring}
            className="veil pointer-events-auto flex items-start gap-2.5 rounded-2xl px-4 py-3 text-left"
          >
            <span className="mt-px shrink-0" style={{ color: tone[t.tone].color }}>
              {tone[t.tone].icon}
            </span>
            <span className="flex-1 text-[12.5px] leading-relaxed text-[var(--text-2)]">{t.message}</span>
            {t.undoId && role === 'admin' && (
              <button
                onClick={() => {
                  undo(t.undoId)
                  dismiss(t.id)
                }}
                className="shrink-0 text-[11.5px] font-medium text-bone underline decoration-white/30 underline-offset-2 hover:decoration-white"
              >
                Undo
              </button>
            )}
            <button onClick={() => dismiss(t.id)} className="shrink-0 text-[var(--text-4)] hover:text-bone">
              <X size={12} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

function ExecBanner() {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[75] flex justify-center pt-1">
      <span className="chip-mono pointer-events-auto" style={{ borderColor: `color-mix(in srgb, ${TONE.violet} 34%, transparent)`, color: TONE.violet }}>
        <Dot tone={TONE.violet} /> Executive view — read only
      </span>
    </div>
  )
}

function Curtain({ done }: { done: boolean }) {
  return (
    <AnimatePresence>
      {!done && (
        <motion.div
          className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-ink-950"
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5, ease: [0.32, 0.72, 0, 1] }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.45 }}
            className="grid h-12 w-12 place-items-center rounded-2xl bg-bone text-[19px] font-semibold tracking-[-0.05em] text-ink-950"
          >
            L
          </motion.div>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="label mt-5 !tracking-[0.4em]">
            The Lab
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
