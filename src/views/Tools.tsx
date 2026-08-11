import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Check,
  Copy,
  ExternalLink,
  Lock,
  Mail,
  Plug,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import clsx from 'clsx'

import { useCtx, useStore } from '@/lib/store'
import { suggestTasks, type Suggestion } from '@/lib/suggest'
import { DIVISIONS, DIVISION_META, NOTIFY_RULES, PRIORITY_META, RULE_META, TONE, type Division, type NotifyRule } from '@/lib/types'
import { fmtDate, fmtDateFull, relative } from '@/lib/date'
import { APPS_SCRIPT_SNIPPET, getEndpoint, getToken, gmailComposeUrl, isConnected, setEndpoint, setToken } from '@/lib/workspace'
import { getAdsEndpoint, setAdsEndpoint, adsConnected } from '@/lib/ads'
import { Avatar, Card, CardHead, Empty, Pill, Segmented, Tag, Toggle, spring } from '@/components/ui'

const TABS = [
  { value: 'actions', label: 'Suggested work' },
  { value: 'notify', label: 'Notifications' },
  { value: 'outbox', label: 'Outbox' },
  { value: 'org', label: 'Org & access' },
  { value: 'connect', label: 'Connections' },
  { value: 'history', label: 'History' },
] as const

type Tab = (typeof TABS)[number]['value']

export function Tools() {
  const role = useStore((s) => s.role())
  const [tab, setTab] = useState<Tab>('actions')
  const queued = useStore((s) => s.outbox.filter((m) => m.status === 'queued').length)

  return (
    <div className="space-y-5">
      <div>
        <h1 className="display text-[26px] text-bone md:text-[34px]">Tools &amp; Actions</h1>
        <p className="mt-2 max-w-2xl text-[12.5px] leading-relaxed text-[var(--text-3)]">
          Everything the admin controls in one place — who gets told what, who owns each division, what work should be
          scheduled next, and which changes can still be taken back.
        </p>
      </div>

      {role !== 'admin' && (
        <Card className="flex items-center gap-3 p-4">
          <Lock size={14} className="shrink-0 text-[var(--text-3)]" />
          <p className="text-[12.5px] leading-relaxed text-[var(--text-3)]">
            These controls are admin-only. You can see the configuration, but changes are locked.
          </p>
        </Card>
      )}

      <Segmented
        id="tools"
        size="sm"
        value={tab}
        onChange={setTab}
        options={TABS.map((t) => ({ value: t.value, label: t.value === 'outbox' && queued ? `Outbox ${queued}` : t.label }))}
      />

      {tab === 'actions' && <SuggestedWork />}
      {tab === 'notify' && <Notifications />}
      {tab === 'outbox' && <Outbox />}
      {tab === 'org' && <OrgAccess />}
      {tab === 'connect' && <Connections />}
      {tab === 'history' && <History />}
    </div>
  )
}

/* ── Suggested work ──────────────────────────────────────────── */

