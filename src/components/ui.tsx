import { AnimatePresence, motion, type HTMLMotionProps } from 'framer-motion'
import { ChevronRight, X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import clsx from 'clsx'
import { TONE, type User } from '@/lib/types'

/* Two curves. Everything in the app animates on one of them. */
export const spring = { type: 'spring' as const, stiffness: 420, damping: 36, mass: 0.8 }
export const springSoft = { type: 'spring' as const, stiffness: 240, damping: 30 }
export const ease = [0.32, 0.72, 0, 1] as const

/* ── Containers ───────────────────────────────────────────────── */

export function Card({
  className,
  children,
  tone,
  ...rest
}: HTMLMotionProps<'div'> & { tone?: string }) {
  return (
    <motion.div
      className={clsx('card', className)}
      style={tone ? ({ ['--tint' as string]: tone } as React.CSSProperties) : undefined}
      {...rest}
    >
      {children}
    </motion.div>
  )
}

/** Kept as an alias so older call sites keep working. */
export const Panel = Card

export function CardHead({
  title,
  hint,
  action,
  icon,
}: {
  title: ReactNode
  hint?: ReactNode
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="flex items-center gap-2.5 px-5 pb-3 pt-4">
      {icon && <span className="text-[var(--text-3)]">{icon}</span>}
      <h2 className="text-[13px] font-medium tracking-[-0.02em] text-bone">{title}</h2>
      {hint && <span className="label ml-auto hidden sm:block">{hint}</span>}
      {action && <div className={clsx(hint ? 'ml-2' : 'ml-auto')}>{action}</div>}
    </div>
  )
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('label mb-2.5', className)}>{children}</div>
}

/* ── People ───────────────────────────────────────────────────── */

/**
 * Monograms are greyscale by design. Colour in this interface means state; if avatars were
 * tinted, ten people would drown out the four indicators that actually matter.
 */
function shade(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return 0.1 + (h % 5) * 0.032
}

export function Avatar({ user, size = 28, ring = false }: { user?: User; size?: number; ring?: boolean }) {
  if (!user) return null
  const a = shade(user.id)
  return (
    <div
      title={`${user.name} — ${user.title}`}
      className={clsx('grid shrink-0 place-items-center rounded-full font-medium leading-none', ring && 'ring-2 ring-ink-950')}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.34,
        letterSpacing: '-0.02em',
        background: `linear-gradient(160deg, rgba(255,255,255,${a + 0.06}), rgba(255,255,255,${a - 0.04}))`,
        border: '1px solid rgba(255,255,255,0.09)',
        color: '#FFFFFF',
      }}
    >
      {user.initials}
    </div>
  )
}

export function AvatarStack({ users, size = 22 }: { users: (User | undefined)[]; size?: number }) {
  const list = users.filter(Boolean) as User[]
  return (
    <div className="flex items-center">
      {list.slice(0, 3).map((u, i) => (
        <div key={u.id} style={{ marginLeft: i === 0 ? 0 : -size * 0.34 }}>
          <Avatar user={u} size={size} ring />
        </div>
      ))}
      {list.length > 3 && (
        <div
          className="grid place-items-center rounded-full bg-white/[0.07] font-mono text-[9px] text-[var(--text-3)] ring-2 ring-ink-950"
          style={{ width: size, height: size, marginLeft: -size * 0.34 }}
        >
          +{list.length - 3}
        </div>
      )}
    </div>
  )
}

/* ── Indicators ───────────────────────────────────────────────── */

export function Dot({ tone, pulse = false, size = 5 }: { tone: string; pulse?: boolean; size?: number }) {
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {pulse && (
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-50" style={{ background: tone }} />
      )}
      <span className="relative inline-flex rounded-full" style={{ width: size, height: size, background: tone }} />
    </span>
  )
}

export function Tag({
  tone,
  children,
  className,
  solid = false,
}: {
  tone?: string
  children: ReactNode
  className?: string
  solid?: boolean
}) {
  if (!tone) return <span className={clsx('chip-mono', className)}>{children}</span>
  return (
    <span
      className={clsx('chip-mono', className)}
      style={
        solid
          ? { background: tone, borderColor: 'transparent', color: '#0a0a0c' }
          : {
              background: `color-mix(in srgb, ${tone} 13%, transparent)`,
              borderColor: `color-mix(in srgb, ${tone} 30%, transparent)`,
              color: tone,
            }
      }
    >
      {children}
    </span>
  )
}

