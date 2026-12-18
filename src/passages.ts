import { compose } from './compose.ts'
import { normalDuration } from './duration.ts'
import { align, analyze, type Music } from './music.ts'
import { responseStats } from './recognition.ts'
import { hz } from './structure.ts'
import { fadeTail, startOf, type Cue, type Mode } from './timing.ts'

export type Search = {
  length: number
  sampleRate: number
  duration: number
  mode: Mode
  template: Cue[]
}
export type SearchMessage = { offset: number; length: number } | { passages: Passage[] | null }
type Read = (offset: number, length: number) => Promise<Float32Array[]>

// A cheap first pass over the whole recording. Measure bass, full-band
// energy and treble in 20 ms frames, keeping stereo channels independent.
const fps = 50
function levels(channels: Float32Array[], rate: number, bands: Float32Array[], first: number) {
  const size = rate / fps
  const blend = 1 - Math.exp((-2 * Math.PI * 160) / rate)
  for (const samples of channels) {
    let low = 0,
      last = 0
    for (let k = 0; k * size < samples.length; k++) {
      let bass = 0,
        all = 0,
        high = 0
      const end = Math.min(Math.round((k + 1) * size), samples.length)
      for (let j = Math.round(k * size); j < end; j++) {
        const x = samples[j]
        low += blend * (x - low)
        bass += low * low
        all += x * x
        high += (x - last) ** 2
        last = x
      }
      const frame = first + k
      bands[0][frame] += bass / size
      bands[1][frame] += all / size
      bands[2][frame] += high / size
    }
  }
}

function shortlist(bands: Float32Array[], duration: number, last: number, manual?: Cue[]) {
  const rises = new Float32Array(bands[0].length)
  for (const band of bands) {
    // Compare 60 ms after the attack to 120 ms before it. The floor
    // suppresses low-level noise without preferring the loudest chorus.
    for (let i = 6; i < band.length - 3; i++) {
      let before = 0,
        after = 0
      for (let j = 1; j <= 6; j++) before += band[i - j]
      for (let j = 0; j < 3; j++) after += band[i + j]
      const a = Math.sqrt(after / 3),
        b = Math.sqrt(before / 6)
      rises[i] = Math.max(rises[i], (a - b) / (a + 0.006))
    }
  }

  // Give each slice of a window a single vote. A drum roll in one corner
  // should not outrank a phrase with distinct attacks throughout.
  const span = Math.round(duration * fps)
  const cells = Math.max(2, Math.round(duration / 2.25))
  const candidates: { start: number; score: number }[] = []
  const end = Math.round(last * fps)
  const cuts = manual?.slice(1).map((_, i) => Math.round(startOf(manual, i + 1) * fps)) ?? []
  for (let start = 0; ; start = Math.min(start + fps / 2, end)) {
    let score = 0
    for (let cell = 0; cell < cells; cell++) {
      const left = start + Math.floor((span * cell) / cells)
      const right = start + Math.floor((span * (cell + 1)) / cells)
      let best = 0
      for (let i = left; i < right; i++) best = Math.max(best, rises[i] ?? 0)
      score += best
    }
    // With locked cuts, refine the offset to 20 ms so the half-second scan
    // doesn't skip a close alignment. Move the music, never the user's cuts.
    let bestStart = start,
      alignment = 0
    if (cuts.length && score > 0) {
      for (let t = Math.max(0, start - 12); t <= Math.min(end, start + 12); t++) {
        let sum = 0
        for (const cut of cuts) sum += rises[t + cut] ?? 0
        if (sum > alignment) {
          bestStart = t
          alignment = sum
        }
      }
    }
    if (score > 0)
      candidates.push({ start: Math.min(last, bestStart / fps), score: score + alignment })
    if (start === end) break
  }
  // Spend the full FFT budget on different parts of the song, with fewer
  // overlapping passes when the montage itself is several minutes long.
  const limit = Math.max(3, Math.min(10, Math.ceil(160 / duration)))
  const selected: number[] = []
  for (const { start } of candidates.sort((a, b) => b.score - a.score)) {
    if (
      selected.every((other) => Math.abs(other - start) >= Math.min(duration * 0.55, last / limit))
    )
      selected.push(start)
    if (selected.length === limit) break
  }
  return selected
}

