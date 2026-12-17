import { sample, type Music } from './music.ts'
import { locate, startOf, type Cue, type Figure } from './timing.ts'

const tau = 2 * Math.PI
const { abs, sin, cos, hypot, min, max } = Math
const mix = (a: number, b: number, t: number) => a + (b - a) * t
export function ease(low: number, high: number, value: number) {
  const x = max(0, min(1, (value - low) / (high - low)))
  return x * x * (3 - 2 * x)
}

export type Card = { id: number; x: number; y: number; scale: number; opacity: number }
type Cell = { id: number; x: number; y: number; radius: number; offset: number; gap: number }

// Cell coordinates are fractions of the half-width of the formation. A card
// keeps its ID as it moves. No random calls, physics state or playback history.
export function grid(columns: number) {
  const rows = columns - 2
  const gap = 2 / (columns - 1)
  return Array.from({ length: columns * rows }, (_, id) => {
    const x = ((id % columns) - (columns - 1) / 2) * gap
    const y = (Math.floor(id / columns) - (rows - 1) / 2) * gap
    return { id, x, y, gap, radius: hypot(x, y), offset: ((id * 73) % 197) / 197 }
  })
}

function pose(figure: Figure, c: Cell, t: number): Card {
  const { id, x, y, radius: r, offset: u, gap } = c
  const ax = abs(x),
    ay = abs(y)
  const place = (px = x, py = y, scale = 1, opacity = 1) => ({ id, x: px, y: py, scale, opacity })
  // Invisible cards have positions too. This gives each transition an origin
  // or destination outside the silhouette, rather than a static crossfade.
  const away = () => place(x * 1.6, y * 1.6, 0.38, 0)
  switch (figure) {
    case 'drift': {
      if (id >= 24) return place(x * 1.45, y * 1.5, 0.4, 0)
      // Golden angle spacing leaves room around each of the larger opening cards.
      const angle = id * Math.PI * (3 - Math.sqrt(5)) + 0.18 * t
      const radius = 0.99 * Math.sqrt((id + 0.45) / 24)
      const px = radius * cos(angle) + 0.035 * sin(3 * t + id)
      const py = 0.96 * radius * sin(angle) + 0.034 * cos(4 * t + id) - 0.07 * t
      return place(px, py, ((1.52 + u * 0.58) / gap) * 0.125, 0.91 + 0.09 * sin(t * 3 + id))
    }
    case 'wall': {
      const phase = t * tau - 2.6 * x
      return place(
        x * (1.09 + 0.055 * cos(phase)),
        y + 0.16 * x * x - 0.07 + 0.055 * sin(phase),
        1.04 + 0.08 * cos(phase),
      )
    }
    case 'star': {
      const turn = 0.24 * sin(t * tau)
      const spike = (ax + 0.06) * (ay + 0.06)
      if (spike > 0.122) return away()
      const zoom = 1 + 0.09 * sin(t * tau * 1.6 - r * 3)
      return place(
        (x * cos(turn) - y * sin(turn)) * zoom,
        (x * sin(turn) + y * cos(turn)) * zoom,
        1.08,
      )
    }
    case 'eye': {
      const blink = 1 - 0.96 * Math.exp(-(((t - 0.68) / 0.08) ** 2))
      const lid = 0.56 * (1 - x * x)
      // Move the same cards across the eye instead of switching cells on and off.
      const pupil = r < 0.35
      if (!pupil && abs(ay - lid) >= gap * 0.95)
        return place(x, Math.sign(y) * lid * blink, 0.25, 0)
      const px = pupil ? x + 0.24 * sin(t * tau) : x
      return place(px, y * blink, 0.98, 1 - (1 - blink) * min(1, ay * 1.7))
    }
    case 'glass': {
      const edge = ay * 0.84 + 0.066
      if (ax > edge + gap * 0.5) return away()
      const depth = y < 0 ? 0.81 * (1 - t) - ay : ay - (0.84 - 0.63 * t)
      const frame = ax >= edge - gap * 0.74 || ay >= 0.76
      const fill = frame ? 1 : ease(-gap * 0.5, gap * 0.5, depth)
      return place(x * (1 + 0.07 * sin(5 * y + t * tau)), y, mix(0.5, 1, fill), fill)
    }
    case 'clock': {
      const face = max(ax, ay) ** 3.6 + min(ax, ay) ** 3.6
      if ((face > 0.32 && face < 0.82) || r === 0) return place(x, y, 1.03)
      // Assign two spokes once and rotate them continuously around the hub.
      const hand = (angle: number) => place(r * sin(angle), -r * cos(angle), 1.03)
      if (x === 0 && y < 0 && r <= 0.65) return hand(t * tau * 1.2)
      if (y === 0 && x < 0 && r <= 0.44) return hand(-1 + t * 0.48)
      return place(x * 0.2, y * 0.2, 0.2, 0)
    }
    case 'spiral': {
      const arms = 7,
        step = Math.ceil(0.93 / gap)
      if (id >= arms * step) return away()
      const k = Math.floor(id / arms) / step
      const a = (tau * (id % arms)) / arms + 4.4 * t - 1.6 * k
      const radius = 0.145 + 0.93 * k
      return place(radius * cos(a), radius * sin(a), 0.8 + 0.65 * k)
    }
    case 'wings': {
      const band = ay - 0.52 * ax
      if (abs(band) > 0.12 + ax * 0.22 || ax < 0.06) return place(x * 1.7, y * 0.5, 0.34, 0)
      const beat = sin(t * tau * 1.55 - ax * 1.8)
      return place(x * (0.94 + 0.08 * beat), y * (0.91 + 0.24 * beat), 1.01)
    }
    case 'burst': {
      const rays = 13,
        row = Math.floor(id / rays)
      if (row >= Math.round(0.85 / gap)) return away()
      const a = (tau * (id % rays)) / rays + 0.58 * t
      const radius = 0.24 + row * gap + 0.3 * sin(t * Math.PI * 2.5 - row * 0.25) ** 2
      return place(radius * cos(a), radius * sin(a), 0.77 + row * 0.05)
    }
    case 'heart': {
      // Implicit heart, centered and inverted for canvas coordinates.
      const hx = x * 1.19,
        hy = -y * 1.42 + 0.1
      if ((hx * hx + hy * hy - 1) ** 3 - hx * hx * hy ** 3 > 0) return away()
      const pulse = 1 + 0.024 * sin(t * tau)
      return place(x * pulse, y * pulse, 1.04 * pulse)
    }
    case 'clear':
      return away()
  }
}

