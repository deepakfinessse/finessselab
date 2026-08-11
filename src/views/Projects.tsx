import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, Building2, Plus } from 'lucide-react'

import { useCtx, useStore } from '@/lib/store'
import { DIVISION_GROUPS, DIVISION_META, TONE, type Division } from '@/lib/types'
import { addDays, daysUntil, fmtDateFull, iso } from '@/lib/date'
import { Avatar, Card, Meter, Modal, Pill, Ring, spring } from '@/components/ui'

export function Projects() {
  const projects = useStore((s) => s.projects)
  const tasks = useCtx().tasks
  const users = useStore((s) => s.users)
  const role = useStore((s) => s.role())
  const setFilters = useStore((s) => s.setFilters)
  const resetFilters = useStore((s) => s.resetFilters)
  const setView = useStore((s) => s.setView)
  const createProject = useStore((s) => s.createProject)

  const [onboardOpen, setOnboardOpen] = useState(false)

  const rows = useMemo(
    () =>
      projects.map((p) => {
        const mine = tasks.filter((t) => t.projectId === p.id)
        const done = mine.filter((t) => t.stage === 'completed')
        const overdue = mine.filter((t) => t.stage !== 'completed' && daysUntil(t.endDate) < 0)
        const blocked = mine.filter((t) => t.blockers.some((b) => !b.resolvedAt))
        const team = [...new Set(mine.map((t) => t.assigneeId))]
        const hours = mine.reduce((a, t) => a + t.estimateHours, 0)
        const burn = p.retainerHours ? hours / p.retainerHours : 0
        return { project: p, mine, done, overdue, blocked, team, hours, burn }
      }),
    [projects, tasks],
  )

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div>
          <h1 className="display text-[26px] text-bone md:text-[34px]">Projects</h1>
          <p className="mt-2 text-[12.5px] text-[var(--text-3)]">
            Onboarding routes a project into divisions. Divisions decide who can be assigned.
          </p>
        </div>
        {role === 'admin' && (
          <button className="btn-primary ml-auto shrink-0" onClick={() => setOnboardOpen(true)}>
            <Plus size={12} /> Onboard project
          </button>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {rows.map(({ project: p, mine, done, overdue, blocked, team, hours, burn }, i) => {
          const pct = mine.length ? done.length / mine.length : 0
          const daysLeft = daysUntil(p.targetAt)
          return (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.07, ...spring }}
            >
              <Card className="specular group relative h-full overflow-hidden p-5">
                <div className="mb-4 flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="label mb-1.5">{p.client}</p>
                    <h2 className="text-[17px] font-medium leading-snug tracking-[-0.03em] text-bone">{p.name}</h2>
                  </div>
                  <Ring value={pct} size={46} label={`${Math.round(pct * 100)}%`} />
                </div>

                <p className="mb-4 text-[12.5px] leading-relaxed text-[var(--text-3)]">{p.brief}</p>

                <div className="mb-4 flex flex-wrap gap-1.5">
                  {p.divisions.map((d) => (
                    <button
                      key={d}
                      onClick={() => {
                        resetFilters()
                        setFilters({ projectIds: [p.id], divisions: [d] })
                        setView('board')
                      }}
                      className="chip-mono transition-colors hover:text-bone"
                      style={{
                        borderColor: `color-mix(in srgb, ${DIVISION_META[d].tone} 26%, transparent)`,
                        color: DIVISION_META[d].tone,
                      }}
                    >
                      {DIVISION_META[d].label}
                    </button>
                  ))}
                </div>

                <div className="mb-4 grid grid-cols-4 gap-2 border-y border-white/[0.06] py-3">
                  <Metric label="Tasks" value={mine.length} />
                  <Metric label="Overdue" value={overdue.length} tone={overdue.length ? TONE.red : undefined} />
                  <Metric label="Blocked" value={blocked.length} tone={blocked.length ? TONE.orange : undefined} />
                  <Metric label="Days left" value={daysLeft} tone={daysLeft < 14 ? TONE.yellow : undefined} />
                </div>

                <div className="mb-3">
                  <div className="mb-1.5 flex items-baseline justify-between">
                    <span className="label">Retainer burn</span>
                    <span
                      className="numeral text-[11px]"
                      style={{ color: burn > 1 ? TONE.red : burn > 0.85 ? TONE.yellow : 'var(--text-3)' }}
                    >
                      {hours}h / {p.retainerHours}h
                    </span>
                  </div>
                  <Meter
                    value={Math.min(1, burn)}
                    tone={burn > 1 ? TONE.red : burn > 0.85 ? TONE.yellow : TONE.green}
                    height={4}
                    delay={i * 0.07}
                  />
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center">
                    {team.slice(0, 5).map((id, j) => (
                      <div key={id} style={{ marginLeft: j === 0 ? 0 : -7 }}>
                        <Avatar user={users.find((u) => u.id === id)} size={22} ring />
                      </div>
                    ))}
                  </div>
                  <span className="label">target {fmtDateFull(p.targetAt)}</span>
                  <button
                    onClick={() => {
                      resetFilters()
                      setFilters({ projectIds: [p.id] })
                      setView('board')
                    }}
                    className="btn-quiet ml-auto"
                  >
                    Open board <ArrowRight size={11} />
                  </button>
                </div>
              </Card>
            </motion.div>
          )
        })}
      </div>

      <OnboardModal open={onboardOpen} onClose={() => setOnboardOpen(false)} onCreate={createProject} />
    </div>
  )
}

