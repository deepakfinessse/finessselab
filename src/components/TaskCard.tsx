import { motion } from 'framer-motion'
import { Link2, MessageSquare, Paperclip, Users } from 'lucide-react'
import clsx from 'clsx'
import { DIVISION_META, PRIORITY_META, TONE, type Task } from '@/lib/types'
import { dueLabel, daysUntil } from '@/lib/date'
import { riskFor, type Ctx } from '@/lib/ai'
import { Avatar, AvatarStack, Dot, spring } from './ui'
import { useStore } from '@/lib/store'

const BAND_TONE: Record<string, string | null> = {
  safe: null,
  watch: TONE.yellow,
  at_risk: TONE.orange,
  critical: TONE.red,
}

export function TaskCard({
  task,
  ctx,
  compact = false,
  dragging = false,
  onOpen,
}: {
  task: Task
  ctx: Ctx
  compact?: boolean
  dragging?: boolean
  onOpen?: () => void
}) {
  const users = useStore((s) => s.users)
  const projects = useStore((s) => s.projects)
  const assignee = users.find((u) => u.id === task.assigneeId)
  const collabs = task.collaboratorIds.map((id) => users.find((u) => u.id === id))
  const project = projects.find((p) => p.id === task.projectId)
  const div = DIVISION_META[task.division]
  const prio = PRIORITY_META[task.priority]
  const risk = riskFor(task, ctx)
  const openBlocker = task.blockers.find((b) => !b.resolvedAt)
  const overdue = task.stage !== 'completed' && daysUntil(task.endDate) < 0
  const bandTone = BAND_TONE[risk.band]

  return (
    <motion.div
      layout={!dragging}
      onClick={onOpen}
      whileHover={dragging ? undefined : { y: -2 }}
      transition={spring}
      className={clsx('card relative cursor-pointer overflow-hidden p-3.5', dragging && 'dragging rotate-[0.6deg]')}
      style={
        openBlocker
          ? { borderColor: `color-mix(in srgb, ${TONE.orange} 28%, transparent)` }
          : undefined
      }
    >
      {/* Header: one dot for the division, one mono code, priority only when it is high. */}
      <div className="mb-2.5 flex items-center gap-2">
        <Dot tone={div.tone} />
        <span className="text-[11px] text-[var(--text-2)]">{div.label}</span>
        <span className="label ml-auto !tracking-[0.1em]">{task.code}</span>
      </div>

      <h4 className="mb-2.5 text-[13.5px] font-medium leading-[1.35] tracking-[-0.015em] text-bone line-clamp-2">
        {task.title}
      </h4>

      {!compact && project && (
        <div className="mb-3 truncate text-[11px] text-[var(--text-4)]">{project.client}</div>
      )}

      {(openBlocker || prio.weight >= 3) && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {openBlocker && (
            <span
              className="chip-mono !px-2 !py-0.5"
              title={openBlocker.description}
              style={{
                background: `color-mix(in srgb, ${TONE.orange} 12%, transparent)`,
                borderColor: `color-mix(in srgb, ${TONE.orange} 28%, transparent)`,
                color: TONE.orange,
              }}
            >
              Blocked · {openBlocker.side === 'client' ? 'Client' : 'Internal'}
            </span>
          )}
          {prio.weight >= 3 && (
            <span
              className="chip-mono !px-2 !py-0.5"
              style={{
                background: `color-mix(in srgb, ${prio.tone} 12%, transparent)`,
                borderColor: `color-mix(in srgb, ${prio.tone} 26%, transparent)`,
                color: prio.tone,
              }}
            >
              {prio.label}
            </span>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        <Avatar user={assignee} size={21} />
        {collabs.length > 0 && (
          <span className="flex items-center gap-1 text-[var(--text-4)]">
            <Users size={10} />
            <AvatarStack users={collabs} size={17} />
          </span>
        )}

        <div className="numeral ml-auto flex items-center gap-2.5 text-[10.5px] text-[var(--text-4)]">
          {task.attachments.length > 0 && (
            <span className="flex items-center gap-1">
              {task.attachments.some((a) => a.kind === 'link') ? <Link2 size={10} /> : <Paperclip size={10} />}
              {task.attachments.length}
            </span>
          )}
          {task.comments.length > 0 && (
            <span className="flex items-center gap-1">
              <MessageSquare size={10} />
              {task.comments.length}
            </span>
          )}
          <span style={overdue ? { color: TONE.red } : daysUntil(task.endDate) <= 2 ? { color: TONE.yellow } : undefined}>
            {task.stage === 'completed' ? 'done' : dueLabel(task.endDate)}
          </span>
        </div>
      </div>

      {/* Risk reads along the bottom edge — no colour unless there is something to say. */}
      {bandTone && task.stage !== 'completed' && (
        <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.04]">
          <motion.div
            className="h-full"
            style={{ background: bandTone }}
            initial={{ width: 0 }}
            animate={{ width: `${risk.score}%` }}
            transition={{ duration: 0.8, ease: [0.32, 0.72, 0, 1] }}
          />
        </div>
      )}
    </motion.div>
  )
}