/** A thin bar. `mark` draws a reference line, e.g. 100% of capacity. */
export function Meter({
  value,
  tone = TONE.bone,
  height = 3,
  mark,
  delay = 0,
}: {
  value: number
  tone?: string
  height?: number
  mark?: number
  delay?: number
}) {
  return (
    <div className="relative w-full overflow-hidden rounded-full bg-white/[0.055]" style={{ height }}>
      {mark !== undefined && (
        <span className="absolute top-0 z-10 h-full w-px bg-white/25" style={{ left: `${mark * 100}%` }} />
      )}
      <motion.div
        className="h-full rounded-full"
        style={{ background: tone }}
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
        transition={{ duration: 0.85, delay, ease }}
      />
    </div>
  )
}

export function Ring({
  value,
  size = 42,
  stroke = 2.5,
  tone = TONE.bone,
  label,
}: {
  value: number
  size?: number
  stroke?: number
  tone?: string
  label?: string
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c - c * Math.max(0, Math.min(1, value)) }}
          transition={{ duration: 1, ease }}
        />
      </svg>
      {label !== undefined && (
        <span className="numeral absolute text-[10px] text-[var(--text-2)]">{label}</span>
      )}
    </div>
  )
}

export function Spark({
  data,
  width = 78,
  height = 22,
  tone = TONE.bone,
}: {
  data: number[]
  width?: number
  height?: number
  tone?: string
}) {
  const clean = data.map((d) => (d < 0 ? null : d))
  const pts = clean
    .map((d, i) => (d === null ? null : [(i / Math.max(1, clean.length - 1)) * width, height - d * (height - 3) - 1.5]))
    .filter(Boolean) as number[][]
  if (pts.length < 2) return <span className="label">no data</span>
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  return (
    <svg width={width} height={height} className="overflow-visible">
      <motion.path
        d={path}
        fill="none"
        stroke={tone}
        strokeWidth={1.25}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 1, ease }}
      />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={1.8} fill={tone} />
    </svg>
  )
}

/** The big-number tile. Numeral first, label above it, everything else subordinate. */
export function Stat({
  label,
  value,
  sub,
  tone,
  aside,
  onClick,
  delay = 0,
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: string
  aside?: ReactNode
  onClick?: () => void
  delay?: number
}) {
  const Comp = onClick ? motion.button : motion.div
  return (
    <Comp
      onClick={onClick}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, ...spring }}
      whileHover={onClick ? { y: -2 } : undefined}
      className={clsx('card group relative w-full overflow-hidden p-4 text-left', onClick && 'cursor-pointer')}
    >
      <div className="mb-3 flex items-center gap-2">
        {tone && <Dot tone={tone} />}
        <span className="label">{label}</span>
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="numeral text-[30px] leading-none text-bone">{value}</div>
        {aside}
      </div>
      {sub && <div className="mt-2.5 text-[11.5px] leading-snug text-[var(--text-3)]">{sub}</div>}
    </Comp>
  )
}

/** List row with the CRED chevron affordance. */
export function Row({
  children,
  onClick,
  className,
  chevron = true,
}: {
  children: ReactNode
  onClick?: () => void
  className?: string
  chevron?: boolean
}) {
  const Comp = onClick ? 'button' : 'div'
  return (
    <Comp onClick={onClick} className={clsx('row group', className)}>
      {children}
      {chevron && onClick && (
        <ChevronRight size={13} className="shrink-0 text-[var(--text-4)] transition-colors group-hover:text-bone" />
      )}
    </Comp>
  )
}

/* ── Overlays ─────────────────────────────────────────────────── */

export function Sheet({
  open,
  onClose,
  children,
  title,
  width = 540,
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  title?: ReactNode
  width?: number
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-[80] bg-black/60"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={onClose}
          />
          <motion.div
            className="veil fixed inset-x-0 bottom-0 z-[81] flex max-h-[92dvh] flex-col rounded-t-3xl
                       md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:rounded-l-3xl md:rounded-tr-none md:border-y-0 md:border-r-0"
            style={{ width: 'min(100%, var(--sheet-w))', ['--sheet-w' as string]: `${width}px` }}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 330, damping: 36 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.4 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 130 || info.velocity.y > 700) onClose()
            }}
          >
            <div className="relative flex shrink-0 items-center gap-3 px-5 pb-3 pt-4 md:px-6">
              <span className="absolute left-1/2 top-2 h-1 w-9 -translate-x-1/2 rounded-full bg-white/15 md:hidden" />
              <div className="min-w-0 flex-1 pt-2 md:pt-0">{title}</div>
              <button
                onClick={onClose}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/[0.06] text-[var(--text-3)] transition hover:bg-white/[0.12] hover:text-bone"
                aria-label="Close"
              >
                <X size={13} />
              </button>
            </div>
            <div className="h-px shrink-0 bg-white/[0.06]" />
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-safe pt-4 md:px-6">{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