export function formation(cues: Cue[], cells: Cell[], time: number, music?: Music) {
  const { index, phase } = locate(cues, time)
  const current = cues[index]
  const next = cues[index + 1]
  // Use the last part of each shot to travel. The next shot starts exactly
  // on its authored time, so seeking to any chapter shows the complete shape.
  const travel = next ? min(0.42, 0.64 / current.seconds) : 0
  const start = startOf(cues, index)
  const span = current.seconds * (1 - travel)
  if (phase < 1 - travel || !next) {
    const progress = music ? motionPhase(music, start, span, time) : phase / (1 - travel)
    // Meet the transition at rest without slowing the entire shot.
    const ramp = min(0.12, 0.09 / span)
    const t = easeEnds(progress, ramp)
    return cells.map((cell) => pose(current.figure, cell, t))
  }
  const progress = (phase - 1 + travel) / travel
  return cells.map((cell) => {
    const from = pose(current.figure, cell, 1)
    const to = pose(next.figure, cell, 0)
    const delay = 0.17 * cell.offset
    const k = ease(delay, delay + 0.83, progress)
    const arc = 0.16 * sin(Math.PI * k) * (cell.offset - 0.5)
    return {
      id: cell.id,
      x: mix(from.x, to.x, k) - arc * (to.y - from.y),
      y: mix(from.y, to.y, k) + arc * (to.x - from.x),
      scale: mix(from.scale, to.scale, k),
      opacity: mix(from.opacity, to.opacity, k),
    }
  })
}

// Integrate a linear speed ramp at either end, with constant speed in between.
function easeEnds(t: number, ramp: number) {
  const edge = min(t, 1 - t)
  const distance = edge < ramp ? (edge * edge) / (2 * ramp) : edge - ramp / 2
  const phase = distance / (1 - ramp)
  return t < 0.5 ? phase : 1 - phase
}

// Normalize the integral within each hold. A run of quick notes speeds up
// the choreography without ever shifting the next transition.
function motionPhase(music: Music, start: number, span: number, time: number) {
  const initial = sample(music.motion, start)
  const total = sample(music.motion, start + span) - initial
  return total > 0 ? min(1, max(0, (sample(music.motion, time) - initial) / total)) : 0
}
