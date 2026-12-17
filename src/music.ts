import FFT from 'fft.js'
import { startOf, type Cue } from './timing.ts'

export type Accent = { time: number; strength: number }
export type Music = {
  accents: Accent[]
  bass: Float32Array
  attack: Float32Array
  light: Float32Array
  level: Float32Array
  motion: Float64Array
}
const hz = 100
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

// Each selected accent crests on the note, with a shorter rise than fall.
// Overlapping tails blend without clipping or restarting the whole shape.
function pulses(accents: Accent[], frames: number) {
  const attack = new Float32Array(frames)
  const rise = Math.round(0.1 * hz)
  const fall = Math.round(0.24 * hz)
  for (const { time, strength } of accents) {
    const peak = Math.round(time * hz)
    const weight = clamp((strength - minStrength) / 0.5)
    for (let i = Math.max(0, peak - rise); i <= Math.min(frames - 1, peak + fall); i++) {
      const phase = (i - peak) / (i < peak ? rise : fall)
      const pulse = weight * (0.5 + 0.5 * Math.cos(Math.PI * phase))
      attack[i] += (1 - attack[i]) * pulse
    }
  }
  return attack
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
  const attack = pulses(accents, frames)
  envelope(bass, 0.14)
  envelope(light, 0.085)
  envelope(level, 0.09)
  // Integrate speed once. Playback, seeking and offline export then agree,
  // even when a quiet passage slows the movement.
  const motion = new Float64Array(frames + 1)
  for (let i = 0; i < frames; i++)
    motion[i + 1] = motion[i] + 0.28 + 0.48 * level[i] + 0.26 * attack[i] + 0.18 * light[i]
  return { accents: accents.sort((a, b) => a.time - b.time), bass, light, level, attack, motion }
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