export function Modal({
  open,
  onClose,
  children,
  width = 620,
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  width?: number
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center p-0 md:items-center md:p-6">
          <motion.div
            className="absolute inset-0 bg-black/65"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            className="veil relative z-10 max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl md:rounded-3xl"
            style={{ maxWidth: width }}
            initial={{ y: 36, scale: 0.98, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 20, scale: 0.985, opacity: 0 }}
            transition={spring}
          >
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

/* ── Controls ─────────────────────────────────────────────────── */

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  id,
}: {
  options: { value: T; label: string; icon?: ReactNode }[]
  value: T
  onChange: (v: T) => void
  size?: 'sm' | 'md'
  id?: string
}) {
  const key = id ?? options.map((o) => o.value).join('')
  return (
    <div className="inline-flex gap-0.5 rounded-full border border-white/[0.06] bg-black/30 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={clsx(
            'relative whitespace-nowrap rounded-full font-medium transition-colors',
            size === 'sm' ? 'px-3 py-1.5 text-[11px]' : 'px-3.5 py-2 text-[12px]',
            value === o.value ? 'text-ink-950' : 'text-[var(--text-3)] hover:text-bone',
          )}
        >
          {value === o.value && (
            <motion.span layoutId={`seg-${key}`} className="absolute inset-0 rounded-full bg-bone" transition={spring} />
          )}
          <span className="relative flex items-center gap-1.5">
            {o.icon}
            {o.label}
          </span>
        </button>
      ))}
    </div>
  )
}

export function Toggle({
  on,
  onChange,
  disabled,
}: {
  on: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={clsx(
        'relative h-[22px] w-[38px] shrink-0 rounded-full border transition-colors duration-300',
        on ? 'border-transparent bg-bone' : 'border-white/[0.08] bg-white/[0.06]',
        disabled && 'cursor-not-allowed opacity-40',
      )}
    >
      <motion.span
        className={clsx('absolute top-[2px] h-[16px] w-[16px] rounded-full', on ? 'bg-ink-950' : 'bg-white/45')}
        animate={{ left: on ? 18 : 3 }}
        transition={spring}
      />
    </button>
  )
}

export function Pill({
  active,
  onClick,
  children,
  tone,
  disabled,
  title,
}: {
  active?: boolean
  onClick?: () => void
  children: ReactNode
  tone?: string
  disabled?: boolean
  title?: string
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-all duration-200',
        active ? 'border-transparent text-ink-950' : 'border-white/[0.07] bg-white/[0.03] text-[var(--text-3)] hover:text-bone',
        disabled && 'cursor-not-allowed opacity-40',
      )}
      style={active ? { background: tone ?? TONE.bone } : undefined}
    >
      {children}
    </button>
  )
}

/* ── Misc ─────────────────────────────────────────────────────── */

export function Empty({ title, sub, icon }: { title: string; sub?: string; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/[0.07] px-6 py-16 text-center">
      {icon && <div className="text-[var(--text-4)]">{icon}</div>}
      <div className="text-[13px] text-[var(--text-2)]">{title}</div>
      {sub && <div className="max-w-xs text-[11.5px] leading-relaxed text-[var(--text-4)]">{sub}</div>}
    </div>
  )
}

export function Hint({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className="group/hint relative inline-flex">
      {children}
      <span className="veil pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-max max-w-[240px] -translate-x-1/2 rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--text-2)] opacity-0 transition-opacity duration-200 group-hover/hint:opacity-100">
        {text}
      </span>
    </span>
  )
}

export function Delta({ value, higherIsBetter = true, suffix }: { value: number; higherIsBetter?: boolean; suffix?: string }) {
  if (!Number.isFinite(value)) return <span className="label">—</span>
  const flat = Math.abs(value) < 0.02
  const good = higherIsBetter ? value > 0 : value < 0
  const tone = flat ? TONE.slate : good ? TONE.green : TONE.red
  return (
    <span className="numeral inline-flex items-center gap-1 text-[11px]" style={{ color: tone }}>
      {flat ? '±' : value > 0 ? '↑' : '↓'}
      {Math.abs(value * 100).toFixed(0)}%{suffix}
    </span>
  )
}