export function describePassage(start: number, music: Music, cues: Cue[]) {
  // Leave breathing room between drum hits. Penalize extended silence.
  let quiet = 0,
    gap = 0
  for (const energy of music.energy) {
    gap = energy < 0.08 ? gap + 1 : 0
    if (gap > hz) quiet++
  }
  return {
    start,
    duration: music.energy.length / hz,
    quiet: quiet / music.energy.length,
    longest: Math.max(...cues.map((c) => c.seconds)),
    cuts: cues.length - 1,
    regular: responseStats(music, cues, false),
    recurring: responseStats(music, cues, true),
  }
}

export type Passage = ReturnType<typeof describePassage>

export async function searchPassages(
  { length, sampleRate, duration, mode, template }: Search,
  read: Read,
) {
  const samples = Math.round(duration * sampleRate)
  const last = Math.floor(((length - samples) * 100) / sampleRate) / 100
  if (last <= 0 || duration < 5) return []
  const frames = Math.ceil((length * fps) / sampleRate)
  const bands = Array.from({ length: 3 }, () => new Float32Array(frames))
  const chunk = 20 * sampleRate
  for (let offset = 0; offset < length; offset += chunk) {
    const channels = await read(offset, Math.min(chunk, length - offset))
    levels(channels, sampleRate, bands, (offset * fps) / sampleRate)
  }
  const passages: Passage[] = []
  for (const start of shortlist(bands, duration, last, mode === 'manual' ? template : undefined)) {
    const offset = Math.round(start * sampleRate)
    const channels = await read(offset, samples)
    if (duration > normalDuration && offset + samples < length)
      for (const channel of channels) fadeTail(channel, sampleRate)
    const music = analyze(channels, sampleRate)
    const cues =
      mode === 'adaptive'
        ? compose(music, duration, Math.ceil(duration / normalDuration))
        : mode === 'sync'
          ? align(template, music.accents)
          : template
    passages.push(describePassage(start, music, cues))
  }
  return passages
}

export function rankPassages(
  passages: Passage[],
  current: Passage,
  recurring: boolean,
  pulses: boolean,
) {
  // Score what the renderer can actually show. Reward cuts on the strongest
  // attacks, but give credit for an answering pulse in a held figure.
  function rate(p: Passage) {
    const { total, onCut, matched, responses } = recurring ? p.recurring : p.regular
    const hits = pulses ? matched : onCut
    if (
      total < p.duration / 5 ||
      hits <= total / 2 ||
      (pulses ? responses : p.cuts) < p.duration / 4 ||
      p.quiet > 0.2
    )
      return 0
    const target = Math.max(1, Math.round(p.duration / 2.25))
    const pace = Math.min(1, p.cuts / target)
    const lull = Math.max(0, p.longest - 4) / p.duration
    return (0.5 * hits + 0.35 * onCut) / target + 0.15 * pace - p.quiet - lull
  }
  const margin = 0.04
  const improvement = rate(current) + margin
  const ranked = passages
    .map((passage) => ({ passage, score: rate(passage) }))
    .filter(({ score }) => score > margin)
    .sort((a, b) => b.score - a.score)

  // Keep the strongest correction even when it's a small shift (especially
  // for locked cuts). Other choices should have at least 75% fresh audio.
  const spacing = current.duration * 0.75
  const choices: Passage[] = []
  let recommended: Passage | undefined
  for (const { passage, score } of ranked) {
    const distance = Math.abs(passage.start - current.start)
    if (distance < 0.5) continue
    if (!choices.length && score > improvement) recommended = passage
    else if (distance < spacing) continue
    if (choices.some((other) => Math.abs(other.start - passage.start) < spacing)) continue
    choices.push(passage)
    if (choices.length === 3) break
  }
  return { choices, recommended }
}
