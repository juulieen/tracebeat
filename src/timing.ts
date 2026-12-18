// Figure lengths are stored in seconds.
export const figures = {
  drift: ['Drift', 'Envol'],
  wall: ['Grid', 'Grille'],
  star: ['Star', 'Étoile'],
  eye: ['Eye', 'Œil'],
  glass: ['Hourglass', 'Sablier'],
  clock: ['Clock', 'Horloge'],
  spiral: ['Spiral', 'Spirale'],
  wings: ['Wings', 'Ailes'],
  burst: ['Burst', 'Éclat'],
  heart: ['Heart', 'Cœur'],
  clear: ['Empty sky', 'Ciel vide'],
} as const
export type Figure = keyof typeof figures
export const maxFigures = 24
export type Cue = { figure: Figure; seconds: number }
export type Timing = { cues: Cue[]; start: number }
export type Mode = 'adaptive' | 'sync' | 'manual'
export const defaults: Timing = {
  start: 0,
  cues: [
    { figure: 'drift', seconds: 2.1 },
    { figure: 'wall', seconds: 0.9 },
    { figure: 'star', seconds: 1 },
    { figure: 'eye', seconds: 2 },
    { figure: 'glass', seconds: 1.8 },
    { figure: 'clock', seconds: 2 },
    { figure: 'spiral', seconds: 1.9 },
    { figure: 'wings', seconds: 1.9 },
    { figure: 'burst', seconds: 2.7 },
    { figure: 'heart', seconds: 1.7 },
  ],
}

export function startOf(cues: Cue[], index: number) {
  return cues.slice(0, index).reduce((sum, cue) => sum + Math.round(cue.seconds * 1000), 0) / 1000
}

export function locate(cues: Cue[], seconds: number) {
  let start = 0
  for (let i = 0; i < cues.length; i++) {
    const end = start + Math.round(cues[i].seconds * 1000)
    if (seconds * 1000 < end - 1e-6 || i === cues.length - 1) {
      return { index: i, phase: Math.max(0, Math.min(1, (seconds * 1000 - start) / (end - start))) }
    }
    start = end
  }
  throw new Error('Empty timeline')
}

// Share the ending with the passage search, which runs without Web Audio.
export function fadeTail(samples: Float32Array, sampleRate: number) {
  const fade = Math.min(samples.length, Math.round(0.5 * sampleRate))
  for (let i = 0; i < fade; i++) samples[samples.length - 1 - i] *= i / fade
}

// Materialize the exact same excerpt for playback, waveform and export.
// The selected song loops at its end when a montage runs longer.
export function excerpt(song: AudioBuffer, start: number, duration: number, fadeOut = false) {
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
    if (fadeOut && (first + out.length) % source.length !== 0) fadeTail(out, song.sampleRate)
  }
  return buffer
}

// Move only the nearest internal cut. Changing the durations on either side
// by equal and opposite amounts preserves every other cue and the audio trim.
export function mark(cues: Cue[], time: number) {
  if (cues.length < 2) return cues
  let nearest = 1
  for (let i = 2; i < cues.length; i++) {
    if (Math.abs(startOf(cues, i) - time) < Math.abs(startOf(cues, nearest) - time)) nearest = i
  }
  const left = startOf(cues, nearest - 1)
  const right = startOf(cues, nearest + 1)
  const previous = Math.round((time - left) * 100) / 100
  const next = Math.round((right - time) * 100) / 100
  if (Math.min(previous, next) < 0.5 || Math.max(previous, next) > 10) return cues
  return cues.map((cue, i) =>
    i === nearest - 1
      ? { ...cue, seconds: previous }
      : i === nearest
        ? { ...cue, seconds: next }
        : cue,
  )
}
