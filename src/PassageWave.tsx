import { useEffect, useId, useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { wavePath } from './Timeline.tsx'

type Props = {
  fr: boolean
  buffer: AudioBuffer
  start: number
  duration: number
  time: number
  draft: number | null
  setDraft: (start: number | null) => void
  marks: { start: number; selected: boolean }[]
  label: (start: number) => string
  describedBy?: string
  select: (start: number) => void
  toggle: () => void
}

const steps: Record<string, number> = {
  ArrowLeft: -0.1,
  ArrowDown: -0.1,
  ArrowRight: 0.1,
  ArrowUp: 0.1,
  PageDown: -5,
  PageUp: 5,
}

// The whole recording with the excerpt as a window. Dragging only redraws
// the window; the edit is analyzed again once the window is released.
export function PassageWave(props: Props) {
  const { fr, buffer, start, duration, time, draft, setDraft, marks, label, describedBy } = props
  const latest = useRef(props)
  latest.current = props
  const id = 'passage' + useId().replace(/[^\w-]/g, '')
  const total = buffer.duration
  const last = Math.max(0, Math.floor((total - duration) * 100) / 100)
  const path = useMemo(() => wavePath(buffer, 180), [buffer])
  const grab = useRef<{ offset: number; x: number; moved: boolean; inside: boolean } | null>(null)
  // The start waiting to be applied, kept outside state for the release handler.
  const pending = useRef<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const shown = draft ?? start
  const clamp = (s: number) => Math.min(last, Math.max(0, Math.round(s * 100) / 100))
  // A start typed past the last full window loops back to the beginning.
  const end = shown + duration
  const segments =
    end <= total
      ? [[shown, end]]
      : [
          [shown, total],
          [0, end - total],
        ]
  const percent = (t: number) => (100 * t) / total + '%'

  function preview(next: number) {
    pending.current = next
    setDraft(next)
  }
  function commit() {
    clearTimeout(timer.current)
    timer.current = undefined
    const next = pending.current
    pending.current = null
    const current = latest.current
    current.setDraft(null)
    if (next !== null && next !== current.start) current.select(next)
  }
  function at(e: PointerEvent<HTMLElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * total
  }
  function down(e: PointerEvent<HTMLElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    clearTimeout(timer.current)
    const t = at(e)
    const inside = t >= shown && t <= Math.min(total, end)
    grab.current = { offset: inside ? t - shown : 0, x: e.clientX, moved: !inside, inside }
    // Outside the window, start the excerpt where the pointer lands.
    if (!inside) preview(clamp(t))
  }
  function move(e: PointerEvent<HTMLElement>) {
    const g = grab.current
    if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    if (!g.moved && Math.abs(e.clientX - g.x) < 4) return
    g.moved = true
    const next = clamp(at(e) - g.offset)
    if (next !== (pending.current ?? shown)) preview(next)
  }
  function up() {
    const g = grab.current
    grab.current = null
    if (!g) return
    // A click also applies a keyboard change that is still waiting.
    if (g.moved || pending.current !== null) commit()
    else if (g.inside) props.toggle()
  }
  function cancel() {
    grab.current = null
    pending.current = null
    setDraft(null)
  }
  function key(e: KeyboardEvent<HTMLElement>) {
    let next: number | undefined
    if (Object.hasOwn(steps, e.key)) next = clamp(shown + steps[e.key])
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = last
    else if (e.key === 'Enter' && pending.current !== null) return commit()
    if (next === undefined) return
    // Keep arrows from also stepping through figures.
    e.preventDefault()
    e.stopPropagation()
    preview(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(commit, 500)
  }

  const hint = fr
    ? 'Fais glisser la zone orange ou clique sur la forme d’onde.'
    : 'Drag the orange window or click the waveform.'
  return (
    <>
      <div
        className={'passage-wave' + (draft !== null ? ' dragging' : '')}
        role="slider"
        tabIndex={0}
        title={hint}
        aria-label={fr ? 'Passage de la musique' : 'Music passage'}
        aria-describedby={describedBy}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={shown}
        aria-valuetext={label(shown)}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        onKeyDown={key}
        onBlur={() => timer.current !== undefined && commit()}
      >
        <svg viewBox="0 0 960 34" preserveAspectRatio="none" aria-hidden>
          <defs>
            <clipPath id={id}>
              {segments.map(([a, b]) => (
                <rect key={a} x={(960 * a) / total} width={(960 * (b - a)) / total} height="34" />
              ))}
            </clipPath>
          </defs>
          <path className="rest" d={path} strokeWidth="3" />
          <path className="chosen" d={path} strokeWidth="3" clipPath={`url(#${id})`} />
        </svg>
        {segments.map(([a, b]) => (
          <div
            key={a}
            className="passage-window"
            style={{ left: percent(a), width: percent(b - a) }}
          />
        ))}
        {draft === null && time > 0 && (
          <div className="passage-now" style={{ left: percent((start + time) % total) }} />
        )}
      </div>
      {marks.length > 0 && (
        <div className="passage-marks" aria-hidden>
          {marks.map((mark) => (
            <i
              key={mark.start}
              className={mark.selected ? 'selected' : ''}
              style={{
                left: percent(mark.start),
                width: percent(Math.min(duration, total - mark.start)),
              }}
            />
          ))}
        </div>
      )}
    </>
  )
}
