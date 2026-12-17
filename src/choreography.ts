import { sample, type Music } from './music.ts'
import { locate, startOf, type Cue } from './timing.ts'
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

// Keep each route on a short path between figures. Swapping two destinations
// when it reduces total squared distance also removes most crossing paths.
// Do this only when the choreography or route count changes.
export function arrange(cues: Cue[], count: number, music?: Music) {
  const shots: Track[][] = []
  for (const [i, { figure, seconds }] of cues.entries()) {
    const start = startOf(cues, i)
    const span = seconds - travelTime(cues, i, music)
    // A very short or quiet shot only plays part of a gesture. Use the same
    // endpoint for matching routes and drawing the transition.
    const reach = music
      ? min(1, (sample(music.motion, start + span) - sample(music.motion, start)) / 0.62)
      : 1
    const tracks = fit(layout(figure, count).map<Track>((track) => (t) => track(t * reach)))
    const previous = shots.at(-1)
    if (previous) {
      const from = positions(previous, 1)
      const to = positions(tracks, 0)
      for (let pass = 0; pass < 6; pass++) {
        let changed = false
        for (let i = 0; i < count; i++)
          for (let j = i + 1; j < count; j++) {
            const dx = from[i].x - from[j].x
            const dy = from[i].y - from[j].y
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
  return { cues, shots, music }
}

export function formation(plan: ReturnType<typeof arrange>, time: number) {
  const { cues, shots, music } = plan
  const { index, phase } = locate(cues, time)
  const current = cues[index]
  const next = cues[index + 1]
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
    const radius =
      current.figure === 'burst' && index > 0
        ? mix(0.58, 1, ease(0, min(span * 0.78, 0.32), time - start))
        : 1
    return positions(shots[index], t).map(({ x, y, scale, opacity }, id) => ({
      id,
      x: x * radius,
      y: y * radius,
      scale: scale * radius,
      opacity,
    }))
  }
  const progress = (phase - 1 + travel) / travel
  const destinations = positions(shots[index + 1], 0)
  // Gather before the impact, then expand outwards starting on the sound.
  const radius = next.figure === 'burst' ? 0.58 : 1
  return positions(shots[index], 1).map((from, id) => {
    const to = destinations[id]
    const offset = ((id * 73) % 197) / 197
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
