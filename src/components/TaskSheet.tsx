import { useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  FileText,
  Link2,
  Lock,
  Mail,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import clsx from 'clsx'

import {
  DIVISION_META,
  PRIORITY_META,
  RULE_META,
  STAGES,
  STAGE_META,
  TONE,
  type BlockerSide,
  type Priority,
  type Stage,
} from '@/lib/types'
import { can, denyReason, useCtx, useLedDivisions, useStore } from '@/lib/store'
import { fmtDateFull, fmtInput, relative, dueLabel, daysUntil, iso } from '@/lib/date'
import { draftEscalation, riskFor, suggestPriority, suggestSchedule, suggestSubtasks } from '@/lib/ai'
import { composeFor, pendingFor } from '@/lib/notify'
import { Avatar, Card, Dot, Pill, Sheet, Tag, spring } from './ui'

const RISK_TONE: Record<string, string> = {
  safe: TONE.green,
  watch: TONE.yellow,
  at_risk: TONE.orange,
  critical: TONE.red,
}

export function TaskSheet() {
  const openTaskId = useStore((s) => s.openTaskId)
  const openTask = useStore((s) => s.openTask)
  const task = useStore((s) => s.tasks.find((t) => t.id === s.openTaskId))
  const users = useStore((s) => s.users)
  const projects = useStore((s) => s.projects)
  const me = useStore((s) => s.me())
  const ledDivisions = useLedDivisions()
  const notifyCtx = useStore((s) => s.notifyCtx)
  const role = me.role
  const ctx = useCtx()

  const updateTask = useStore((s) => s.updateTask)
  const moveStage = useStore((s) => s.moveStage)
  const approve = useStore((s) => s.approve)
  const requestRevisions = useStore((s) => s.requestRevisions)
  const deleteTask = useStore((s) => s.deleteTask)
  const addBlocker = useStore((s) => s.addBlocker)
  const resolveBlocker = useStore((s) => s.resolveBlocker)
  const addComment = useStore((s) => s.addComment)
  const addAttachment = useStore((s) => s.addAttachment)
  const removeAttachment = useStore((s) => s.removeAttachment)
  const toast = useStore((s) => s.toast)

  const [tab, setTab] = useState<'detail' | 'assist' | 'signals' | 'activity'>('detail')
  const [comment, setComment] = useState('')
  const [blockerOpen, setBlockerOpen] = useState(false)
  const [blockerSide, setBlockerSide] = useState<BlockerSide>('internal')
  const [blockerText, setBlockerText] = useState('')
  const [linkText, setLinkText] = useState('')
  const [revisionNote, setRevisionNote] = useState('')
  const [revisionOpen, setRevisionOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const project = projects.find((p) => p.id === task?.projectId)
  const assignee = users.find((u) => u.id === task?.assigneeId)
  const risk = useMemo(() => (task ? riskFor(task, ctx) : null), [task, ctx])
  const prioSuggestion = useMemo(() => (task ? suggestPriority(task, ctx) : null), [task, ctx])
  const dateSuggestion = useMemo(() => (task ? suggestSchedule(task) : null), [task])
  const checklist = useMemo(() => (task ? suggestSubtasks(task) : []), [task])
  const escalation = useMemo(() => (task ? draftEscalation(task, ctx) : ''), [task, ctx])
  const upcoming = useMemo(() => (task ? pendingFor(task, notifyCtx()) : []), [task, notifyCtx])

  if (!task) return <Sheet open={false} onClose={() => openTask(null)} children={null} />

  const permCtx = { task, userId: me.id, ledDivisions }
  const openBlocker = task.blockers.find((b) => !b.resolvedAt)
  const canDates = can(role, 'edit_dates', permCtx)
  const canPriority = can(role, 'edit_priority', permCtx)
  const canAssign = can(role, 'reassign', permCtx)
  const canAdvance = role === 'admin' || can(role, 'advance', permCtx)
  const canEditCore = role === 'admin' || can(role, 'edit_core', permCtx)
  const div = DIVISION_META[task.division]
  const allowedStages: Stage[] = STAGES.filter((s) => (s === 'completed' ? role === 'admin' : true))

  function copy(text: string, label: string) {
    navigator.clipboard?.writeText(text)
    toast(`${label} copied to clipboard`, 'info')
  }

  return (
    <Sheet
      open={Boolean(openTaskId)}
      onClose={() => openTask(null)}
      width={560}
      title={
        <div className="flex items-center gap-2">
          <Dot tone={div.tone} />
          <span className="text-[11.5px] text-[var(--text-2)]">{div.label}</span>
          <span className="label">{task.code}</span>
          {project && <span className="truncate text-[11px] text-[var(--text-4)]">· {project.client}</span>}
        </div>
      }
    >
      <div className="space-y-5 pb-10">
        {/* Title block */}
        <div>
          <input
            defaultValue={task.title}
            key={task.id}
            disabled={!canEditCore}
            onBlur={(e) => e.target.value !== task.title && updateTask(task.id, { title: e.target.value }, 'Title updated')}
            className="display w-full bg-transparent text-[22px] text-bone outline-none disabled:cursor-not-allowed"
          />
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--text-3)]">
            <Avatar user={assignee} size={18} />
            <span>{assignee?.name}</span>
            <span className="text-[var(--text-4)]">·</span>
            <span style={daysUntil(task.endDate) < 0 && task.stage !== 'completed' ? { color: TONE.red } : undefined}>
              {task.stage === 'completed' ? `closed ${relative(task.completedAt ?? task.updatedAt)}` : dueLabel(task.endDate)}
            </span>
            <span className="text-[var(--text-4)]">·</span>
            <span className="numeral">{task.estimateHours}h</span>
            {(task.revisionCount ?? 0) > 0 && (
              <>
                <span className="text-[var(--text-4)]">·</span>
                <span style={{ color: TONE.orange }}>{task.revisionCount} revision round{task.revisionCount === 1 ? '' : 's'}</span>
              </>
            )}
          </div>
        </div>

        {/* Risk */}
        {risk && task.stage !== 'completed' && (
          <Card className="p-4">
            <div className="mb-2.5 flex items-center gap-2">
              <span className="label">Slip risk</span>
              <span className="numeral ml-auto text-[15px]" style={{ color: RISK_TONE[risk.band] }}>
                {risk.score}
                <span className="text-[10px] text-[var(--text-4)]">/100</span>
              </span>
            </div>
            <div className="h-[3px] overflow-hidden rounded-full bg-white/[0.055]">
              <motion.div
                className="h-full rounded-full"
                style={{ background: RISK_TONE[risk.band] }}
                initial={{ width: 0 }}
                animate={{ width: `${risk.score}%` }}
                transition={{ duration: 0.8, ease: [0.32, 0.72, 0, 1] }}
              />
            </div>
            <ul className="mt-3 space-y-1.5">
              {risk.reasons.map((r) => (
                <li key={r} className="flex gap-2 text-[11.5px] leading-relaxed text-[var(--text-3)]">
                  <span className="mt-[6px] h-[3px] w-[3px] shrink-0 rounded-full bg-white/25" />
                  {r}
                </li>
              ))}
            </ul>
          </Card>
        )}

        {/* Stage machine */}
        <div>
          <div className="label mb-2.5 flex items-center gap-1.5">
            Stage {!canAdvance && <Lock size={9} />}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {allowedStages.map((s) => {
              const activeStage = task.stage === s
              const meta = STAGE_META[s]
              return (
                <button
                  key={s}
                  disabled={!canAdvance}
                  title={canAdvance ? meta.description : denyReason('advance', role)}
                  onClick={() => moveStage(task.id, s)}
                  className={clsx(
                    'relative rounded-full border px-3 py-1.5 text-[11px] transition-all',
                    activeStage ? 'border-transparent text-ink-950' : 'border-white/[0.07] text-[var(--text-3)] hover:text-bone',
                    !canAdvance && 'cursor-not-allowed opacity-40',
                  )}
                >
                  {activeStage && (
                    <motion.span
                      layoutId={`stage-${task.id}`}
                      className="absolute inset-0 rounded-full"
                      style={{ background: meta.tone }}
                      transition={spring}
                    />
                  )}
                  <span className="relative">{meta.label}</span>
                </button>
              )
            })}
          </div>

          {task.stage === 'in_review' && (
            <div className="mt-3 flex flex-wrap gap-2">
              {role === 'admin' ? (
                <>
                  <button className="btn-primary" onClick={() => approve(task.id)}>
                    <Check size={13} /> Approve & close
                  </button>
                  <button className="btn-ghost" onClick={() => setRevisionOpen((v) => !v)}>
                    <RotateCcw size={13} /> Request revisions
                  </button>
                </>
              ) : (
                <p className="text-[11.5px] text-[var(--text-3)]">
                  Sitting with the admin for approval. Only an admin can move this to Completed.
                </p>
              )}
            </div>
          )}

          <AnimatePresence>
            {revisionOpen && role === 'admin' && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="mt-3 flex gap-2">
                  <input value={revisionNote} onChange={(e) => setRevisionNote(e.target.value)} placeholder="What needs to change?" className="field" />
                  <button
                    className="btn-ghost shrink-0"
                    onClick={() => {
                      requestRevisions(task.id, revisionNote)
                      setRevisionNote('')
                      setRevisionOpen(false)
                    }}
                  >
                    Send back
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-white/[0.06]">
          {(['detail', 'assist', 'signals', 'activity'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={clsx(
                'relative px-2.5 py-2 text-[11.5px] capitalize transition-colors',
                tab === t ? 'text-bone' : 'text-[var(--text-4)] hover:text-[var(--text-2)]',
              )}
            >
              {t}
              {t === 'signals' && upcoming.length > 0 && (
                <span className="numeral ml-1.5 text-[10px] text-[var(--text-3)]">{upcoming.length}</span>
              )}
              {tab === t && <motion.span layoutId="tasktab" className="absolute inset-x-2 -bottom-px h-px bg-bone" transition={spring} />}
            </button>
          ))}
        </div>

        <AnimatePresence mode="wait">
          <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }} className="space-y-5">
            {tab === 'detail' && (
              <>
                <div>
                  <div className="label mb-2">Description</div>
                  <textarea
                    key={task.id}
                    defaultValue={task.description}
                    rows={4}
                    disabled={!canEditCore}
                    onBlur={(e) => e.target.value !== task.description && updateTask(task.id, { description: e.target.value }, 'Description updated')}
                    className="field resize-none leading-relaxed"
                    placeholder="What does done look like?"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="label mb-2 flex items-center gap-1">Start {!canDates && <Lock size={9} />}</div>
                    <input
                      type="date"
                      value={fmtInput(task.startDate)}
                      disabled={!canDates}
                      title={canDates ? '' : denyReason('edit_dates', role)}
                      onChange={(e) => updateTask(task.id, { startDate: iso(new Date(e.target.value)) })}
                      className="field"
                    />
                  </div>
                  <div>
                    <div className="label mb-2 flex items-center gap-1">Due {!canDates && <Lock size={9} />}</div>
                    <input
                      type="date"
                      value={fmtInput(task.endDate)}
                      disabled={!canDates}
                      title={canDates ? '' : denyReason('edit_dates', role)}
                      onChange={(e) => updateTask(task.id, { endDate: iso(new Date(e.target.value)) })}
                      className="field"
                    />
                  </div>
                </div>

                <div>
                  <div className="label mb-2 flex items-center gap-1">Priority {!canPriority && <Lock size={9} />}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
                      <Pill
                        key={p}
                        active={task.priority === p}
                        tone={PRIORITY_META[p].tone}
                        disabled={!canPriority}
                        title={canPriority ? '' : denyReason('edit_priority', role)}
                        onClick={() => updateTask(task.id, { priority: p })}
                      >
                        {PRIORITY_META[p].label}
                      </Pill>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="label mb-2 flex items-center gap-1">Assignee {!canAssign && <Lock size={9} />}</div>
                    <select
                      value={task.assigneeId}
                      disabled={!canAssign}
                      onChange={(e) => updateTask(task.id, { assigneeId: e.target.value })}
                      className="field appearance-none"
                    >
                      {users
                        .filter((u) => u.role === 'assignee' || u.role === 'lead')
                        .map((u) => (
                          <option key={u.id} value={u.id} className="bg-ink-850">
                            {u.name} — {u.title}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <div className="label mb-2">Collaborators</div>
                    <div className="flex flex-wrap gap-1.5">
                      {users
                        .filter((u) => u.id !== task.assigneeId && u.role !== 'admin' && u.role !== 'exec')
                        .map((u) => {
                          const on = task.collaboratorIds.includes(u.id)
                          return (
                            <button
                              key={u.id}
                              disabled={!canEditCore}
                              onClick={() =>
                                updateTask(
                                  task.id,
                                  {
                                    collaboratorIds: on
                                      ? task.collaboratorIds.filter((id) => id !== u.id)
                                      : [...task.collaboratorIds, u.id],
                                  },
                                  `${on ? 'Removed' : 'Added'} ${u.name} as collaborator`,
                                )
                              }
                              className={clsx(
                                'flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-2.5 text-[11px] transition-all',
                                on ? 'border-white/25 bg-white/[0.08] text-bone' : 'border-white/[0.07] text-[var(--text-4)] hover:text-[var(--text-2)]',
                                !canEditCore && 'cursor-not-allowed opacity-45',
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

                {/* Blockers */}
                <div>
                  <div className="mb-2 flex items-center">
                    <span className="label">Blockers</span>
                    <button onClick={() => setBlockerOpen((v) => !v)} className="ml-auto text-[11px] text-[var(--text-3)] hover:text-bone">
                      {blockerOpen ? 'Cancel' : '+ Raise blocker'}
                    </button>
                  </div>

                  <AnimatePresence>
                    {blockerOpen && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mb-3 overflow-hidden">
                        <div className="card-2 space-y-2.5 p-3">
                          <div className="flex rounded-full bg-black/30 p-0.5">
                            {(['internal', 'client'] as BlockerSide[]).map((s) => (
                              <button
                                key={s}
                                onClick={() => setBlockerSide(s)}
                                className={clsx(
                                  'relative flex-1 rounded-full py-1.5 text-[11px] transition-colors',
                                  blockerSide === s ? 'text-ink-950' : 'text-[var(--text-3)]',
                                )}
                              >
                                {blockerSide === s && (
                                  <motion.span
                                    layoutId={`blkside-${task.id}`}
                                    className="absolute inset-0 rounded-full"
                                    style={{ background: TONE.orange }}
                                    transition={spring}
                                  />
                                )}
                                <span className="relative">{s === 'internal' ? 'Internal' : 'Client side'}</span>
                              </button>
                            ))}
                          </div>
                          <textarea
                            value={blockerText}
                            onChange={(e) => setBlockerText(e.target.value)}
                            rows={2}
                            placeholder="What exactly is blocking this, and who can clear it?"
                            className="field resize-none"
                          />
                          <button
                            className="btn-ghost w-full"
                            style={{ color: TONE.orange, borderColor: `color-mix(in srgb, ${TONE.orange} 32%, transparent)` }}
                            disabled={!blockerText.trim()}
                            onClick={() => {
                              addBlocker(task.id, blockerSide, blockerText.trim())
                              setBlockerText('')
                              setBlockerOpen(false)
                            }}
                          >
                            <AlertTriangle size={12} /> Freeze task
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="space-y-2">
                    {task.blockers.length === 0 && <p className="text-[11.5px] text-[var(--text-4)]">No blockers raised on this task.</p>}
                    {task.blockers.map((b) => (
                      <div
                        key={b.id}
                        className={clsx('rounded-2xl border p-3', b.resolvedAt ? 'border-white/[0.05] opacity-55' : '')}
                        style={
                          b.resolvedAt
                            ? undefined
                            : {
                                borderColor: `color-mix(in srgb, ${b.side === 'client' ? TONE.red : TONE.orange} 26%, transparent)`,
                                background: `color-mix(in srgb, ${b.side === 'client' ? TONE.red : TONE.orange} 6%, transparent)`,
                              }
                        }
                      >
                        <div className="mb-1.5 flex items-center gap-2">
                          <Tag tone={b.side === 'client' ? TONE.red : TONE.orange}>{b.side === 'client' ? 'Client side' : 'Internal'}</Tag>
                          <span className="label">{relative(b.raisedAt)}</span>
                          {b.resolvedAt && <span className="ml-auto text-[10px]" style={{ color: TONE.green }}>resolved</span>}
                        </div>
                        <p className="text-[12.5px] leading-relaxed text-[var(--text-2)]">{b.description}</p>
                        {b.resolutionNote && <p className="mt-1.5 text-[11.5px] italic text-[var(--text-4)]">↳ {b.resolutionNote}</p>}
                        {!b.resolvedAt && (
                          <button onClick={() => resolveBlocker(task.id, b.id, 'Cleared')} className="mt-2 text-[11px] text-[var(--text-2)] hover:text-bone">
                            <Check size={10} className="mr-1 inline" /> Mark resolved
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Documents */}
                <div>
                  <div className="label mb-2">Documents</div>
                  <button className="btn-ghost mb-2 w-full" onClick={() => fileRef.current?.click()}>
                    <Upload size={12} /> Upload file
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      Array.from(e.target.files ?? []).forEach((f) =>
                        addAttachment(task.id, { kind: 'file', name: f.name, url: URL.createObjectURL(f), size: f.size, mime: f.type }),
                      )
                      e.target.value = ''
                    }}
                  />
                  <div className="mb-2 flex gap-2">
                    <input
                      value={linkText}
                      onChange={(e) => setLinkText(e.target.value)}
                      placeholder="Paste a Google Doc / Drive link"
                      className="field"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && linkText.trim()) {
                          addAttachment(task.id, { kind: 'link', name: linkText.includes('docs.google') ? 'Google Doc' : 'Reference link', url: linkText.trim() })
                          setLinkText('')
                        }
                      }}
                    />
                    <button
                      className="btn-ghost shrink-0"
                      disabled={!linkText.trim()}
                      onClick={() => {
                        addAttachment(task.id, { kind: 'link', name: linkText.includes('docs.google') ? 'Google Doc' : 'Reference link', url: linkText.trim() })
                        setLinkText('')
                      }}
                    >
                      <Link2 size={12} />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {task.attachments.map((a) => (
                      <div key={a.id} className="group flex items-center gap-2 rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                        {a.kind === 'link' ? <Link2 size={12} className="shrink-0 text-[var(--text-3)]" /> : <FileText size={12} className="shrink-0 text-[var(--text-3)]" />}
                        <a href={a.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-[11.5px] text-[var(--text-2)] hover:text-bone">
                          {a.name}
                        </a>
                        {a.size && <span className="label">{Math.round(a.size / 1024)}kb</span>}
                        <button onClick={() => removeAttachment(task.id, a.id)} className="text-[var(--text-4)] opacity-0 transition group-hover:opacity-100 hover:text-bone">
                          <X size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {role === 'admin' && (
                  <button onClick={() => deleteTask(task.id)} className="btn-quiet" style={{ color: `color-mix(in srgb, ${TONE.red} 70%, transparent)` }}>
                    <Trash2 size={12} /> Delete task
                  </button>
                )}
              </>
            )}

            {tab === 'assist' && (
              <div className="space-y-3">
                {prioSuggestion && (
                  <Suggest
                    tone={PRIORITY_META[prioSuggestion.priority].tone}
                    title={`Re-prioritise to ${PRIORITY_META[prioSuggestion.priority].label}`}
                    body={prioSuggestion.reason}
                    action={canPriority ? { label: 'Apply', run: () => updateTask(task.id, { priority: prioSuggestion.priority }, `Priority raised to ${prioSuggestion.priority} on engine recommendation`) } : undefined}
                    locked={canPriority ? undefined : 'Admin control'}
                  />
                )}
                {dateSuggestion && (
                  <Suggest
                    tone={TONE.yellow}
                    title="Re-baseline the due date"
                    body={dateSuggestion.reason}
                    action={canDates ? { label: `Move to ${fmtDateFull(dateSuggestion.endDate)}`, run: () => updateTask(task.id, { endDate: dateSuggestion.endDate }, 'Due date re-baselined on engine recommendation') } : undefined}
                    locked={canDates ? undefined : 'Admin control'}
                  />
                )}

                <Card className="p-4">
                  <div className="mb-2 flex items-center gap-2">
                    <Sparkles size={12} className="text-[var(--text-3)]" />
                    <span className="label">{div.label} playbook</span>
                  </div>
                  <p className="mb-3 text-[11.5px] leading-relaxed text-[var(--text-3)]">
                    The standard shape of this kind of work. Post it into the thread as a checklist.
                  </p>
                  <ol className="space-y-2">
                    {checklist.map((step, i) => (
                      <li key={step} className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-[var(--text-2)]">
                        <span className="numeral mt-0.5 text-[10px] text-[var(--text-4)]">{`${i + 1}`.padStart(2, '0')}</span>
                        {step}
                      </li>
                    ))}
                  </ol>
                  <button
                    className="btn-ghost mt-3 w-full"
                    onClick={() => {
                      addComment(task.id, `Playbook applied:\n${checklist.map((c) => `☐ ${c}`).join('\n')}`, true)
                      toast('Playbook posted to the thread', 'info')
                      setTab('activity')
                    }}
                  >
                    Post as checklist
                  </button>
                </Card>

                {openBlocker && (
                  <Card className="p-4">
                    <div className="mb-2.5 flex items-center gap-2">
                      <AlertTriangle size={12} style={{ color: TONE.orange }} />
                      <span className="label">{openBlocker.side === 'client' ? 'Client escalation' : 'Internal escalation'}</span>
                      <button onClick={() => copy(escalation, 'Escalation')} className="ml-auto text-[var(--text-4)] transition hover:text-bone">
                        <Copy size={12} />
                      </button>
                    </div>
                    <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-[11.5px] leading-relaxed text-[var(--text-3)]">{escalation}</pre>
                  </Card>
                )}
              </div>
            )}

            {tab === 'signals' && (
              <div className="space-y-3">
                <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">
                  What Workspace will send for this task, and who it reaches. Rules fire once each; the overdue
                  escalation re-arms every day the task stays late.
                </p>
                {upcoming.length === 0 && (
                  <Card className="p-4">
                    <p className="text-[12px] text-[var(--text-3)]">Nothing queued. Every rule that applies to this task has already fired.</p>
                  </Card>
                )}
                {upcoming.map((rule) => {
                  const draft = composeFor(rule, task, notifyCtx())
                  const meta = RULE_META[rule]
                  return (
                    <Card key={rule} className="p-4">
                      <div className="mb-2 flex items-center gap-2">
                        <Dot tone={meta.tone} />
                        <span className="text-[12px] text-bone">{meta.label}</span>
                        <Tag className="ml-auto">{meta.kind.replace('_', ' ')}</Tag>
                      </div>
                      {draft ? (
                        <>
                          <p className="mb-1.5 text-[11.5px] text-[var(--text-2)]">{draft.subject}</p>
                          <p className="label mb-2 !normal-case !tracking-normal">
                            To {draft.to.join(', ')}
                            {draft.cc.length ? ` · cc ${draft.cc.join(', ')}` : ''}
                          </p>
                          <details>
                            <summary className="cursor-pointer text-[11px] text-[var(--text-3)] hover:text-bone">Preview body</summary>
                            <pre className="mt-2 whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-[var(--text-3)]">{draft.body}</pre>
                          </details>
                        </>
                      ) : (
                        <p className="text-[11.5px] text-[var(--text-4)]">No recipient resolved for this rule.</p>
                      )}
                    </Card>
                  )
                })}
                {task.notified && task.notified.length > 0 && (
                  <div>
                    <div className="label mb-2 flex items-center gap-1.5">
                      <Mail size={10} /> Already fired
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {task.notified.map((k) => (
                        <Tag key={k}>{k}</Tag>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'activity' && (
              <div className="space-y-5">
                <div className="flex gap-2.5">
                  <Avatar user={me} size={26} />
                  <div className="flex-1">
                    <textarea
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      rows={2}
                      placeholder="Add a note for the team…"
                      className="field resize-none"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && comment.trim()) {
                          addComment(task.id, comment.trim())
                          setComment('')
                        }
                      }}
                    />
                    <div className="mt-2 flex items-center gap-2">
                      <span className="label">⌘↵ to post</span>
                      <button
                        className="btn-ghost btn-sm ml-auto"
                        disabled={!comment.trim()}
                        onClick={() => {
                          addComment(task.id, comment.trim())
                          setComment('')
                        }}
                      >
                        <Send size={11} /> Post
                      </button>
                    </div>
                  </div>
                </div>

                {task.comments.length > 0 && (
                  <div className="space-y-3">
                    {task.comments.map((c) => {
                      const author = users.find((u) => u.id === c.authorId)
                      return (
                        <div key={c.id} className="flex gap-2.5">
                          {c.system ? (
                            <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/[0.07]">
                              <Sparkles size={11} className="text-[var(--text-3)]" />
                            </div>
                          ) : (
                            <Avatar user={author} size={24} />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="mb-0.5 flex items-baseline gap-2">
                              <span className="text-[11.5px] text-[var(--text-2)]">{c.system ? 'The Lab' : author?.name}</span>
                              <span className="label">{relative(c.createdAt)}</span>
                            </div>
                            <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-[var(--text-3)]">{c.body}</p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                <div>
                  <div className="label mb-3 flex items-center gap-1.5">
                    <Clock size={10} /> Audit trail
                  </div>
                  <div className="relative space-y-3 pl-4">
                    <span className="absolute inset-y-1 left-[3px] w-px bg-white/[0.07]" />
                    {task.activity.map((a) => {
                      const actor = users.find((u) => u.id === a.actorId)
                      return (
                        <div key={a.id} className="relative">
                          <span className="absolute -left-4 top-1.5 h-[5px] w-[5px] rounded-full bg-white/20" />
                          <p className="text-[11.5px] leading-relaxed text-[var(--text-2)]">{a.summary}</p>
                          <p className="label">
                            {actor?.name.split(' ')[0]} · {relative(a.at)}
                          </p>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </Sheet>
  )
}

function Suggest({
  title,
  body,
  tone,
  action,
  locked,
}: {
  title: string
  body: string
  tone: string
  action?: { label: string; run: () => void }
  locked?: string
}) {
  const [applied, setApplied] = useState(false)
  return (
    <Card className="relative overflow-hidden p-4">
      <span className="absolute inset-y-0 left-0 w-[2px]" style={{ background: tone }} />
      <div className="mb-1.5 flex items-center gap-2">
        <Sparkles size={12} style={{ color: tone }} />
        <span className="text-[12.5px] text-bone">{title}</span>
      </div>
      <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">{body}</p>
      {action && !applied && (
        <button
          className="btn-ghost btn-sm mt-3"
          onClick={() => {
            action.run()
            setApplied(true)
          }}
        >
          {action.label}
        </button>
      )}
      {applied && (
        <p className="mt-3 flex items-center gap-1.5 text-[11px]" style={{ color: TONE.green }}>
          <Check size={11} /> Applied
        </p>
      )}
      {locked && (
        <p className="label mt-3 flex items-center gap-1.5">
          <Lock size={9} /> {locked}
        </p>
      )}
    </Card>
  )
}
