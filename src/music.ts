import FFT from 'fft.js'
import { startOf, type Cue } from './timing.ts'
import { hz, repeatedAccents, repeatedPairs, structure, type Moment } from './structure.ts'
import { binsPerOctave, landmarks, recurringSounds, type Gesture } from './recognition.ts'

export type Accent = { time: number; strength: number }
export type Music = ReturnType<typeof structure> & {
  accents: Accent[]
  bass: Float32Array
  attack: Float32Array
  punch: Float32Array
  phrases: number[][]
  calls: number[]
  notes: number[]
  landmarks: number[]
  gestures: Gesture[]
  light: Float32Array
  level: Float32Array
  motion: Float64Array
}
const minStrength = 0.15
const clamp = (x: number) => Math.min(1, Math.max(0, x))

function normalize(data: Float32Array, quantile: number, floor: number) {
  const values = data.slice().sort()
  const scale = Math.max(
    floor,
    values[Math.floor(values.length * quantile)],
    values[values.length - 1] * 0.25,
  )
  for (let i = 0; i < data.length; i++) data[i] = clamp(data[i] / scale)
}

// Hold short peaks, then filter in both directions. The whole excerpt is
// available up front, so smoothing adds no playback lag or state when seeking.
function envelope(data: Float32Array, seconds: number) {
  const decay = Math.exp(-1 / (hz * seconds))
  for (let i = 1; i < data.length; i++) data[i] = Math.max(data[i], data[i - 1] * decay)
  const blend = 1 - Math.exp(-1 / (hz * 0.065))
  for (let i = 1; i < data.length; i++) data[i] = data[i - 1] + blend * (data[i] - data[i - 1])
  for (let i = data.length - 2; i >= 0; i--) data[i] = data[i + 1] + blend * (data[i] - data[i + 1])
}

export const peakDelay = 0.07

// Gather before the note, cross the resting pose at maximum speed on the
// attack, then ease back once. No oscillation or frame-to-frame state.
function impulse(t: number) {
  if (t < -peakDelay) return -0.5 - 0.5 * Math.cos((Math.PI * (t + peakDelay)) / 0.13)
  if (t < peakDelay) return Math.sin((Math.PI * t) / (2 * peakDelay))
  return 0.5 + 0.5 * Math.cos((Math.PI * (t - peakDelay)) / 0.26)
}

function pulses(accents: Accent[], events: Moment[], energy: Float32Array, bands: Float32Array[]) {
  const frames = energy.length
  const attack = new Float32Array(frames)
  const punch = new Float32Array(frames)
  // Give sustained bass returns priority even when their leading edge
  // is too soft to register as an isolated onset.
  const hits = events.filter((e) => e.kind === 'impact').map(({ time }) => ({ time, power: 1 }))
  const rise = Math.round(0.13 * hz)
  const fall = Math.round(0.33 * hz)
  const strong = accents.filter((a) => a.strength >= 0.32)
  const select = (ranked: Accent[]) => {
    const picked: Accent[] = []
    for (const a of ranked)
      if (picked.every((other) => Math.abs(a.time - other.time) >= 0.42)) picked.push(a)
    return picked
  }
  const ranked = strong.slice().sort((a, b) => b.strength - a.strength)
  let picked = select(ranked)
  const pairs = repeatedPairs(
    picked.map((a) => a.time).sort((a, b) => a - b),
    strong.filter((a) => energy[Math.round(a.time * hz)] >= 0.16).map((a) => a.time),
    bands,
  )
  const calls = pairs.flatMap((run) => run.filter((_, i) => i % 2 === 0))
  if (pairs.length) {
    const paired = new Set(pairs.flat())
    picked = select([...ranked.filter((a) => paired.has(a.time)), ...ranked])
  }
  for (const { time, strength } of picked) {
    if (hits.every((other) => Math.abs(time - other.time) >= 0.42))
      hits.push({ time, power: clamp((strength - 0.22) / 0.62) })
    const peak = Math.round(time * hz)
    const weight = clamp((strength - 0.28) / 0.56) ** 1.5
    for (let i = Math.max(0, peak - rise); i <= Math.min(frames - 1, peak + fall); i++) {
      const phase = (i - peak) / (i < peak ? rise : fall)
      const pulse = weight * (0.5 + 0.5 * Math.cos(Math.PI * phase))
      attack[i] += (1 - attack[i]) * pulse
    }
  }
  // The local energy gate damps isolated clicks and very quiet passages.
  const notes: number[] = []
  for (const { time, power } of hits) {
    const peak = Math.round(time * hz)
    const force = power * clamp((energy[peak] - 0.035) / 0.24)
    if (force >= 0.27) notes.push(time)
    const start = Math.max(0, peak - Math.round(0.2 * hz))
    for (let i = start; i <= Math.min(frames - 1, peak + fall); i++)
      punch[i] += force * impulse((i - peak) / hz)
  }
  return { attack, punch, notes, calls }
}

