import { revealExponent } from './duration.ts'
import { peakDelay, sample, type Music } from './music.ts'
import { locate, startOf, type Cue, type Figure } from './timing.ts'
import { layout, positions, type Track } from './layout.ts'
import { travelTime } from './rotation.ts'

const { sin, min, max, abs } = Math
const mix = (a: number, b: number, t: number) => a + (b - a) * t
export function ease(low: number, high: number, value: number) {
  const x = max(0, min(1, (value - low) / (high - low)))
  return x * x * (3 - 2 * x)
}

// Fit once per shot so large labels near the edge stay in frame. A changing
// zoom during playback would make the whole group wobble.
function fit(tracks: Track[]) {
  let extent = 1
  for (let i = 0; i <= 12; i++) {
    for (const { x, y, scale } of positions(tracks, i / 12))
      extent = max(extent, max(abs(x), abs(y)) + scale * 0.5)
  }
  if (extent === 1) return tracks
  return tracks.map<Track>((track) => (t) => {
    const { x, y, scale, opacity } = track(t)
    return { x: x / extent, y: y / extent, scale: scale / extent, opacity }
  })
}

// Most edits already have musical cuts to land on. A short list of figures
// can still build up inside a long hold without editing the user's timeline.
function revealSteps(cues: Cue[], limit: number, music?: Music) {
  const steps = cues.slice()
  let visible = steps.filter((cue) => cue.figure !== 'clear').length
  if (visible < 4) {
    while (visible && visible < min(6, limit)) {
      let longest = -1
      for (const [i, cue] of steps.entries()) {
        if (cue.figure === 'clear' || (visible > 1 && cue.seconds < 2.4)) continue
        if (longest < 0 || cue.seconds > steps[longest].seconds) longest = i
      }
      if (longest < 0) break
      const { figure, seconds } = steps[longest]
      const start = startOf(steps, longest)
      const middle = start + seconds / 2
      const hit = music?.events
        .filter((e) => e.kind !== 'break' && abs(e.time - middle) < min(0.55, seconds * 0.18))
        .sort((a, b) => b.score - a.score)[0]
      const first = Math.round(((hit?.time ?? middle) - start) * 1000)
      steps.splice(
        longest,
        1,
        { figure, seconds: first / 1000 },
        { figure, seconds: (Math.round(seconds * 1000) - first) / 1000 },
      )
      visible++
    }
  }
  return steps
}

export type RevealSettings = {
  start?: number
  solo?: boolean
  transitions?: number | null
}

function planReveal(
  source: Cue[],
  count: number,
  { start = 1, solo = false, transitions: requested }: RevealSettings,
  music?: Music,
) {
  const steps = revealSteps(source, count, music)
  const visible = steps.filter((cue) => cue.figure !== 'clear').length
  if (!visible) return null
  // With only two poses, the solo has to jump straight to the full group.
  const intro = solo ? 1 : 0
  const minimumGroup = solo && visible === 2 ? count : 1 + intro
  const group = min(count, max(minimumGroup, start))
  const limit = count - group + intro
  const maximum = min(visible - 1, limit)
  const minimum = min(maximum, 1 + intro)
  const transitions = max(minimum, min(maximum, requested ?? maximum))
  // Add at least one route per cut. Keep the duet and trio for small
  // openings, then distribute the remaining arrivals over the available cuts.
  const singles = max(0, 3 - group)
  const extra = limit - transitions
  const counts = Array.from({ length: transitions + 1 }, (_, step) => {
    if (step === transitions) return count
    if (solo && step === 0) return 1
    const index = step - intro
    if (index <= singles) return group + index
    const progress = (index - singles) / (transitions - intro - singles)
    return group + index + Math.round(extra * progress ** revealExponent)
  })
  // Avoid extra internal splits in long holds when a shorter reveal is chosen.
  const cues =
    steps.length > source.length && transitions < visible - 1
      ? revealSteps(source, transitions + 1, music)
      : steps
  return { cues, minimumGroup, minimum, maximum, counts }
}

export type Reveal = ReturnType<typeof planReveal>

// Keep each route on a short path between figures. Swapping two destinations
// when it reduces total squared distance also removes most crossing paths.
// Do this only when the choreography or route count changes.
export function arrange(
  source: Cue[],
  count: number,
  music?: Music,
  progressive = false,
  settings: RevealSettings = {},
) {
  const reveal = progressive && count > 1 ? planReveal(source, count, settings, music) : null
  const cues = reveal?.cues ?? source
  let step = -1
  const shots: Track[][] = []
  for (const [i, { figure, seconds }] of cues.entries()) {
    if (figure !== 'clear') step++
    const n = reveal?.counts[max(0, step)] ?? count
    const start = startOf(cues, i)
    const span = seconds - travelTime(cues, i, music)
    // Keep a quick repeat from squeezing a whole blink or spin into half a
    // second. Use the same endpoint for matching and drawing the transition.
    const reach = music
      ? min(
          1,
          figure === 'burst' ? 1 : span / 1.2,
          (sample(music.motion, start + span) - sample(music.motion, start)) / 0.62,
        )
      : 1
    const tracks = fit(layout(figure, n).map<Track>((track) => (t) => track(t * reach)))
    const previous = shots.at(-1)
    if (previous) {
      const from = positions(previous, 1)
      const to = positions(tracks, 0)
      for (let pass = 0; pass < 6; pass++) {
        let changed = false
        for (let i = 0; i < from.length; i++)
          for (let j = i + 1; j < n; j++) {
            // A free destination has no return journey. Compare the distance
            // from the existing route to either side of the midpoint.
            const dx = from[i].x - (from[j]?.x ?? (to[i].x + to[j].x) / 2)
            const dy = from[i].y - (from[j]?.y ?? (to[i].y + to[j].y) / 2)
            if (dx * (to[i].x - to[j].x) + dy * (to[i].y - to[j].y) < -1e-8) {
              ;[to[i], to[j]] = [to[j], to[i]]
              ;[tracks[i], tracks[j]] = [tracks[j], tracks[i]]
              changed = true
            }
          }
        if (!changed) break
      }
    }
    shots.push(tracks)
  }
  return { cues, shots, music, progressive, reveal }
}

