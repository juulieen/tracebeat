export type Timing = { bpm: number; beats: number; start: number }
export const interval = ({ bpm, beats }: Timing) => (60 / bpm) * beats
export const routeAt = (seconds: number, timing: Timing, count: number) =>
  Math.min(count - 1, Math.floor(seconds / interval(timing) + 1e-8))

// Estimate a steady pulse on the first 30 s. Score periodic peaks in a 100 Hz
// onset envelope, then find the phase that puts the strongest attacks on the grid.
export function estimateBeat(samples: Float32Array, sampleRate: number) {
  const size = Math.round(sampleRate / 100)
  const n = Math.min(3000, Math.floor(samples.length / size))
  const onset = new Float32Array(n)
  let previous = 0
  for (let i = 0; i < n; i++) {
    let power = 0
    for (let j = i * size; j < (i + 1) * size; j++) power += samples[j] ** 2
    const level = Math.sqrt(power / size)
    onset[i] = Math.max(0, level - previous)
    previous = level
  }
  let bpm = 120,
    best = 0
  if (n < 180) return { bpm, start: 0 }
  for (let tempo = 75; tempo <= 180; tempo++) {
    const step = 6000 / tempo
    let score = 0
    for (let k = 1; k <= 4; k++) {
      const lag = Math.round(k * step)
      for (let j = lag + 1; j < n - 1; j++) {
        score += (onset[j] * (onset[j - lag] + 0.5 * (onset[j - lag - 1] + onset[j - lag + 1]))) / k
      }
    }
    if (score > best) {
      best = score
      bpm = tempo
    }
  }
  const step = 6000 / bpm
  let start = 0
  best = 0
  for (let i = 0; i < step; i++) {
    let sum = 0
    for (let j = i; j < n; j += step) sum += onset[Math.round(j)] || 0
    if (sum > best) {
      best = sum
      start = i / 100
    }
  }
  return { bpm, start }
}

// Materialize the exact same excerpt for playback, waveform and export.
// The selected song loops at its end when a montage runs longer.
export function excerpt(song: AudioBuffer, start: number, duration: number) {
  const first = Math.min(song.length - 1, Math.round(start * song.sampleRate))
  const buffer = new AudioBuffer({
    numberOfChannels: Math.min(2, song.numberOfChannels),
    length: Math.round(duration * song.sampleRate),
    sampleRate: song.sampleRate,
  })
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const source = song.getChannelData(channel)
    const out = buffer.getChannelData(channel)
    for (let i = 0; i < out.length; i++) out[i] = source[(first + i) % source.length]
  }
  return buffer
}