// A centered Hann window every 10 ms. Combine channel powers, so a stereo
// sound with opposite phases cannot disappear during a mono downmix.
export function analyze(channels: Float32Array[], sampleRate: number): Music {
  const size = 2 ** Math.round(Math.log2(0.043 * sampleRate))
  const bins = Math.min(size / 2, Math.floor((size * 11000) / sampleRate))
  const frames = Math.ceil((channels[0].length * hz) / sampleRate)
  const fft = new FFT(size)
  const input = new Float32Array(size)
  const spectrum = new Float32Array(size * 2)
  const power = new Float32Array(bins)
  const last = new Float32Array(bins)
  const window = Float32Array.from(input, (_, i) => 0.5 - 0.5 * Math.cos((i * 2 * Math.PI) / size))
  const bass = new Float32Array(frames),
    light = new Float32Array(frames)
  const level = new Float32Array(frames),
    flux = new Float32Array(frames)
  const bands = Array.from({ length: 8 }, () => new Float32Array(frames))
  const detail = Array.from({ length: 8 * binsPerOctave }, () => new Float32Array(frames))
  const detailOf = Uint8Array.from(power, (_, k) =>
    Math.min(
      detail.length - 1,
      Math.floor(binsPerOctave * Math.log2(Math.max(1, (k * sampleRate) / size / 60))),
    ),
  )
  const bandOf = Uint8Array.from(detailOf, (bin) => Math.floor(bin / binsPerOctave))
  for (let frame = 0; frame < frames; frame++) {
    const left = Math.round((frame * sampleRate) / hz) - size / 2
    power.fill(0)
    for (const channel of channels) {
      for (let j = 0; j < size; j++) input[j] = (channel[left + j] ?? 0) * window[j]
      fft.realTransform(spectrum, input)
      for (let k = 1; k < bins; k++) power[k] += spectrum[2 * k] ** 2 + spectrum[2 * k + 1] ** 2
    }
    let low = 0,
      high = 0,
      total = 0,
      rise = 0
    for (let k = 1; k < bins; k++) {
      const energy = power[k] / (size * size * channels.length)
      const freq = (k * sampleRate) / size
      total += energy
      bands[bandOf[k]][frame] += energy
      detail[detailOf[k]][frame] += energy
      if (freq < 180) low += energy
      if (freq > 1900) high += energy
      // Positive spectral flux responds to a new note at unchanged volume.
      const magnitude = Math.log1p(150 * Math.sqrt(energy))
      rise += Math.max(0, magnitude - last[k])
      last[k] = magnitude
    }
    bass[frame] = Math.sqrt(low)
    light[frame] = Math.sqrt(high)
    level[frame] = Math.sqrt(total)
    for (const band of bands) band[frame] = Math.sqrt(band[frame])
    flux[frame] = rise
  }
  normalize(level, 0.96, 0.003)
  normalize(bass, 0.97, 0.002)
  normalize(light, 0.97, 0.001)
  normalize(flux, 0.997, 1)
  const candidates: Accent[] = []
  for (let i = 1; i < frames - 1; i++) {
    if (flux[i] < 0.08 || flux[i] < flux[i - 1] || flux[i] <= flux[i + 1]) continue
    // Reward a change of dynamics or orchestration across the onset. A
    // return from a rest should outweigh a succession of similar hi-hats.
    let before = 0,
      after = 0,
      bed = 0
    for (let j = 1; j <= 24; j++) {
      before += level[i - j] ?? 0
      after += level[i + j] ?? 0
      bed += flux[i - j] ?? 0
    }
    const novelty = Math.max(0, flux[i] - (1.25 * bed) / 24)
    const impact = Math.max(0, (after - before) / 24)
    const weight =
      novelty * 0.65 + impact * 0.65 + 0.16 * Math.max(0, (bass[i + 2] ?? 0) - (bass[i - 4] ?? 0))
    const time = (i + 1) / hz
    if (weight >= minStrength && time >= 0.08) candidates.push({ time, strength: weight })
  }
  const accents: Accent[] = []
  for (const peak of candidates.sort((a, b) => b.strength - a.strength)) {
    if (accents.every((other) => Math.abs(other.time - peak.time) > 0.16)) accents.push(peak)
  }
  const dynamics = structure(level, bass, bands, accents)
  const { attack, punch, notes, calls } = pulses(accents, dynamics.events, dynamics.energy, bands)
  const gestures = recurringSounds(detail, accents, notes, dynamics.energy)
  const phrases = repeatedAccents(
    notes.sort((a, b) => a - b),
    bands,
  )
  envelope(dynamics.build, 0.28)
  envelope(bass, 0.14)
  envelope(light, 0.085)
  envelope(level, 0.09)
  // Integrate speed once. Playback, seeking and offline export then agree,
  // even when a quiet passage slows the movement.
  const motion = new Float64Array(frames + 1)
  for (let i = 0; i < frames; i++) {
    const presence = clamp((dynamics.energy[i] - 0.015) / 0.12)
    const speed = 0.16 + 0.68 * dynamics.energy[i] + 0.46 * dynamics.build[i] + 0.22 * attack[i]
    motion[i + 1] = motion[i] + (presence * speed) / hz
  }
  return {
    ...dynamics,
    accents: accents.sort((a, b) => a.time - b.time),
    bass,
    light,
    level,
    attack,
    punch,
    notes,
    gestures,
    landmarks: landmarks(bands),
    phrases,
    calls,
    motion,
  }
}

