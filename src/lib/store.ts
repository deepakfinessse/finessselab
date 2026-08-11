import { useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  type ActivityKind,
  type Attachment,
  type Blocker,
  type BlockerSide,
  type Campaign,
  type Division,
  type HistoryEntry,
  type MailMessage,
  type NotifyRule,
  type NotifySettings,
  type Priority,
  type Project,
  type Role,
  type Stage,
  type Task,
  type User,
  type ViewKey,
} from './types'
import { buildSeed } from './seed'
import { DEFAULT_NOTIFY_SETTINGS, composeDigest, composeFor, sweep, type NotifyCtx } from './notify'
import { sendMail } from './workspace'
import { iso, fmtDate } from './date'

const STORE_VERSION = 9

function uid(p: string) {
  return `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

/* ─── Permissions ────────────────────────────────────────────────
   Section 1 of the flowchart, extended with the division lead node:
   Admin = full control, Lead = owns a centre of excellence, Assignee =
   executor, Collaborator = contributor, Exec = read-only oversight.     */

export type Action =
  | 'edit_dates'
  | 'edit_priority'
  | 'edit_core'
  | 'delete'
  | 'approve'
  | 'advance'
  | 'reassign'
  | 'create'
  | 'blocker'
  | 'comment'
  | 'attach'
  | 'undo'
  | 'configure'

export interface PermCtx {
  task?: Task
  userId?: string
  /** Divisions the actor leads — a lead's authority is bounded by these. */
  ledDivisions?: Division[]
}

export function can(role: Role, action: Action, ctx?: PermCtx): boolean {
  if (role === 'admin') return true
  if (role === 'exec') return false // Senior management observes; it does not operate the board.

  const task = ctx?.task
  const me = ctx?.userId
  const isOwner = task ? task.assigneeId === me : false
  const isCollab = task ? task.collaboratorIds.includes(me ?? '') : false
  const onTeam = isOwner || isCollab
  const leadsThis = task ? Boolean(ctx?.ledDivisions?.includes(task.division)) : false

  switch (action) {
    // Admin-exclusive per the flowchart's "Admin Exclusive Control" nodes.
    case 'edit_dates':
    case 'edit_priority':
    case 'delete':
    case 'approve':
    case 'undo':
    case 'configure':
      return false
    // A lead can move work between people inside their own division — that is what
    // owning a centre of excellence means. Everything else stays with the admin.
    case 'reassign':
      return role === 'lead' && leadsThis
    case 'create':
      return role === 'assignee' || role === 'lead'
    case 'edit_core':
      return isOwner || leadsThis
    case 'advance':
      return (role === 'assignee' || role === 'lead') && (isOwner || leadsThis)
    case 'blocker':
    case 'comment':
    case 'attach':
      return onTeam || leadsThis
    default:
      return false
  }
}

export function denyReason(action: Action, role: Role): string {
  if (role === 'admin') return ''
  if (role === 'exec') return 'Senior management has read-only access. Ask an admin to make the change.'
  const adminOnly = 'Admin control — dates, priority, approval, undo and deletion sit with the admin node.'
  switch (action) {
    case 'edit_dates':
    case 'edit_priority':
    case 'delete':
    case 'undo':
    case 'configure':
      return adminOnly
    case 'reassign':
      return role === 'lead'
        ? 'Leads can only reassign inside the divisions they own.'
        : adminOnly
    case 'approve':
      return 'Only an admin can approve work out of In Review.'
    case 'advance':
      return role === 'collaborator'
        ? 'Collaborators contribute — the assignee or the division lead moves the task.'
        : 'You can only move tasks assigned to you or inside a division you lead.'
    default:
      return 'You do not have access to this action.'
  }
}

/* ─── Store ──────────────────────────────────────────────────── */

export interface Filters {
  projectIds: string[]
  divisions: Division[]
  assigneeIds: string[]
  priorities: Priority[]
  query: string
  onlyMine: boolean
  onlyBlocked: boolean
  onlyOverdue: boolean
}

export const EMPTY_FILTERS: Filters = {
  projectIds: [],
  divisions: [],
  assigneeIds: [],
  priorities: [],
  query: '',
  onlyMine: false,
  onlyBlocked: false,
  onlyOverdue: false,
}

interface Toast {
  id: string
  message: string
  tone: 'ok' | 'warn' | 'error' | 'info'
  /** Attaches an inline Undo affordance to the toast. */
  undoId?: string
}

interface State {
  version: number
  users: User[]
  projects: Project[]
  tasks: Task[]
  campaigns: Campaign[]
  divisionLeads: Record<Division, string>
  notify: NotifySettings
  outbox: MailMessage[]
  history: HistoryEntry[]

  currentUserId: string
  view: ViewKey
  filters: Filters
  openTaskId: string | null
  composerOpen: boolean
  commandOpen: boolean
  toasts: Toast[]

  // selectors
  me: () => User
  role: () => Role
  ledDivisions: () => Division[]
  visibleTasks: () => Task[]
  taskById: (id: string) => Task | undefined
  userById: (id: string) => User | undefined
  projectById: (id: string) => Project | undefined
  notifyCtx: () => NotifyCtx

  // chrome
  setUser: (id: string) => void
  setView: (v: ViewKey) => void
  setFilters: (f: Partial<Filters>) => void
  resetFilters: () => void
  openTask: (id: string | null) => void
  setComposer: (open: boolean) => void
  setCommand: (open: boolean) => void
  toast: (message: string, tone?: Toast['tone'], undoId?: string) => void
  dismissToast: (id: string) => void

  // tasks
  createTask: (draft: Partial<Task> & { title: string }) => Task | null
  updateTask: (id: string, patch: Partial<Task>, summary?: string) => void
  moveStage: (id: string, stage: Stage) => { ok: boolean; message?: string }
  reorder: (id: string, stage: Stage, order: number) => void
  deleteTask: (id: string) => void
  approve: (id: string) => void
  requestRevisions: (id: string, note: string) => void

  addBlocker: (taskId: string, side: BlockerSide, description: string) => void
  resolveBlocker: (taskId: string, blockerId: string, note: string) => void
  addComment: (taskId: string, body: string, system?: boolean) => void
  addAttachment: (taskId: string, att: Omit<Attachment, 'id' | 'addedAt' | 'addedBy'>) => void
  removeAttachment: (taskId: string, attId: string) => void

  createProject: (p: Omit<Project, 'id'>) => void

  // governance
  undo: (entryId?: string) => void
  clearHistory: () => void

  // workspace
  setDivisionLead: (division: Division, userId: string) => void
  patchNotify: (patch: Partial<NotifySettings>) => void
  toggleRule: (rule: NotifyRule) => void
  runSweep: (opts?: { silent?: boolean }) => number
  queueDigests: () => number
  sendMessage: (id: string) => Promise<void>
  sendAllQueued: () => Promise<void>
  discardMessage: (id: string) => void
  clearOutbox: () => void

  resetDemo: () => void
}

function log(task: Task, kind: ActivityKind, actorId: string, summary: string): Task {
  return {
    ...task,
    updatedAt: iso(new Date()),
    activity: [{ id: uid('act'), kind, actorId, at: iso(new Date()), summary }, ...task.activity].slice(0, 60),
  }
}

const seed = buildSeed()

export const useStore = create<State>()(
  persist(
    (set, get) => {
      /**
       * Every state-changing action routes through here. It snapshots the affected tasks
       * before and after, so undo is a restore rather than a replay of inverse operations —
       * which is the only version that stays correct once actions compose.
       */
      function commit(
        label: string,
        kind: ActivityKind,
        taskIds: string[],
        mutate: (tasks: Task[]) => Task[],
      ): string {
        const s = get()
        const before = s.tasks.filter((t) => taskIds.includes(t.id)).map((t) => structuredClone(t))
        const nextTasks = mutate(s.tasks)
        const after = nextTasks.filter((t) => taskIds.includes(t.id)).map((t) => structuredClone(t))

        const entry: HistoryEntry = {
          id: uid('h'),
          at: iso(new Date()),
          actorId: s.currentUserId,
          label,
          kind,
          taskId: taskIds[0],
          before,
          after,
        }

        set({ tasks: nextTasks, history: [entry, ...s.history].slice(0, 80) })
        return entry.id
      }

      return {
        version: STORE_VERSION,
        users: seed.users,
        projects: seed.projects,
        tasks: seed.tasks,
        campaigns: seed.campaigns,
        divisionLeads: seed.divisionLeads,
        notify: DEFAULT_NOTIFY_SETTINGS,
        outbox: [],
        history: [],

        currentUserId: 'u-admin',
        view: 'pulse',
        filters: EMPTY_FILTERS,
        openTaskId: null,
        composerOpen: false,
        commandOpen: false,
        toasts: [],

        me: () => get().users.find((u) => u.id === get().currentUserId) ?? get().users[0],
        role: () => get().me().role,
        ledDivisions: () => {
          const me = get().me()
          const leads = get().divisionLeads
          return (Object.keys(leads) as Division[]).filter((d) => leads[d] === me.id)
        },
        taskById: (id) => get().tasks.find((t) => t.id === id),
        userById: (id) => get().users.find((u) => u.id === id),
        projectById: (id) => get().projects.find((p) => p.id === id),
        notifyCtx: () => {
          const s = get()
          return {
            tasks: s.tasks.filter((t) => !t.archived),
            users: s.users,
            projects: s.projects,
            settings: s.notify,
            divisionLeads: s.divisionLeads,
          }
        },

        visibleTasks: () => {
          const { tasks, filters, currentUserId } = get()
          return filterTasks(tasks, filters, currentUserId)
        },

        setUser: (id) => set({ currentUserId: id, openTaskId: null }),
        setView: (view) => set({ view, openTaskId: null }),
        setFilters: (f) => set((s) => ({ filters: { ...s.filters, ...f } })),
        resetFilters: () => set({ filters: EMPTY_FILTERS }),
        openTask: (id) => set({ openTaskId: id }),
        setComposer: (composerOpen) => set({ composerOpen }),
        setCommand: (commandOpen) => set({ commandOpen }),

        toast: (message, tone = 'ok', undoId) => {
          const id = uid('toast')
          set((s) => ({ toasts: [...s.toasts, { id, message, tone, undoId }] }))
          setTimeout(() => get().dismissToast(id), undoId ? 7000 : 4200)
        },
        dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

        createTask: (draft) => {
          const s = get()
          if (!can(s.role(), 'create')) {
            s.toast(denyReason('create', s.role()), 'error')
            return null
          }
          const division = (draft.division ?? 'SEO') as Division
          const now = new Date()
          const n = s.tasks.length + 1
          const task: Task = {
            id: uid('t'),
            code: `${division.slice(0, 3)}-${100 + n}`,
            title: draft.title,
            description: draft.description ?? '',
            projectId: draft.projectId ?? s.projects[0].id,
            division,
            assigneeId: draft.assigneeId ?? s.currentUserId,
            collaboratorIds: draft.collaboratorIds ?? [],
            startDate: draft.startDate ?? iso(now),
            endDate: draft.endDate ?? iso(new Date(now.getTime() + 7 * 86400000)),
            priority: draft.priority ?? 'medium',
            stage: 'open',
            blockers: [],
            attachments: draft.attachments ?? [],
            comments: [],
            activity: [
              {
                id: uid('act'),
                kind: 'created',
                actorId: s.currentUserId,
                at: iso(now),
                summary: `Created and routed to ${division.replace(/_/g, ' ')}`,
              },
            ],
            estimateHours: draft.estimateHours ?? 8,
            revisionCount: 0,
            createdAt: iso(now),
            updatedAt: iso(now),
            order: -Date.now(),
            aiNotes: draft.aiNotes,
            notified: [],
          }
          const undoId = commit(`Created ${task.code}`, 'created', [task.id], (tasks) => [task, ...tasks])
          s.toast(`${task.code} created — ${task.title}`, 'ok', undoId)
          get().runSweep({ silent: true })
          return task
        },

        updateTask: (id, patch, summary) => {
          const s = get()
          const task = s.taskById(id)
          if (!task) return

          const role = s.role()
          const permCtx: PermCtx = { task, userId: s.currentUserId, ledDivisions: s.ledDivisions() }
          const touchesDates = 'startDate' in patch || 'endDate' in patch
          const touchesPriority = 'priority' in patch
          const touchesAssignee = 'assigneeId' in patch

          if (touchesDates && !can(role, 'edit_dates', permCtx)) {
            s.toast(denyReason('edit_dates', role), 'error')
            return
          }
          if (touchesPriority && !can(role, 'edit_priority', permCtx)) {
            s.toast(denyReason('edit_priority', role), 'error')
            return
          }
          if (touchesAssignee && !can(role, 'reassign', permCtx)) {
            s.toast(denyReason('reassign', role), 'error')
            return
          }
          if (!touchesDates && !touchesPriority && !touchesAssignee && !can(role, 'edit_core', permCtx)) {
            s.toast('You can only edit tasks assigned to you or inside a division you lead.', 'error')
            return
          }

          const kind: ActivityKind = touchesDates
            ? 'dates'
            : touchesPriority
              ? 'priority'
              : touchesAssignee
                ? 'assignee'
                : 'comment'
          const auto =
            summary ??
            (touchesDates
              ? `Dates changed to ${fmtDate(patch.startDate ?? task.startDate)} → ${fmtDate(patch.endDate ?? task.endDate)}`
              : touchesPriority
                ? `Priority set to ${patch.priority}`
                : touchesAssignee
                  ? `Reassigned to ${s.userById(patch.assigneeId!)?.name ?? 'someone'}`
                  : 'Details updated')

          // Reassignment re-arms the "assigned" notification for the new owner.
          const clearNotify = touchesAssignee
            ? { notified: (task.notified ?? []).filter((k) => k !== 'assigned') }
            : {}

          const undoId = commit(auto, kind, [id], (tasks) =>
            tasks.map((t) => (t.id === id ? log({ ...t, ...patch, ...clearNotify }, kind, s.currentUserId, auto) : t)),
          )
          s.toast(auto, 'ok', undoId)
          get().runSweep({ silent: true })
        },

        moveStage: (id, stage) => {
          const s = get()
          const task = s.taskById(id)
          if (!task) return { ok: false }
          const role = s.role()
          const permCtx: PermCtx = { task, userId: s.currentUserId, ledDivisions: s.ledDivisions() }

          if (task.stage === stage) return { ok: true }

          // Gate 1: only an admin closes a task, and only out of In Review.
          if (stage === 'completed') {
            if (role !== 'admin') {
              const msg = 'Only an admin can mark a task Completed.'
              s.toast(msg, 'error')
              return { ok: false, message: msg }
            }
            if (task.stage !== 'in_review') {
              const msg = 'Tasks must pass through In Review before they can be completed.'
              s.toast(msg, 'warn')
              return { ok: false, message: msg }
            }
          }

          // Gate 2: an open blocker freezes forward motion.
          const openBlocker = task.blockers.find((b) => !b.resolvedAt)
          const order: Stage[] = ['open', 'start', 'in_progress', 'in_review', 'completed']
          const forward = order.indexOf(stage) > order.indexOf(task.stage)
          if (openBlocker && forward) {
            const msg = `Blocked (${openBlocker.side}) — resolve the blocker before moving this forward.`
            s.toast(msg, 'warn')
            return { ok: false, message: msg }
          }

          // Gate 3: assignee / lead / collaborator rights.
          if (role !== 'admin' && !can(role, 'advance', permCtx)) {
            const msg = denyReason('advance', role)
            s.toast(msg, 'error')
            return { ok: false, message: msg }
          }

          const completing = stage === 'completed'
          const label = `Moved ${task.stage.replace('_', ' ')} → ${stage.replace('_', ' ')}`
          const undoId = commit(label, 'stage', [id], (tasks) =>
            tasks.map((t) =>
              t.id === id
                ? log(
                    {
                      ...t,
                      stage,
                      completedAt: completing ? iso(new Date()) : undefined,
                      slaDueAt: completing ? t.endDate : undefined,
                      // A new stage re-arms the stage notification.
                      notified: (t.notified ?? []).filter((k) => !k.startsWith('stage:')),
                    },
                    'stage',
                    s.currentUserId,
                    label,
                  )
                : t,
            ),
          )
          s.toast(`${task.code} · ${label}`, 'ok', undoId)
          get().runSweep({ silent: true })
          return { ok: true }
        },

        reorder: (id, stage, order) => {
          set((st) => ({ tasks: st.tasks.map((t) => (t.id === id ? { ...t, stage, order } : t)) }))
        },

        deleteTask: (id) => {
          const s = get()
          if (!can(s.role(), 'delete')) {
            s.toast(denyReason('delete', s.role()), 'error')
            return
          }
          const t = s.taskById(id)
          const undoId = commit(`Deleted ${t?.code ?? 'task'}`, 'deleted', [id], (tasks) =>
            tasks.map((x) => (x.id === id ? { ...x, archived: true } : x)),
          )
          set((st) => ({ openTaskId: st.openTaskId === id ? null : st.openTaskId }))
          s.toast(`${t?.code ?? 'Task'} deleted`, 'warn', undoId)
        },

        approve: (id) => {
          const s = get()
          if (s.role() !== 'admin') {
            s.toast(denyReason('approve', s.role()), 'error')
            return
          }
          const task = s.taskById(id)
          if (!task) return
          if (task.stage !== 'in_review') {
            s.toast('Tasks must pass through In Review before they can be completed.', 'warn')
            return
          }
          const undoId = commit(`Approved ${task.code}`, 'approved', [id], (tasks) =>
            tasks.map((t) =>
              t.id === id
                ? log(
                    {
                      ...t,
                      stage: 'completed',
                      completedAt: iso(new Date()),
                      slaDueAt: t.endDate,
                      notified: (t.notified ?? []).filter((k) => k !== 'completed'),
                    },
                    'approved',
                    s.currentUserId,
                    'Approved by admin',
                  )
                : t,
            ),
          )
          s.toast(`${task.code} approved and closed`, 'ok', undoId)
          get().runSweep({ silent: true })
        },

        requestRevisions: (id, note) => {
          const s = get()
          if (s.role() !== 'admin') {
            s.toast(denyReason('approve', s.role()), 'error')
            return
          }
          const task = s.taskById(id)
          if (!task) return
          const label = `Revisions requested — ${note || 'see comments'}`
          const undoId = commit(label, 'revisions', [id], (tasks) =>
            tasks.map((t) =>
              t.id === id
                ? log(
                    {
                      ...t,
                      stage: 'in_progress',
                      revisionCount: (t.revisionCount ?? 0) + 1,
                      comments: note
                        ? [
                            ...t.comments,
                            { id: uid('cmt'), authorId: s.currentUserId, body: `Revisions requested: ${note}`, createdAt: iso(new Date()) },
                          ]
                        : t.comments,
                    },
                    'revisions',
                    s.currentUserId,
                    label,
                  )
                : t,
            ),
          )
          s.toast('Sent back for revisions', 'warn', undoId)
          get().runSweep({ silent: true })
        },

        addBlocker: (taskId, side, description) => {
          const s = get()
          const task = s.taskById(taskId)
          if (!task) return
          if (!can(s.role(), 'blocker', { task, userId: s.currentUserId, ledDivisions: s.ledDivisions() })) {
            s.toast('Only the task team, its division lead or an admin can raise a blocker.', 'error')
            return
          }
          const blocker: Blocker = {
            id: uid('blk'),
            side,
            description,
            raisedAt: iso(new Date()),
            raisedBy: s.currentUserId,
          }
          const label = `${side === 'client' ? 'Client-side' : 'Internal'} blocker raised`
          const undoId = commit(label, 'blocker_raised', [taskId], (tasks) =>
            tasks.map((t) => (t.id === taskId ? log({ ...t, blockers: [blocker, ...t.blockers] }, 'blocker_raised', s.currentUserId, label) : t)),
          )
          s.toast(`${label} — task frozen`, 'warn', undoId)
          get().runSweep({ silent: true })
        },

        resolveBlocker: (taskId, blockerId, note) => {
          const s = get()
          const label = `Blocker resolved${note ? ` — ${note}` : ''}`
          const undoId = commit(label, 'blocker_resolved', [taskId], (tasks) =>
            tasks.map((t) =>
              t.id === taskId
                ? log(
                    {
                      ...t,
                      blockers: t.blockers.map((b) =>
                        b.id === blockerId ? { ...b, resolvedAt: iso(new Date()), resolutionNote: note } : b,
                      ),
                    },
                    'blocker_resolved',
                    s.currentUserId,
                    label,
                  )
                : t,
            ),
          )
          s.toast('Blocker cleared — task is moving again', 'ok', undoId)
        },

        addComment: (taskId, body, system) => {
          set((st) => ({
            tasks: st.tasks.map((t) =>
              t.id === taskId
                ? log(
                    {
                      ...t,
                      comments: [
                        ...t.comments,
                        { id: uid('cmt'), authorId: st.currentUserId, body, createdAt: iso(new Date()), system },
                      ],
                    },
                    'comment',
                    st.currentUserId,
                    system ? 'Engine note added' : 'Comment added',
                  )
                : t,
            ),
          }))
        },

        addAttachment: (taskId, att) => {
          const s = get()
          const task = s.taskById(taskId)
          if (!task) return
          if (!can(s.role(), 'attach', { task, userId: s.currentUserId, ledDivisions: s.ledDivisions() })) {
            s.toast('Only the task team can attach files.', 'error')
            return
          }
          set((st) => ({
            tasks: st.tasks.map((t) =>
              t.id === taskId
                ? log(
                    {
                      ...t,
                      attachments: [...t.attachments, { ...att, id: uid('att'), addedAt: iso(new Date()), addedBy: st.currentUserId }],
                    },
                    'attachment',
                    st.currentUserId,
                    `${att.kind === 'link' ? 'Link' : 'File'} attached — ${att.name}`,
                  )
                : t,
            ),
          }))
        },

        removeAttachment: (taskId, attId) => {
          set((st) => ({
            tasks: st.tasks.map((t) => (t.id === taskId ? { ...t, attachments: t.attachments.filter((a) => a.id !== attId) } : t)),
          }))
        },

        createProject: (p) => {
          const s = get()
          if (s.role() !== 'admin') {
            s.toast('Only an admin can onboard a project.', 'error')
            return
          }
          set((st) => ({ projects: [...st.projects, { ...p, id: uid('p') }] }))
          s.toast(`${p.name} onboarded`, 'ok')
        },

        /* ── Governance ────────────────────────────────────── */

        undo: (entryId) => {
          const s = get()
          if (!can(s.role(), 'undo')) {
            s.toast(denyReason('undo', s.role()), 'error')
            return
          }
          const entry = entryId ? s.history.find((h) => h.id === entryId && !h.undone) : s.history.find((h) => !h.undone)
          if (!entry) {
            s.toast('Nothing left to undo', 'info')
            return
          }

          const beforeIds = new Set(entry.before.map((t) => t.id))
          const createdIds = entry.after.filter((t) => !beforeIds.has(t.id)).map((t) => t.id)

          set((st) => {
            let tasks = st.tasks
            // Restore prior snapshots.
            tasks = tasks.map((t) => {
              const prior = entry.before.find((b) => b.id === t.id)
              return prior ? { ...structuredClone(prior), updatedAt: iso(new Date()) } : t
            })
            // Anything the action created is removed outright.
            tasks = tasks.filter((t) => !createdIds.includes(t.id))
            return {
              tasks,
              history: st.history.map((h) => (h.id === entry.id ? { ...h, undone: true } : h)),
            }
          })

          // Leave a trace on the task so the audit trail stays honest.
          if (entry.before.length) {
            set((st) => ({
              tasks: st.tasks.map((t) =>
                beforeIds.has(t.id) ? log(t, 'undo', st.currentUserId, `Undone: ${entry.label}`) : t,
              ),
            }))
          }

          s.toast(`Undone — ${entry.label}`, 'info')
        },

        clearHistory: () => set({ history: [] }),

        /* ── Workspace / notifications ─────────────────────── */

        setDivisionLead: (division, userId) => {
          const s = get()
          if (!can(s.role(), 'configure')) {
            s.toast(denyReason('configure', s.role()), 'error')
            return
          }
          set((st) => ({ divisionLeads: { ...st.divisionLeads, [division]: userId } }))
          s.toast(`${s.userById(userId)?.name} now leads ${division.replace(/_/g, ' ')}`, 'ok')
        },

        patchNotify: (patch) => {
          const s = get()
          if (!can(s.role(), 'configure')) {
            s.toast(denyReason('configure', s.role()), 'error')
            return
          }
          set((st) => ({ notify: { ...st.notify, ...patch } }))
        },

        toggleRule: (rule) => {
          const s = get()
          if (!can(s.role(), 'configure')) {
            s.toast(denyReason('configure', s.role()), 'error')
            return
          }
          set((st) => ({ notify: { ...st.notify, rules: { ...st.notify.rules, [rule]: !st.notify.rules[rule] } } }))
        },

        runSweep: (opts) => {
          const s = get()
          if (!s.notify.enabled) return 0
          const { messages, marks } = sweep(s.notifyCtx())
          if (!messages.length) return 0

          set((st) => ({
            outbox: [...messages, ...st.outbox].slice(0, 300),
            tasks: st.tasks.map((t) => {
              const mark = marks.find((m) => m.taskId === t.id)
              return mark ? { ...t, notified: [...(t.notified ?? []), ...mark.keys] } : t
            }),
          }))

          if (!opts?.silent) {
            s.toast(`${messages.length} notification${messages.length === 1 ? '' : 's'} queued`, 'info')
          }
          // Auto-send only when an admin has explicitly turned review-before-send off.
          if (!s.notify.reviewBeforeSend) void get().sendAllQueued()
          return messages.length
        },

        queueDigests: () => {
          const s = get()
          const ctx = s.notifyCtx()
          const digests = s.users
            .filter((u) => u.role === 'assignee' || u.role === 'lead')
            .map((u) => composeDigest(u.id, ctx))
            .filter(Boolean) as MailMessage[]
          set((st) => ({ outbox: [...digests, ...st.outbox].slice(0, 300) }))
          s.toast(`${digests.length} weekly digests queued`, 'info')
          return digests.length
        },

        sendMessage: async (id) => {
          const s = get()
          const msg = s.outbox.find((m) => m.id === id)
          if (!msg) return
          const res = await sendMail(msg)
          set((st) => ({
            outbox: st.outbox.map((m) =>
              m.id === id
                ? {
                    ...m,
                    status: res.ok ? 'sent' : 'failed',
                    sentAt: res.ok ? iso(new Date()) : undefined,
                    live: res.live,
                    error: res.error,
                  }
                : m,
            ),
          }))
          if (msg.taskId) {
            set((st) => ({
              tasks: st.tasks.map((t) =>
                t.id === msg.taskId ? log(t, 'notified', 'u-admin', `${res.live ? 'Emailed' : 'Marked sent'} — ${msg.subject}`) : t,
              ),
            }))
          }
          s.toast(res.ok ? (res.live ? 'Sent via Workspace' : 'Marked as sent (no transport configured)') : `Delivery failed — ${res.error}`, res.ok ? 'ok' : 'error')
        },

        sendAllQueued: async () => {
          const queued = get().outbox.filter((m) => m.status === 'queued')
          for (const m of queued) await get().sendMessage(m.id)
          if (queued.length) get().toast(`${queued.length} message${queued.length === 1 ? '' : 's'} dispatched`, 'ok')
        },

        discardMessage: (id) => set((st) => ({ outbox: st.outbox.filter((m) => m.id !== id) })),
        clearOutbox: () => set({ outbox: [] }),

        resetDemo: () => {
          const fresh = buildSeed()
          set({
            users: fresh.users,
            projects: fresh.projects,
            tasks: fresh.tasks,
            campaigns: fresh.campaigns,
            divisionLeads: fresh.divisionLeads,
            notify: DEFAULT_NOTIFY_SETTINGS,
            outbox: [],
            history: [],
            filters: EMPTY_FILTERS,
            openTaskId: null,
            currentUserId: 'u-admin',
          })
          get().toast('Workspace reset to the seeded dataset', 'info')
        },
      }
    },
    {
      name: 'thelab.workspace',
      version: STORE_VERSION,
      partialize: (s) => ({
        version: s.version,
        users: s.users,
        projects: s.projects,
        tasks: s.tasks,
        campaigns: s.campaigns,
        divisionLeads: s.divisionLeads,
        notify: s.notify,
        outbox: s.outbox,
        history: s.history,
        currentUserId: s.currentUserId,
        view: s.view,
      }),
      migrate: (persisted: unknown, version) => {
        // Any schema bump rebuilds the demo rather than half-migrating a fixture.
        if (version !== STORE_VERSION) {
          const fresh = buildSeed()
          return {
            ...(persisted as object),
            ...fresh,
            notify: DEFAULT_NOTIFY_SETTINGS,
            outbox: [],
            history: [],
            version: STORE_VERSION,
          } as never
        }
        return persisted as never
      },
    },
  ),
)

// Dev-only handle so the workspace can be driven and inspected from the console.
if (import.meta.env.DEV) {
  ;(window as unknown as { theLab: typeof useStore }).theLab = useStore
}

/**
 * The context the intelligence engine reads. Memoised because the engine caches its
 * derived reads against the identity of the tasks array — a fresh array on every render
 * would defeat that and turn every sort into a full recomputation.
 */
export function useCtx() {
  const tasks = useStore((s) => s.tasks)
  const users = useStore((s) => s.users)
  const projects = useStore((s) => s.projects)
  return useMemo(() => ({ tasks: tasks.filter((t) => !t.archived), users, projects }), [tasks, users, projects])
}

/** Divisions the current user leads. Memoised for the same reason as `useCtx`. */
export function useLedDivisions(): Division[] {
  const currentUserId = useStore((s) => s.currentUserId)
  const divisionLeads = useStore((s) => s.divisionLeads)
  return useMemo(
    () => (Object.keys(divisionLeads) as Division[]).filter((d) => divisionLeads[d] === currentUserId),
    [divisionLeads, currentUserId],
  )
}

/**
 * Filtered task list for the views. A hook rather than a selector: `visibleTasks()` builds a
 * new array on every call, which a zustand selector would treat as a changed snapshot.
 */
export function useVisibleTasks(): Task[] {
  const tasks = useStore((s) => s.tasks)
  const filters = useStore((s) => s.filters)
  const currentUserId = useStore((s) => s.currentUserId)
  return useMemo(() => filterTasks(tasks, filters, currentUserId), [tasks, filters, currentUserId])
}

function filterTasks(tasks: Task[], filters: Filters, currentUserId: string): Task[] {
  const q = filters.query.trim().toLowerCase()
  return tasks.filter((t) => {
    if (t.archived) return false
    if (filters.projectIds.length && !filters.projectIds.includes(t.projectId)) return false
    if (filters.divisions.length && !filters.divisions.includes(t.division)) return false
    if (filters.assigneeIds.length && !filters.assigneeIds.includes(t.assigneeId)) return false
    if (filters.priorities.length && !filters.priorities.includes(t.priority)) return false
    if (filters.onlyMine && t.assigneeId !== currentUserId && !t.collaboratorIds.includes(currentUserId)) return false
    if (filters.onlyBlocked && !t.blockers.some((b) => !b.resolvedAt)) return false
    if (filters.onlyOverdue && (t.stage === 'completed' || new Date(t.endDate) >= new Date())) return false
    if (q) {
      const hay = `${t.title} ${t.description} ${t.code} ${t.division}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

/** Preview a rule's message for a task without queueing it — used by the Tools previewer. */
export function previewMessage(rule: NotifyRule, task: Task, ctx: NotifyCtx) {
  return composeFor(rule, task, ctx)
}
