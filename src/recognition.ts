import type { Accent, Music } from './music.ts'
import { hz } from './structure.ts'
import { locate, startOf, type Cue } from './timing.ts'

export const binsPerOctave = 4
export type Gesture = { time: number; kind: 'lift' | 'turn' }

// Compare what entered the mix, subtracting the sound already present
// before each attack. Unit length makes a quieter return comparable.
function fingerprint(bands: Float32Array[], time: number) {
  const frame = Math.round(time * hz)
  const profile = bands.map((band, bin) => {
    let before = 0,
      after = 0
    for (let j = 0; j < 6; j++) {
      before += band[frame - 3 - j] ?? 0
      after += band[frame + j] ?? 0
    }
    // Give higher harmonics some weight even under a strong shared bass.
    return Math.sqrt(Math.max(0, after - before) * 2 ** ((0.6 * bin) / binsPerOctave))
  })
  const norm = Math.hypot(...profile) || 1
  return profile.map((v) => v / norm)
}

// Match the strongest example directly, regardless of spacing or intervening
// notes. Never chain weak matches together or create a missing beat.
export function recurringSounds(
  bands: Float32Array[],
  accents: Accent[],
  notes: number[],
  energy: Float32Array,
) {
  const crowded = (a: number, b: number) => Math.round(Math.abs(a - b) * hz) < 42
  const candidates = accents
    .filter(({ time, strength }) => strength >= 0.22 && energy[Math.round(time * hz)] >= 0.08)
    .filter(({ time }) => !notes.some((t) => t !== time && crowded(t, time)))
    .sort((a, b) => b.strength - a.strength)
    .map(({ time, strength }) => ({ time, strength, profile: fingerprint(bands, time) }))
  const gestures: Gesture[] = []
  const used = new Set<number>()
  for (const seed of candidates) {
    if (seed.strength < 0.36 || used.has(seed.time)) continue
    const matches: typeof candidates = []
    for (const candidate of candidates) {
      const { time, profile } = candidate
      if (used.has(time)) continue
      const similarity = seed.profile.reduce((sum, v, i) => sum + v * profile[i], 0)
      if (similarity < 0.91) continue
      if (gestures.some((g) => crowded(g.time, time)) || matches.some((m) => crowded(m.time, time)))
        continue
      matches.push(candidate)
    }
    if (matches.length < 3 || matches.filter((m) => m.strength >= 0.32).length < 2) continue
    const low = seed.profile.slice(0, 2 * binsPerOctave).reduce((sum, v) => sum + v * v, 0)
    const kind = low >= 0.5 ? 'lift' : 'turn'
    for (const { time } of matches) {
      used.add(time)
      gestures.push({ time, kind })
    }
  }
  return gestures.sort((a, b) => a.time - b.time)
}

// A second measurement, independent of the spectral flux used to choose
// cuts. Compare short rises in band energy, including quieter instruments.
export function landmarks(bands: Float32Array[]) {
  const size = bands[0].length
  const rises = new Float32Array(size)
  for (const band of bands) {
    const scale = Math.max(0.002, band.slice().sort()[Math.floor(size * 0.9)])
    for (let i = 8; i < size - 5; i++) {
      let before = 0,
        after = 0
      for (let j = 1; j <= 8; j++) before += band[i - j]
      for (let j = 0; j < 5; j++) after += band[i + j]
      rises[i] += Math.max(0, (after / 5 - before / 8) / scale) ** 1.5
    }
  }
  const peaks: number[] = []
  for (let i = hz / 2; i < size - hz / 2; i++) {
    if (rises[i] >= 0.5 && rises[i] > rises[i - 1] && rises[i] >= rises[i + 1]) peaks.push(i)
  }
  const selected: number[] = []
  // Sample eight distinct accents in an 18-second edit. Scale the budget
  // with duration and leave out near-duplicates of the same attack.
  for (const frame of peaks.sort((a, b) => rises[b] - rises[a])) {
    if (selected.every((other) => Math.abs(frame - other) >= 65)) selected.push(frame)
    if (selected.length >= Math.round(size / hz / 2.25)) break
  }
  return selected.map((frame) => frame / hz)
}

export function responseStats(music: Music, cues: Cue[], recurring: boolean) {
  const cuts = cues.flatMap((cue, i) =>
    i && (cue.figure !== 'clear' || cues[i - 1].figure !== 'clear') ? [startOf(cues, i)] : [],
  )
  const responses = new Set(cuts)
  const pauses = cues.some((c) => c.figure === 'clear')
  const visible = (t: number) => !pauses || cues[locate(cues, t).index].figure !== 'clear'
  for (const t of music.notes) if (visible(t)) responses.add(t)
  if (recurring) for (const g of music.gestures) if (visible(g.time)) responses.add(g.time)
  // Count each reference once even when a cut and a pulse coincide.
  const matches = (times: number[]) =>
    music.landmarks.filter((t) => times.some((r) => Math.round(Math.abs(t - r) * 1000) <= 100))
      .length
  return {
    total: music.landmarks.length,
    matched: matches([...responses]),
    onCut: matches(cuts),
    responses: responses.size,
  }
}

export function assessExcerpt(music: Music, cues: Cue[], recurring: boolean) {
  const duration = music.energy.length / hz
  if (music.energy.every((value) => value < 0.025)) return { reason: 'silent' as const }
  if (duration < 5) return null
  const { total, matched, responses } = responseStats(music, cues, recurring)
  if (total < duration / 5) return { reason: 'sparse' as const }
  if (matched <= total / 2) return { reason: 'missed' as const, matched, total }
  if (responses < duration / 4) return { reason: 'sparse' as const }
  return null
}