// Move the formation as a unit so the small outlines and distances stay
// upright. Apply the same impulse to both ends of a transition.
function accent(poses: ReturnType<typeof positions>, figure: Figure, punch: number) {
  if (!punch) return poses
  const spread = 1 + (punch < 0 ? 0.22 : 0.15) * punch
  const turn = figure === 'spiral' || figure === 'star' ? 0.12 * punch : 0
  const c = Math.cos(turn),
    s = Math.sin(turn)
  for (const pose of poses) {
    const { x, y } = pose
    pose.x = (x * c - y * s) * spread
    pose.y = (x * s + y * c) * spread
    if (figure === 'wings') pose.y -= 0.21 * abs(x) * punch
    if (figure === 'wall' || figure === 'eye') pose.y += 0.09 * y * punch
    pose.scale *= 1 + 0.15 * punch
  }
  return poses
}

export function formation(
  plan: ReturnType<typeof arrange>,
  time: number,
  intensity = 0,
  recurring = false,
) {
  const cards = poseAt(plan, time, intensity)
  if (!recurring || !intensity) return cards
  // One gesture across the finished formation, even midway through a cut.
  // The 400 ms window fits between two hits and peaks on the attack.
  const hit = plan.music?.gestures.find((g) => time >= g.time - 0.12 && time <= g.time + 0.28)
  if (!hit) return cards
  const dt = time - hit.time
  const amount = intensity * (1 - ease(0, dt < 0 ? 0.12 : 0.28, abs(dt)))
  const c = Math.cos(0.26 * amount),
    s = sin(0.26 * amount)
  for (const card of cards) {
    const { x, y } = card
    if (hit.kind === 'lift') {
      card.y -= 0.17 * amount
    } else {
      card.x = x * c - y * s
      card.y = x * s + y * c
    }
  }
  return cards
}

function poseAt(plan: ReturnType<typeof arrange>, time: number, intensity: number) {
  const { cues, shots, music } = plan
  const { index, phase } = locate(cues, time)
  const current = cues[index]
  const next = cues[index + 1]
  const punch = music ? sample(music.punch, time) * intensity : 0
  // Use the last part of each shot to travel. The next shot starts exactly
  // on its authored time, so seeking to any chapter shows the complete shape.
  const travel = travelTime(cues, index, music) / current.seconds
  const start = startOf(cues, index)
  const span = current.seconds * (1 - travel)
  if (phase < 1 - travel || !next) {
    const progress = music ? motionPhase(music, start, span, time) : phase / (1 - travel)
    // Meet the transition at rest without slowing the entire shot.
    const ramp = min(0.12, 0.09 / span)
    const t = easeEnds(progress, ramp)
    let radius = 1
    if (current.figure === 'burst' && index > 0) {
      const force = music ? max(0, sample(music.punch, start + peakDelay)) * intensity : 0
      radius = mix(0.58, 1, ease(0, min(span * 0.78, 0.32 - 0.18 * force), time - start))
    }
    return accent(positions(shots[index], t), current.figure, punch).map(
      ({ x, y, scale, opacity }, id) => ({
        id,
        x: x * radius,
        y: y * radius,
        scale: scale * radius,
        opacity,
      }),
    )
  }
  const progress = (phase - 1 + travel) / travel
  const destinations = accent(positions(shots[index + 1], 0), next.figure, punch)
  // Gather before the impact, then expand outwards starting on the sound.
  const radius = next.figure === 'burst' ? 0.58 : 1
  const sources = accent(positions(shots[index], 1), current.figure, punch)
  return destinations.map((to, id) => {
    const offset = ((id * 73) % 197) / 197
    if (id >= sources.length) {
      // Join from just inside the new figure, fully visible on the accent.
      const enter = ease(0.22 + 0.25 * offset, 1, progress)
      const distance = radius * mix(0.72, 1, enter)
      return {
        id,
        x: to.x * distance,
        y: to.y * distance,
        scale: to.scale * radius * mix(0.42, 1, enter),
        opacity: to.opacity * enter,
      }
    }
    const from = sources[id]
    const delay = 0.17 * offset
    const k = ease(delay, delay + 0.83, progress)
    const arc = 0.16 * sin(Math.PI * k) * (offset - 0.5)
    return {
      id,
      x: mix(from.x, to.x * radius, k) - arc * (to.y * radius - from.y),
      y: mix(from.y, to.y * radius, k) + arc * (to.x * radius - from.x),
      scale: mix(from.scale, to.scale * radius, k) * (1 - 0.12 * sin(Math.PI * k)),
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