function SuggestedWork() {
  const ctx = useCtx()
  const divisionLeads = useStore((s) => s.divisionLeads)
  const createTask = useStore((s) => s.createTask)
  const role = useStore((s) => s.role())
  const openTask = useStore((s) => s.openTask)

  const suggestions = useMemo(() => suggestTasks(ctx, divisionLeads), [ctx, divisionLeads])
  const [dismissed, setDismissed] = useState<string[]>([])
  const [overrides, setOverrides] = useState<Record<string, string>>({})

  const visible = suggestions.filter((s) => !dismissed.includes(s.id))

  function align(s: Suggestion) {
    const assigneeId = overrides[s.id] ?? s.assigneeId
    const task = createTask({
      title: s.title,
      description: s.description,
      division: s.division,
      projectId: s.projectId,
      assigneeId,
      priority: s.priority,
      startDate: s.startDate,
      endDate: s.endDate,
      estimateHours: s.estimateHours,
      aiNotes: [`Suggested by The Lab — ${s.reason}`, `Confidence ${Math.round(s.confidence * 100)}%`],
    })
    setDismissed((d) => [...d, s.id])
    if (task) setTimeout(() => openTask(task.id), 300)
  }

  const SOURCE_LABEL: Record<Suggestion['source'], string> = {
    gap: 'Coverage gap',
    follow_on: 'Natural next step',
    cadence: 'Lapsed cadence',
    deadline: 'Deadline pressure',
    recovery: 'Delivery recovery',
  }

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="mb-2 flex items-center gap-2">
          <Sparkles size={13} className="text-[var(--text-3)]" />
          <span className="label">How these are found</span>
        </div>
        <p className="max-w-3xl text-[12.5px] leading-relaxed text-[var(--text-2)]">
          Each suggestion comes from an observable gap on the board — a contracted division with nothing live, a
          completed task with an obvious successor, a reporting cadence that has lapsed, a target date with nothing
          scheduled near it, or a division carrying repeated overruns. Nothing here is a generic template; every card
          shows the specific condition that raised it and the person it should go to.
        </p>
      </Card>

      {visible.length === 0 && (
        <Empty title="No gaps worth filling right now" sub="Every contracted division has live work, cadences are current, and no target date is exposed." />
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {visible.map((s, i) => {
          const project = ctx.projects.find((p) => p.id === s.projectId)
          const assigneeId = overrides[s.id] ?? s.assigneeId
          const assignee = ctx.users.find((u) => u.id === assigneeId)
          const candidates = ctx.users.filter((u) => (u.role === 'assignee' || u.role === 'lead') && u.divisions.includes(s.division))
          return (
            <motion.div key={s.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, ...spring }}>
              <Card className="flex h-full flex-col p-4">
                <div className="mb-2.5 flex items-center gap-2">
                  <span className="h-[5px] w-[5px] rounded-full" style={{ background: DIVISION_META[s.division].tone }} />
                  <span className="text-[11.5px] text-[var(--text-2)]">{DIVISION_META[s.division].label}</span>
                  <Tag className="ml-auto">{SOURCE_LABEL[s.source]}</Tag>
                </div>

                <p className="mb-1.5 text-[14px] font-medium leading-snug tracking-[-0.02em] text-bone">{s.title}</p>
                <p className="mb-3 text-[12px] leading-relaxed text-[var(--text-3)]">{s.description}</p>

                <div className="mb-3 rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2.5">
                  <p className="label mb-1">Why now</p>
                  <p className="text-[11.5px] leading-relaxed text-[var(--text-2)]">{s.reason}</p>
                </div>

                <div className="label mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>{project?.client}</span>
                  <span>{s.estimateHours}h</span>
                  <span style={{ color: PRIORITY_META[s.priority].tone }}>{PRIORITY_META[s.priority].label}</span>
                  <span>due {fmtDate(s.endDate)}</span>
                  <span className="ml-auto">{Math.round(s.confidence * 100)}% confidence</span>
                </div>

                <div className="mt-auto">
                  <p className="label mb-2">Align to</p>
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {candidates.map((u) => (
                      <button
                        key={u.id}
                        onClick={() => setOverrides((o) => ({ ...o, [s.id]: u.id }))}
                        className={clsx(
                          'flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-2.5 text-[11px] transition-all',
                          assigneeId === u.id ? 'border-white/25 bg-white/[0.08] text-bone' : 'border-white/[0.07] text-[var(--text-4)] hover:text-[var(--text-2)]',
                        )}
                      >
                        <Avatar user={u} size={16} />
                        {u.name.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button className="btn-primary btn-sm" disabled={role !== 'admin' || !assignee} onClick={() => align(s)} title={role === 'admin' ? '' : 'Admin only'}>
                      Align to {assignee?.name.split(' ')[0] ?? '—'}
                    </button>
                    <button className="btn-quiet btn-sm" onClick={() => setDismissed((d) => [...d, s.id])}>
                      Dismiss
                    </button>
                  </div>
                </div>
              </Card>
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}

/* ── Notifications ───────────────────────────────────────────── */

function Notifications() {
  const notify = useStore((s) => s.notify)
  const patchNotify = useStore((s) => s.patchNotify)
  const toggleRule = useStore((s) => s.toggleRule)
  const runSweep = useStore((s) => s.runSweep)
  const queueDigests = useStore((s) => s.queueDigests)
  const users = useStore((s) => s.users)
  const role = useStore((s) => s.role())
  const admin = role === 'admin'

  const grouped = useMemo(() => {
    const map = new Map<string, NotifyRule[]>()
    for (const r of NOTIFY_RULES) {
      const kind = RULE_META[r].kind
      map.set(kind, [...(map.get(kind) ?? []), r])
    }
    return [...map.entries()]
  }, [])

  const KIND_LABEL: Record<string, string> = {
    update: 'Updates',
    reminder: 'Reminders',
    follow_up: 'Follow-ups',
    escalation: 'Escalations',
    digest: 'Digests',
  }

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <CardHead
          title="Google Workspace notifications"
          hint={isConnected() ? 'Transport configured' : 'Queue only — no transport configured'}
          action={<Toggle on={notify.enabled} disabled={!admin} onChange={(v) => patchNotify({ enabled: v })} />}
        />
        <div className="border-t border-white/[0.05] px-5 py-4">
          <p className="max-w-3xl text-[12.5px] leading-relaxed text-[var(--text-2)]">
            The Lab watches the board and composes messages when a rule fires. Recipients, CC chain, subject and body are
            all built from real task state, so what lands in an inbox is exactly what the board says. Rules fire once per
            task; the overdue escalation re-arms every day the task stays late.
          </p>
        </div>

        <div className="grid gap-x-6 gap-y-4 border-t border-white/[0.05] px-5 py-4 md:grid-cols-2">
          {grouped.map(([kind, rules]) => (
            <div key={kind}>
              <div className="label mb-2.5">{KIND_LABEL[kind]}</div>
              <div className="space-y-2.5">
                {rules.map((r) => (
                  <div key={r} className="flex items-start gap-3">
                    <span className="mt-1.5 h-[5px] w-[5px] shrink-0 rounded-full" style={{ background: RULE_META[r].tone }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] text-bone">{RULE_META[r].label}</p>
                      <p className="text-[11px] leading-relaxed text-[var(--text-4)]">{RULE_META[r].detail}</p>
                    </div>
                    <Toggle on={notify.rules[r]} disabled={!admin || !notify.enabled} onChange={() => toggleRule(r)} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-4 border-t border-white/[0.05] px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] text-bone">Hold everything for review</p>
              <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">
                Messages land in the outbox and wait for a human. Turn this off and anything that fires sends immediately
                through the configured transport.
              </p>
            </div>
            <Toggle on={notify.reviewBeforeSend} disabled={!admin} onChange={(v) => patchNotify({ reviewBeforeSend: v })} />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] text-bone">CC the division lead</p>
              <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">
                Anything in a division copies its lead, so ownership never depends on someone reading the board.
              </p>
            </div>
            <Toggle on={notify.ccDivisionLead} disabled={!admin} onChange={(v) => patchNotify({ ccDivisionLead: v })} />
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <div>
              <div className="label mb-2">Quiet hours</div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={notify.quietHours.from}
                  disabled={!admin}
                  onChange={(e) => patchNotify({ quietHours: { ...notify.quietHours, from: Number(e.target.value) } })}
                  className="field w-20"
                />
                <span className="label">to</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={notify.quietHours.to}
                  disabled={!admin}
                  onChange={(e) => patchNotify({ quietHours: { ...notify.quietHours, to: Number(e.target.value) } })}
                  className="field w-20"
                />
              </div>
              <p className="mt-2 text-[11px] text-[var(--text-4)]">Reminders hold until morning. Escalations ignore this.</p>
            </div>
            <div className="min-w-[220px] flex-1">
              <div className="label mb-2">Sender</div>
              <input value={notify.senderEmail} disabled={!admin} onChange={(e) => patchNotify({ senderEmail: e.target.value })} className="field" />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-white/[0.05] px-5 py-4">
          <button className="btn-ghost btn-sm" onClick={() => runSweep()} disabled={!notify.enabled}>
            <RefreshCw size={11} /> Run sweep now
          </button>
          <button className="btn-ghost btn-sm" onClick={() => queueDigests()}>
            <Mail size={11} /> Queue weekly digests
          </button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHead title="Who gets copied" hint="Applied to every message the engine composes" />
        <div className="space-y-5 px-5 pb-5">
          <RecipientPicker
            title="Always CC"
            help="Copied on every message, whatever the rule."
            selected={notify.alwaysCcIds}
            users={users.filter((u) => u.role === 'admin' || u.role === 'lead' || u.role === 'exec')}
            disabled={!admin}
            onChange={(ids) => patchNotify({ alwaysCcIds: ids })}
          />
          <RecipientPicker
            title="Escalation CC — senior management"
            help="Added only when something is overdue or has been blocked for two days or more. Keeps leadership out of routine traffic and in the loop when it matters."
            selected={notify.escalationCcIds}
            users={users.filter((u) => u.role === 'exec' || u.role === 'admin')}
            disabled={!admin}
            onChange={(ids) => patchNotify({ escalationCcIds: ids })}
          />
        </div>
      </Card>
    </div>
  )
}

function RecipientPicker({
  title,
  help,
  selected,
  users,
  onChange,
  disabled,
}: {
  title: string
  help: string
  selected: string[]
  users: { id: string; name: string; title: string; email: string; initials: string; role: string }[]
  onChange: (ids: string[]) => void
  disabled?: boolean
}) {
  const all = useStore((s) => s.users)
  return (
    <div>
      <div className="label mb-1.5">{title}</div>
      <p className="mb-3 max-w-2xl text-[11.5px] leading-relaxed text-[var(--text-3)]">{help}</p>
      <div className="flex flex-wrap gap-1.5">
        {users.map((u) => {
          const on = selected.includes(u.id)
          const full = all.find((x) => x.id === u.id)
          return (
            <button
              key={u.id}
              disabled={disabled}
              onClick={() => onChange(on ? selected.filter((id) => id !== u.id) : [...selected, u.id])}
              title={u.email}
              className={clsx(
                'flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-[11.5px] transition-all',
                on ? 'border-white/25 bg-white/[0.08] text-bone' : 'border-white/[0.07] text-[var(--text-4)] hover:text-[var(--text-2)]',
                disabled && 'cursor-not-allowed opacity-45',
              )}
            >
              <Avatar user={full} size={18} />
              {u.name}
              {on && <Check size={11} />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ── Outbox ──────────────────────────────────────────────────── */

function Outbox() {
  const outbox = useStore((s) => s.outbox)
  const sendMessage = useStore((s) => s.sendMessage)
  const sendAllQueued = useStore((s) => s.sendAllQueued)
  const discardMessage = useStore((s) => s.discardMessage)
  const clearOutbox = useStore((s) => s.clearOutbox)
  const openTask = useStore((s) => s.openTask)
  const role = useStore((s) => s.role())
  const [filter, setFilter] = useState<'queued' | 'sent' | 'all'>('queued')
  const [expanded, setExpanded] = useState<string | null>(null)

  const rows = outbox.filter((m) => (filter === 'all' ? true : filter === 'queued' ? m.status === 'queued' || m.status === 'suppressed' : m.status === 'sent' || m.status === 'failed'))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          id="outbox"
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'queued', label: `Waiting ${outbox.filter((m) => m.status === 'queued' || m.status === 'suppressed').length}` },
            { value: 'sent', label: 'Sent' },
            { value: 'all', label: 'All' },
          ]}
        />
        <div className="ml-auto flex gap-2">
          <button className="btn-primary btn-sm" disabled={role !== 'admin' || !outbox.some((m) => m.status === 'queued')} onClick={() => sendAllQueued()}>
            <Send size={11} /> Send all queued
          </button>
          <button className="btn-quiet btn-sm" onClick={() => clearOutbox()} disabled={role !== 'admin'}>
            <Trash2 size={11} /> Clear
          </button>
        </div>
      </div>

      {!isConnected() && (
        <Card className="flex items-start gap-3 p-4">
          <Plug size={14} className="mt-0.5 shrink-0 text-[var(--text-3)]" />
          <p className="text-[12.5px] leading-relaxed text-[var(--text-3)]">
            No Workspace transport configured, so “send” only marks a message as handled. Every message can still be
            opened in Gmail with one click, or copied. Add an endpoint under Connections to send for real.
          </p>
        </Card>
      )}

      {rows.length === 0 && <Empty title="Nothing here" sub="Messages appear as rules fire against the board." icon={<Mail size={22} />} />}

      <div className="space-y-2.5">
        {rows.map((m, i) => {
          const meta = RULE_META[m.rule]
          const open = expanded === m.id
          return (
            <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.03, 0.3) }}>
              <Card className="overflow-hidden">
                <button onClick={() => setExpanded(open ? null : m.id)} className="flex w-full items-start gap-3 p-4 text-left">
                  <span className="mt-1.5 h-[5px] w-[5px] shrink-0 rounded-full" style={{ background: meta.tone }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] text-bone">{m.subject}</p>
                    <p className="label mt-1 truncate !normal-case !tracking-normal">
                      To {m.to.join(', ')}
                      {m.cc.length ? ` · cc ${m.cc.length}` : ''} · {relative(m.createdAt)}
                    </p>
                  </div>
                  <Tag
                    tone={
                      m.status === 'sent' ? TONE.green : m.status === 'failed' ? TONE.red : m.status === 'suppressed' ? TONE.slate : TONE.yellow
                    }
                  >
                    {m.status === 'suppressed' ? 'quiet hours' : m.status}
                  </Tag>
                </button>

                {open && (
                  <div className="border-t border-white/[0.05] px-4 py-4">
                    {m.cc.length > 0 && (
                      <p className="label mb-3 !normal-case !tracking-normal">CC {m.cc.join(', ')}</p>
                    )}
                    <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/[0.05] bg-black/25 p-3.5 font-sans text-[11.5px] leading-relaxed text-[var(--text-2)]">
                      {m.body}
                    </pre>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {m.status === 'queued' && role === 'admin' && (
                        <button className="btn-primary btn-sm" onClick={() => sendMessage(m.id)}>
                          <Send size={11} /> Send
                        </button>
                      )}
                      <a href={gmailComposeUrl(m)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm">
                        <ExternalLink size={11} /> Open in Gmail
                      </a>
                      <button
                        className="btn-ghost btn-sm"
                        onClick={() => navigator.clipboard?.writeText(`Subject: ${m.subject}\nTo: ${m.to.join(', ')}\nCC: ${m.cc.join(', ')}\n\n${m.body}`)}
                      >
                        <Copy size={11} /> Copy
                      </button>
                      {m.taskId && (
                        <button className="btn-ghost btn-sm" onClick={() => openTask(m.taskId!)}>
                          Open task
                        </button>
                      )}
                      <button className="btn-quiet btn-sm ml-auto" onClick={() => discardMessage(m.id)}>
                        <X size={11} /> Discard
                      </button>
                    </div>
                    {m.error && (
                      <p className="mt-2 text-[11.5px]" style={{ color: TONE.red }}>
                        {m.error}
                      </p>
                    )}
                  </div>
                )}
              </Card>
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}

/* ── Org & access ────────────────────────────────────────────── */

function OrgAccess() {
  const users = useStore((s) => s.users)
  const divisionLeads = useStore((s) => s.divisionLeads)
  const setDivisionLead = useStore((s) => s.setDivisionLead)
  const role = useStore((s) => s.role())
  const admin = role === 'admin'

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <CardHead title="Division leads" hint="One owner per centre of excellence" icon={<ShieldCheck size={13} />} />
        <div className="border-t border-white/[0.05] px-5 py-4">
          <p className="max-w-3xl text-[12.5px] leading-relaxed text-[var(--text-2)]">
            The lead owns everything routed to their division. They can move work between people inside it and are
            copied on every message it generates. Dates, priority, approval and deletion stay with the admin — the lead
            node extends the flowchart, it does not bypass it.
          </p>
        </div>
        <div className="divide-hair">
          {DIVISIONS.map((d) => {
            const leadId = divisionLeads[d]
            const candidates = users.filter((u) => u.role === 'lead' || (u.role === 'assignee' && u.divisions.includes(d)))
            return (
              <div key={d} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <span className="h-[5px] w-[5px] shrink-0 rounded-full" style={{ background: DIVISION_META[d].tone }} />
                <div className="min-w-0 w-40">
                  <p className="truncate text-[12.5px] text-bone">{DIVISION_META[d].label}</p>
                  <p className="label truncate">{DIVISION_META[d].blurb}</p>
                </div>
                <div className="flex flex-1 flex-wrap gap-1.5">
                  {candidates.map((u) => (
                    <Pill key={u.id} active={leadId === u.id} disabled={!admin} onClick={() => setDivisionLead(d as Division, u.id)}>
                      <Avatar user={u} size={15} />
                      {u.name.split(' ')[0]}
                    </Pill>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHead title="Roster" hint="Roles decide what each person can do" />
        <div className="scroll-x overflow-x-auto">
          <table className="w-full min-w-[640px] text-left">
            <thead>
              <tr className="border-b border-white/[0.05]">
                {['Person', 'Role', 'Email', 'Divisions', 'Capacity'].map((h) => (
                  <th key={h} className="label px-5 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-white/[0.03] last:border-0">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar user={u} size={26} />
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] text-bone">{u.name}</p>
                        <p className="label truncate">{u.title}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <Tag tone={u.role === 'admin' ? TONE.green : u.role === 'exec' ? TONE.violet : u.role === 'lead' ? TONE.indigo : undefined}>{u.role}</Tag>
                  </td>
                  <td className="px-5 py-3 text-[11.5px] text-[var(--text-3)]">{u.email}</td>
                  <td className="px-5 py-3">
                    <div className="flex flex-wrap gap-1">
                      {u.divisions.slice(0, 4).map((d) => (
                        <span key={d} className="label">
                          {DIVISION_META[d].short}
                        </span>
                      ))}
                      {u.divisions.length > 4 && <span className="label">+{u.divisions.length - 4}</span>}
                      {u.divisions.length === 0 && <span className="label">—</span>}
                    </div>
                  </td>
                  <td className="numeral px-5 py-3 text-[12px] text-[var(--text-2)]">{u.capacityHours ? `${u.capacityHours}h` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

/* ── Connections ─────────────────────────────────────────────── */

function Connections() {
  const toast = useStore((s) => s.toast)
  const resetDemo = useStore((s) => s.resetDemo)
  const ctx = useCtx()
  const role = useStore((s) => s.role())
  const [ws, setWs] = useState(getEndpoint())
  const [tok, setTok] = useState(getToken())
  const [ads, setAds] = useState(getAdsEndpoint())

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <CardHead title="Google Workspace" hint={isConnected() ? 'Connected' : 'Not connected'} icon={<Mail size={13} />} />
        <div className="space-y-4 border-t border-white/[0.05] px-5 py-4">
          <p className="max-w-3xl text-[12.5px] leading-relaxed text-[var(--text-2)]">
            Deploy the script below as an Apps Script Web App inside the agency's Workspace, executing as the sender
            account, then paste the <span className="text-bone">/exec</span> URL here. Mail then goes out through Gmail
            as that account, with the CC chain intact. There is deliberately nowhere to paste a Google credential — a
            refresh token in a browser tab is a domain-wide key sitting in localStorage.
          </p>

          <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
            <div>
              <div className="label mb-2">Web App URL</div>
              <input value={ws} onChange={(e) => setWs(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" className="field" disabled={role !== 'admin'} />
            </div>
            <div>
              <div className="label mb-2">Shared secret</div>
              <input value={tok} onChange={(e) => setTok(e.target.value)} placeholder="matches SHARED_SECRET" className="field" disabled={role !== 'admin'} />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              className="btn-ghost btn-sm"
              disabled={role !== 'admin'}
              onClick={() => {
                setEndpoint(ws.trim())
                setToken(tok.trim())
                toast(ws.trim() ? 'Workspace transport saved' : 'Transport cleared — outbox only', 'info')
              }}
            >
              Save
            </button>
            <button
              className="btn-ghost btn-sm"
              onClick={() => {
                navigator.clipboard?.writeText(APPS_SCRIPT_SNIPPET)
                toast('Apps Script copied', 'info')
              }}
            >
              <Copy size={11} /> Copy Apps Script
            </button>
          </div>

          <details className="rounded-xl border border-white/[0.05] bg-black/25">
            <summary className="cursor-pointer px-3.5 py-2.5 text-[12px] text-[var(--text-3)] hover:text-bone">Reference implementation</summary>
            <pre className="overflow-x-auto border-t border-white/[0.05] px-3.5 py-3 font-mono text-[11px] leading-relaxed text-[var(--text-3)]">{APPS_SCRIPT_SNIPPET}</pre>
          </details>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHead title="Google Ads" hint={adsConnected() ? 'Connected' : 'Reading the seeded account'} icon={<Plug size={13} />} />
        <div className="space-y-4 border-t border-white/[0.05] px-5 py-4">
          <p className="max-w-3xl text-[12.5px] leading-relaxed text-[var(--text-2)]">
            The Ads API needs a developer token and an OAuth refresh token, which belong on a server. Point this at a
            proxy that returns campaigns for a customer id and every figure, chart and recommendation in Campaigns
            switches to live data — the analysis itself does not change.
          </p>
          <div>
            <div className="label mb-2">Campaigns endpoint</div>
            <input value={ads} onChange={(e) => setAds(e.target.value)} placeholder="https://your-proxy.example.com/ads/campaigns" className="field" disabled={role !== 'admin'} />
            <p className="label mt-2 !normal-case !tracking-normal">
              GET {`{endpoint}?customerId=412-889-3310`} → {`{ campaigns: Campaign[] }`}
            </p>
          </div>
          <button
            className="btn-ghost btn-sm"
            disabled={role !== 'admin'}
            onClick={() => {
              setAdsEndpoint(ads.trim())
              toast(ads.trim() ? 'Ads endpoint saved' : 'Ads endpoint cleared', 'info')
            }}
          >
            Save
          </button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHead title="Workspace data" hint="Everything lives in this browser" icon={<RefreshCw size={13} />} />
        <div className="flex flex-wrap gap-2 border-t border-white/[0.05] px-5 py-4">
          <button className="btn-ghost btn-sm" disabled={role !== 'admin'} onClick={() => resetDemo()}>
            <RefreshCw size={11} /> Reset workspace
          </button>
          <button
            className="btn-ghost btn-sm"
            onClick={() => {
              navigator.clipboard?.writeText(JSON.stringify({ tasks: ctx.tasks, projects: ctx.projects }, null, 2))
              toast('Workspace JSON copied', 'ok')
            }}
          >
            <Copy size={11} /> Copy JSON
          </button>
        </div>
      </Card>
    </div>
  )
}

/* ── History ─────────────────────────────────────────────────── */

function History() {
  const history = useStore((s) => s.history)
  const undo = useStore((s) => s.undo)
  const clearHistory = useStore((s) => s.clearHistory)
  const users = useStore((s) => s.users)
  const openTask = useStore((s) => s.openTask)
  const role = useStore((s) => s.role())

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <CardHead
          title="Change history"
          hint="Admin can reverse any entry"
          icon={<Undo2 size={13} />}
          action={
            <button className="btn-quiet btn-sm" disabled={role !== 'admin' || !history.length} onClick={() => clearHistory()}>
              Clear
            </button>
          }
        />
        <div className="border-t border-white/[0.05] px-5 py-4">
          <p className="max-w-3xl text-[12.5px] leading-relaxed text-[var(--text-2)]">
            Every change snapshots the tasks it touched before and after, so undo restores state rather than replaying an
            inverse operation — the only version that stays correct once changes compose. Undoing is itself logged on the
            task, so the audit trail never quietly loses a step. <span className="text-bone">⌘Z</span> reverses the most
            recent entry.
          </p>
        </div>

        {history.length === 0 && <div className="px-5 pb-6"><Empty title="No changes yet this session" /></div>}

        <div className="divide-hair">
          {history.slice(0, 40).map((h) => {
            const actor = users.find((u) => u.id === h.actorId)
            return (
              <div key={h.id} className={clsx('flex flex-wrap items-center gap-3 px-5 py-3.5', h.undone && 'opacity-45')}>
                <Avatar user={actor} size={26} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] text-bone">{h.label}</p>
                  <p className="label truncate">
                    {actor?.name.split(' ')[0]} · {relative(h.at)} · {fmtDateFull(h.at)}
                  </p>
                </div>
                {h.undone && <Tag>undone</Tag>}
                {h.taskId && (
                  <button className="btn-quiet btn-sm" onClick={() => openTask(h.taskId!)}>
                    Open
                  </button>
                )}
                {!h.undone && role === 'admin' && (
                  <button className="btn-ghost btn-sm" onClick={() => undo(h.id)}>
                    <Undo2 size={11} /> Undo
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}
