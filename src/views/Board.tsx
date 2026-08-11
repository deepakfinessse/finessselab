import { useMemo, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useDroppable } from '@dnd-kit/core'
import { AnimatePresence, motion } from 'framer-motion'
import { Lock, Plus, Sparkles } from 'lucide-react'
import clsx from 'clsx'

import { STAGES, STAGE_META, type Stage, type Task } from '@/lib/types'
import { useCtx, useStore, useVisibleTasks } from '@/lib/store'
import { TaskCard } from '@/components/TaskCard'
import { Empty, spring } from '@/components/ui'
import { riskFor } from '@/lib/ai'

function SortableCard({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const ctx = useCtx()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { stage: task.stage },
  })

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.28 : 1 }}
      {...attributes}
      {...listeners}
      className="touch-none"
    >
      <TaskCard task={task} ctx={ctx} onOpen={onOpen} />
    </div>
  )
}

function Column({
  stage,
  tasks,
  onOpen,
  locked,
}: {
  stage: Stage
  tasks: Task[]
  onOpen: (id: string) => void
  locked: boolean
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col-${stage}`, data: { stage } })
  const meta = STAGE_META[stage]
  const setComposer = useStore((s) => s.setComposer)
  const hours = tasks.reduce((a, t) => a + t.estimateHours, 0)

  return (
    <div className="flex w-[290px] shrink-0 snap-start flex-col md:w-auto md:min-w-0 md:flex-1">
      <div className="mb-3 flex items-center gap-2 px-1">
        <span className="h-[5px] w-[5px] rounded-full" style={{ background: meta.tone }} />
        <span className="text-[12px] font-medium tracking-[-0.01em] text-[var(--text-2)]">{meta.label}</span>
        <span className="numeral text-[11px] text-[var(--text-4)]">{tasks.length}</span>
        {locked && (
          <span title="Admin-only column — work enters here through approval." className="text-[var(--text-4)]">
            <Lock size={10} />
          </span>
        )}
        {stage === 'open' && (
          <button
            onClick={() => setComposer(true)}
            className="ml-auto grid h-5 w-5 place-items-center rounded-md text-[var(--text-4)] transition hover:bg-white/10 hover:text-bone"
            aria-label="New task"
          >
            <Plus size={12} />
          </button>
        )}
        {stage !== 'open' && hours > 0 && (
          <span className="numeral ml-auto text-[10px] text-[var(--text-4)]">{hours}h</span>
        )}
      </div>

      <div
        ref={setNodeRef}
        className={clsx(
          'relative min-h-[180px] flex-1 space-y-2 rounded-2xl border border-transparent p-2 transition-colors duration-300',
          isOver && 'border-white/20 bg-white/[0.03]',
        )}
      >
        {/* Column tint so each lane reads as its own material */}
        <div
          className="pointer-events-none absolute inset-0 rounded-2xl opacity-[0.05]"
          style={{ background: `linear-gradient(180deg, ${meta.tone}, transparent 42%)` }}
        />
        <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          <AnimatePresence mode="popLayout">
            {tasks.map((t) => (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={spring}
              >
                <SortableCard task={t} onOpen={() => onOpen(t.id)} />
              </motion.div>
            ))}
          </AnimatePresence>
        </SortableContext>

        {tasks.length === 0 && (
          <div className="grid h-full min-h-[140px] place-items-center rounded-2xl border border-dashed border-white/[0.05]">
            <span className="label max-w-[80%] text-center !normal-case !tracking-normal">{meta.description}</span>
          </div>
        )}
      </div>
    </div>
  )
}

export function Board() {
  const visible = useVisibleTasks()
  const moveStage = useStore((s) => s.moveStage)
  const reorder = useStore((s) => s.reorder)
  const openTask = useStore((s) => s.openTask)
  const role = useStore((s) => s.role())
  const ctx = useCtx()

  const [activeId, setActiveId] = useState<string | null>(null)
  /** Optimistic stage overrides while a drag is in flight. */
  const [ghost, setGhost] = useState<Record<string, Stage>>({})
  const [localOrder, setLocalOrder] = useState<string[] | null>(null)

  // Mouse and touch are split rather than unified under PointerSensor so each input gets the
  // activation it deserves: a 6px nudge for a cursor, a short press-and-hold for a thumb
  // (which keeps vertical scrolling on mobile from being swallowed by the drag).
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const columns = useMemo(() => {
    const map: Record<Stage, Task[]> = { open: [], start: [], in_progress: [], in_review: [], completed: [] }
    for (const t of visible) {
      const stage = ghost[t.id] ?? t.stage
      map[stage].push(t)
    }
    for (const s of STAGES) {
      map[s].sort((a, b) => {
        if (localOrder) {
          const ia = localOrder.indexOf(a.id)
          const ib = localOrder.indexOf(b.id)
          if (ia !== -1 && ib !== -1) return ia - ib
        }
        // Risk-first ordering: the work most likely to slip floats to the top.
        const ra = riskFor(a, ctx).score
        const rb = riskFor(b, ctx).score
        if (rb !== ra) return rb - ra
        return a.order - b.order
      })
    }
    return map
  }, [visible, ghost, localOrder, ctx])

  const active = activeId ? visible.find((t) => t.id === activeId) : null

  function stageOf(id: string): Stage | null {
    if (typeof id === 'string' && id.startsWith('col-')) return id.slice(4) as Stage
    const t = visible.find((x) => x.id === id)
    return t ? (ghost[t.id] ?? t.stage) : null
  }

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id))
  }

  function onDragOver(e: DragOverEvent) {
    const { active, over } = e
    if (!over) return
    const from = stageOf(String(active.id))
    const to = stageOf(String(over.id))
    if (!from || !to) return

    if (from !== to) {
      setGhost((g) => ({ ...g, [String(active.id)]: to }))
      return
    }
    // Reorder inside the same lane
    const ids = columns[to].map((t) => t.id)
    const oldIndex = ids.indexOf(String(active.id))
    const newIndex = ids.indexOf(String(over.id))
    if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
      setLocalOrder(arrayMove(ids, oldIndex, newIndex))
    }
  }

  function onDragEnd(e: DragEndEvent) {
    const id = String(e.active.id)
    const task = visible.find((t) => t.id === id)
    const target = ghost[id]
    setActiveId(null)

    if (task && target && target !== task.stage) {
      const res = moveStage(id, target)
      if (!res.ok) {
        // Snap back — the state machine refused the transition.
        setGhost({})
        setLocalOrder(null)
        return
      }
    }

    // Persist the within-column ordering.
    if (localOrder && task) {
      const stage = target ?? task.stage
      localOrder.forEach((tid, i) => {
        const t = visible.find((x) => x.id === tid)
        if (t) reorder(tid, ghost[tid] ?? t.stage, i)
      })
      void stage
    }
    setGhost({})
    setLocalOrder(null)
  }

  if (!visible.length) {
    return (
      <Empty
        icon={<Sparkles size={26} />}
        title="Nothing matches those filters"
        sub="Clear a filter or press ⌘K and describe the task you want to create."
      />
    )
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActiveId(null)
        setGhost({})
        setLocalOrder(null)
      }}
    >
      <div className="scroll-x no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4 md:mx-0 md:snap-none md:gap-4 md:overflow-visible md:px-0">
        {STAGES.map((stage) => (
          <Column
            key={stage}
            stage={stage}
            tasks={columns[stage]}
            onOpen={openTask}
            locked={stage === 'completed' && role !== 'admin'}
          />
        ))}
      </div>

      <DragOverlay dropAnimation={{ duration: 240, easing: 'cubic-bezier(0.32,0.72,0,1)' }}>
        {active ? (
          <div className="w-[280px] rotate-1">
            <TaskCard task={active} ctx={ctx} dragging />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