export function sample(data: Float32Array | Float64Array, seconds: number) {
  const p = Math.max(0, Math.min(data.length - 1, seconds * hz))
  const index = Math.floor(p)
  return data[index] + (p - index) * ((data[index + 1] ?? data[index]) - data[index])
}

// Search in disjoint windows around the authored boundaries. No tempo grid.
// Keep the original duration and leave a cut alone if the music is flat.
export function align(cues: Cue[], accents: Accent[]): Cue[] {
  const starts = cues.map((cue, i) => {
    const target = startOf(cues, i)
    if (i === 0) return 0
    const radius = Math.min(
      1,
      0.44 * cue.seconds,
      0.44 * cues[i - 1].seconds,
      (cue.seconds - 0.5) / 2,
      (cues[i - 1].seconds - 0.5) / 2,
      (10 - cue.seconds) / 2,
      (10 - cues[i - 1].seconds) / 2,
    )
    let selected = target,
      best = 0.14
    if (radius > 0)
      for (const peak of accents) {
        const distance = Math.abs(peak.time - target) / radius
        const score = peak.strength * (1 - 0.45 * distance ** 2)
        if (distance <= 1 && score > best) {
          selected = peak.time
          best = score
        }
      }
    return selected
  })
  starts.push(startOf(cues, cues.length))
  return cues.map((cue, i) => ({
    ...cue,
    seconds: Math.round((starts[i + 1] - starts[i]) * 1000) / 1000,
  }))
}

// A repeated demo uses the exact same musical cues on every pass. Reuse
// the analysis and offset the integrated motion so it never jumps back.
export function repeatMusic(music: Music, passes: number): Music {
  if (passes === 1) return music
  const frames = music.energy.length
  const times = Array.from({ length: passes }, (_, pass) => pass * frames)
  const repeat = (data: Float32Array) => {
    const result = new Float32Array(frames * passes)
    for (const offset of times) result.set(data, offset)
    return result
  }
  const motion = new Float64Array(frames * passes + 1)
  for (const offset of times) {
    const start = motion[offset]
    for (let i = 1; i <= frames; i++) motion[offset + i] = start + music.motion[i]
  }
  const shift = (time: number, offset: number) => (Math.round(time * hz) + offset) / hz
  return {
    motion,
    energy: repeat(music.energy),
    build: repeat(music.build),
    bass: repeat(music.bass),
    light: repeat(music.light),
    level: repeat(music.level),
    attack: repeat(music.attack),
    punch: repeat(music.punch),
    notes: times.flatMap((offset) => music.notes.map((t) => shift(t, offset))),
    landmarks: times.flatMap((offset) => music.landmarks.map((t) => shift(t, offset))),
    gestures: times.flatMap((offset) =>
      music.gestures.map((g) => ({ ...g, time: shift(g.time, offset) })),
    ),
    calls: times.flatMap((offset) => music.calls.map((t) => shift(t, offset))),
    accents: times.flatMap((offset) =>
      music.accents.map((a) => ({ ...a, time: shift(a.time, offset) })),
    ),
    events: times.flatMap((offset) =>
      music.events.map((e) => ({ ...e, time: shift(e.time, offset) })),
    ),
    phrases: times.flatMap((offset) =>
      music.phrases.map((phrase) => phrase.map((t) => shift(t, offset))),
    ),
  }
}
