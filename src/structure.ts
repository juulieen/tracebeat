import type { Accent } from './music.ts'

export const hz = 100
export type Moment = {
  time: number
  score: number
  kind: 'accent' | 'change' | 'break' | 'impact'
}

const clamp = (x: number) => Math.max(0, Math.min(1, x))

// Prefix sums let us compare a phrase with its neighbours at every frame,
// including near the edges where padding with silence would create false cuts.
function averages(data: Float32Array) {
  const sums = new Float64Array(data.length + 1)
  for (let i = 0; i < data.length; i++) sums[i + 1] = sums[i] + data[i]
  return (a: number, b: number) => {
    const start = Math.max(0, a)
    const end = Math.min(data.length, b)
    return end > start ? (sums[end] - sums[start]) / (end - start) : 0
  }
}

// Compare the first 100 ms of each audible attack across the eight octaves.
// Normalizing the spectrum lets a quieter answer match the opening note.
export function repeatedAccents(times: number[], bands: Float32Array[]) {
  const frames = times.map((time) => Math.round(time * hz))
  const spectra = frames.map((start) => {
    const profile = bands.map((band) => {
      let sum = 0
      for (let i = start; i < Math.min(start + 10, band.length); i++) sum += band[i]
      return Math.sqrt(sum)
    })
    const norm = Math.hypot(...profile) || 1
    return profile.map((v) => v / norm)
  })
  const similar = (a: number, b: number) =>
    spectra[a].reduce((dot, v, k) => dot + v * spectra[b][k], 0) >= 0.94
  const phrases: number[][] = []
  for (let i = 0; i + 2 < times.length;) {
    const gap = frames[i + 1] - frames[i]
    let end = i + 1
    // Measure each run locally. Compare with the first sound as well as
    // its neighbour to prevent a gradually changing timbre from drifting.
    while (
      gap >= 0.6 * hz &&
      gap <= 1.5 * hz &&
      end < times.length &&
      Math.abs(frames[end] - frames[end - 1] - gap) <= 0.12 * gap &&
      similar(i, end) &&
      similar(end - 1, end)
    )
      end++
    // A long, continuous beat is accompaniment. Keep it as pulses instead
    // of filling the entire edit with alternating cuts.
    if (end - i >= 3 && end - i <= 8) phrases.push(times.slice(i, end))
    i = end - i >= 3 ? end : i + 1
  }
  return phrases
}

export function structure(
  level: Float32Array,
  bass: Float32Array,
  bands: Float32Array[],
  accents: Accent[],
) {
  const volume = averages(level)
  const low = averages(bass)
  const spectrum = bands.map(averages)
  const energy = new Float32Array(level.length)
  const build = new Float32Array(level.length)
  const contrast = new Float32Array(level.length)
  const candidates: Moment[] = []

  for (let i = 0; i < level.length; i++) {
    energy[i] = volume(i - 25, i + 25)
    // A crescendo needs two successive increases. A single loud note
    // following silence should not look like a sustained build.
    if (i >= 136) {
      const first = volume(i - 104, i - 72) - volume(i - 136, i - 104)
      const second = volume(i - 32, i) - volume(i - 64, i - 32)
      const trend = volume(i - 32, i) - volume(i - 136, i - 104)
      build[i] = clamp(10 * Math.min(first, second)) * clamp(6 * trend)
    }

    if (i < 35 || i > level.length - 35) continue
    // Compare the distribution of sound over octaves on either side of
    // the boundary. An instrument can enter without a change in loudness.
    let delta = 0,
      sum = 0
    for (const mean of spectrum) {
      const before = mean(i - 65, i)
      const after = mean(i, i + 65)
      delta += Math.abs(after - before)
      sum += after + before
    }
    const before = volume(i - 65, i)
    const after = volume(i, i + 65)
    const timbre = (delta / Math.max(sum, 0.0001)) * Math.min(1, 3 * Math.min(before, after))
    contrast[i] =
      0.85 * timbre +
      0.85 * Math.abs(after - before) +
      0.32 * Math.abs(low(i, i + 65) - low(i - 65, i))
  }

  function consider(i: number, attack: number) {
    const before = volume(i - 55, i)
    const after = volume(i, i + 55)
    const lift = after - before
    const bassLift = low(i, i + 50) - low(i - 50, i)
    const change = contrast[i]
    // Require a sustained return, not just a single click at the end of a rest.
    const sharp = attack > 0.32 || volume(i, i + 12) - volume(i - 12, i) > 0.28
    // A note on top of a long swell may have little instantaneous lift.
    // Reward the arrival at the crest, not the midpoint of the ramp.
    const crest =
      i >= 100 && attack > 0.32 && after > 0.5 && volume(i - 15, i) - volume(i - 100, i - 60) > 0.32
    const impact =
      crest ||
      (sharp && volume(i + 12, i + 45) > 0.24 && (lift > 0.24 || (bassLift > 0.28 && lift > 0.08)))
    const pause = lift < -0.22 && after < 0.22
    const kind = impact ? 'impact' : pause ? 'break' : change > 0.36 ? 'change' : 'accent'
    const support = Math.min(1, 4 * (before + after))
    const score =
      Math.min(1.2, attack) * 0.82 * support +
      change * 0.84 +
      (crest ? 1.1 : impact ? 0.36 : pause ? 0.2 : 0)
    candidates.push({ time: i / hz, kind, score })
  }
  for (const peak of accents) consider(Math.round(peak.time * hz), peak.strength)
  // Soft entrances and rests can have no attack at all.
  for (let i = 1; i < contrast.length - 1; i++) {
    if (contrast[i] > 0.36 && contrast[i] > contrast[i - 1] && contrast[i] >= contrast[i + 1])
      consider(i, 0)
  }
  const events: Moment[] = []
  for (const event of candidates.sort((a, b) => b.score - a.score)) {
    if (event.score < 0.38) break
    if (events.every((other) => Math.abs(event.time - other.time) >= 0.46)) events.push(event)
  }
  return { energy, build, events: events.sort((a, b) => a.time - b.time) }
}
