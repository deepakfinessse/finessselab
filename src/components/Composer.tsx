import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Wand2 } from 'lucide-react'
import clsx from 'clsx'

import { Modal, Avatar, Pill, spring } from './ui'
import { useCtx, useStore } from '@/lib/store'
import { parseQuickAdd, classifyDivision } from '@/lib/ai'
import { DIVISION_META, PRIORITY_META, type Division, type Priority } from '@/lib/types'
import { fmtDateFull, fmtInput, iso } from '@/lib/date'

const EXAMPLES = [
  'Technical SEO crawl audit for Arcline by friday !high 10h',
  'Rebuild PMax asset groups for Lumen next week @veer',
  'Urgent: client legal escalation on Meridian review responses tomorrow',
  'Design launch key visual system for Lumen in 5 days 14h @kabir',
]

export function Composer() {
  const open = useStore((s) => s.composerOpen)
  const setComposer = useStore((s) => s.setComposer)
  const createTask = useStore((s) => s.createTask)
  const openTaskFn = useStore((s) => s.openTask)
  const projects = useStore((s) => s.projects)
  const users = useStore((s) => s.users)
  const ctx = useCtx()

  const [raw, setRaw] = useState('')
  const [placeholder, setPlaceholder] = useState(EXAMPLES[0])
  const [overrides, setOverrides] = useState<{
    division?: Division
    priority?: Priority
    projectId?: string
    assigneeId?: string
    endDate?: string
  }>({})
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!open) {
      setRaw('')
      setOverrides({})
      return
    }
    setPlaceholder(EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)])
    setTimeout(() => inputRef.current?.focus(), 120)
  }, [open])

  const draft = useMemo(() => (raw.trim() ? parseQuickAdd(raw, ctx) : null), [raw, ctx])
  const divisionGuesses = useMemo(() => (raw.trim() ? classifyDivision(raw).slice(0, 3) : []), [raw])

  const final = draft
    ? {
        ...draft,
        division: overrides.division ?? draft.division,
        priority: overrides.priority ?? draft.priority,
        projectId: overrides.projectId ?? draft.projectId ?? projects[0]?.id,
        assigneeId: overrides.assigneeId ?? draft.assigneeId,
        endDate: overrides.endDate ?? draft.endDate,
      }
    : null

  function submit() {
    if (!final || !final.title.trim()) return
    const task = createTask({
      title: final.title,
      description: '',
      division: final.division ?? 'SEO',
      projectId: final.projectId,
      assigneeId: final.assigneeId,
      collaboratorIds: final.collaboratorIds,
      priority: final.priority,
      startDate: final.startDate,
      endDate: final.endDate,
      estimateHours: final.estimateHours,
      aiNotes: [
        `Parsed from: "${raw.trim()}"`,
        final.priorityReason,
        final.dateReason,
        final.division ? `Division inferred with ${Math.round(final.divisionConfidence * 100)}% confidence` : '',
      ].filter(Boolean),
    })
    setComposer(false)
    if (task) setTimeout(() => openTaskFn(task.id), 260)
  }

  return (
    <Modal open={open} onClose={() => setComposer(false)} width={680}>
      <div className="p-5 md:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Wand2 size={13} className="text-[var(--text-3)]" />
          <span className="label">Describe the task — The Lab structures it</span>
        </div>

        <textarea
          ref={inputRef}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          rows={2}
          placeholder={placeholder}
          className="display w-full resize-none bg-transparent text-[19px] leading-snug text-bone outline-none placeholder:text-[var(--text-4)]"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
        />

        <AnimatePresence mode="wait">
          {final ? (
            <motion.div key="parsed" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={spring} className="mt-5 space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {final.tokens.map((t, i) => (
                  <motion.span
                    key={`${t.kind}-${t.value}-${i}`}
                    initial={{ opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: i * 0.04, ...spring }}
                    className="chip-mono"
                  >
                    {t.label}: {t.value}
                  </motion.span>
                ))}
              </div>

              <div className="card p-4">
                <div className="label mb-2">Title</div>
                <p className="mb-5 text-[15px] font-medium leading-snug tracking-[-0.02em] text-bone">{final.title}</p>

                <div className="grid gap-5 md:grid-cols-2">
                  <div>
                    <div className="label mb-2">Division</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(divisionGuesses.length ? divisionGuesses.map((g) => g.division) : (['SEO', 'CONTENT_PROJECTS', 'WEB_DEVELOPMENT'] as Division[])).map((d) => {
                        const g = divisionGuesses.find((x) => x.division === d)
                        return (
                          <Pill
                            key={d}
                            active={final.division === d}
                            tone={DIVISION_META[d].tone}
                            title={g ? `Matched: ${g.hits.join(', ')}` : undefined}
                            onClick={() => setOverrides((o) => ({ ...o, division: d }))}
                          >
                            {DIVISION_META[d].label}
                            {g && <span className="numeral opacity-60">{Math.round(g.confidence * 100)}%</span>}
                          </Pill>
                        )
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="label mb-2">Priority</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
                        <Pill key={p} active={final.priority === p} tone={PRIORITY_META[p].tone} onClick={() => setOverrides((o) => ({ ...o, priority: p }))}>
                          {PRIORITY_META[p].label}
                        </Pill>
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] italic text-[var(--text-4)]">{final.priorityReason}</p>
                  </div>

                  <div>
                    <div className="label mb-2">Project</div>
                    <select value={final.projectId} onChange={(e) => setOverrides((o) => ({ ...o, projectId: e.target.value }))} className="field appearance-none">
                      {projects.map((p) => (
                        <option key={p.id} value={p.id} className="bg-ink-850">
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="label mb-2">Due date</div>
                    <input type="date" value={fmtInput(final.endDate)} onChange={(e) => setOverrides((o) => ({ ...o, endDate: iso(new Date(e.target.value)) }))} className="field" />
                    <p className="mt-2 text-[11px] italic text-[var(--text-4)]">{final.dateReason}</p>
                  </div>
                </div>

                <div className="mt-5 border-t border-white/[0.055] pt-4">
                  <div className="label mb-2">Routed to</div>
                  <div className="flex flex-wrap gap-1.5">
                    {users
                      .filter((u) => u.role === 'assignee' || u.role === 'lead')
                      .map((u) => {
                        const on = final.assigneeId === u.id
                        const covers = final.division ? u.divisions.includes(final.division) : true
                        return (
                          <button
                            key={u.id}
                            onClick={() => setOverrides((o) => ({ ...o, assigneeId: u.id }))}
                            title={covers ? undefined : `${u.name} does not cover this division`}
                            className={clsx(
                              'flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-2.5 text-[11px] transition-all',
                              on ? 'border-white/25 bg-white/[0.08] text-bone' : 'border-white/[0.07] text-[var(--text-4)] hover:text-[var(--text-2)]',
                              !covers && 'opacity-45',
                            )}
                          >
                            <Avatar user={u} size={16} />
                            {u.name.split(' ')[0]}
                          </button>
                        )
                      })}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <p className="flex-1 text-[11px] leading-relaxed text-[var(--text-4)]">
                  Lands in <span className="text-[var(--text-2)]">Open</span>, due <span className="text-[var(--text-2)]">{fmtDateFull(final.endDate)}</span>. An assignment
                  email queues immediately; dates and priority stay admin-editable.
                </p>
                <button className="btn-primary" onClick={submit} disabled={!final.title.trim()}>
                  Create <ArrowRight size={13} />
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div key="hints" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-6 space-y-2">
              <div className="label mb-2">Try one of these</div>
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => setRaw(ex)}
                  className="block w-full rounded-xl border border-white/[0.05] bg-white/[0.02] px-3.5 py-2.5 text-left text-[12.5px] text-[var(--text-3)] transition-all hover:border-white/[0.14] hover:text-bone"
                >
                  {ex}
                </button>
              ))}
              <p className="label pt-2">@person · #project · !priority · dates · 8h estimates</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Modal>
  )
}