function Metric({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div>
      <p className="label mb-1.5">{label}</p>
      <p className="numeral text-[19px] leading-none" style={{ color: tone ?? 'var(--text)' }}>
        {value}
      </p>
    </div>
  )
}

function OnboardModal({
  open,
  onClose,
  onCreate,
}: {
  open: boolean
  onClose: () => void
  onCreate: (p: Parameters<ReturnType<typeof useStore.getState>['createProject']>[0]) => void
}) {
  const [name, setName] = useState('')
  const [client, setClient] = useState('')
  const [brief, setBrief] = useState('')
  const [divisions, setDivisions] = useState<Division[]>([])
  const [retainer, setRetainer] = useState(160)
  const [weeks, setWeeks] = useState(8)

  function reset() {
    setName('')
    setClient('')
    setBrief('')
    setDivisions([])
    setRetainer(160)
    setWeeks(8)
  }

  return (
    <Modal open={open} onClose={onClose} width={640}>
      <div className="p-5 md:p-6">
        <div className="mb-5 flex items-center gap-2">
          <Building2 size={14} className="text-[var(--text-3)]" />
          <span className="label">Project onboarding</span>
        </div>

        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <div className="label mb-2">Project name</div>
              <input value={name} onChange={(e) => setName(e.target.value)} className="field" placeholder="Arcline Commerce Rebuild" />
            </div>
            <div>
              <div className="label mb-2">Client</div>
              <input value={client} onChange={(e) => setClient(e.target.value)} className="field" placeholder="Arcline Retail Group" />
            </div>
          </div>

          <div>
            <div className="label mb-2">Brief</div>
            <textarea
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              rows={2}
              className="field resize-none"
              placeholder="What are we actually solving?"
            />
          </div>

          <div>
            <div className="label mb-2.5">Division routing — pick every centre of excellence in scope</div>
            <div className="space-y-3">
              {Object.entries(DIVISION_GROUPS).map(([group, list]) => (
                <div key={group}>
                  <p className="label mb-2">{group}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {list.map((d) => {
                      const on = divisions.includes(d)
                      return (
                        <Pill
                          key={d}
                          active={on}
                          tone={DIVISION_META[d].tone}
                          onClick={() => setDivisions((v) => (on ? v.filter((x) => x !== d) : [...v, d]))}
                        >
                          {DIVISION_META[d].label}
                        </Pill>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <div className="label mb-2">Retainer hours</div>
              <input
                type="number"
                value={retainer}
                onChange={(e) => setRetainer(Number(e.target.value))}
                className="field"
              />
            </div>
            <div>
              <div className="label mb-2">Duration (weeks)</div>
              <input type="number" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className="field" />
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <p className="flex-1 text-[11px] leading-relaxed text-[var(--text-4)]">
              {divisions.length
                ? `Routing to ${divisions.length} division${divisions.length === 1 ? '' : 's'}. Only people who cover them can be assigned.`
                : 'Select at least one division — routing is what makes assignment possible.'}
            </p>
            <button
              className="btn-primary"
              disabled={!name.trim() || !client.trim() || divisions.length === 0}
              onClick={() => {
                onCreate({
                  name: name.trim(),
                  client: client.trim(),
                  brief: brief.trim() || 'No brief captured yet.',
                  divisions,
                  onboardedAt: iso(new Date()),
                  targetAt: iso(addDays(new Date(), weeks * 7)),
                                    retainerHours: retainer,
                  status: 'active',
                })
                reset()
                onClose()
              }}
            >
              Onboard
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
