// "Ridgeline" — six bars at 120 BPM. Run npm run score with FFmpeg on PATH.
import { spawnSync } from 'node:child_process'
const rate = 48000,
  beat = rate / 2,
  length = beat * 24
const mix = new Float32Array(length * 2)
const tau = Math.PI * 2
const sin = Math.sin
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12)
let seed = 17
function noise() {
  return (2 * (seed = (seed * 16807) % 2147483647)) / 2147483647 - 1
}

function voice(position, duration, pan, sample, echo = 0) {
  for (let n = 0; n < duration * rate; n++) {
    const v = sample(n / rate)
    const i = (Math.round(position * beat) + n) % length
    mix[2 * i] += v * (1 - pan)
    mix[2 * i + 1] += v * (1 + pan)
    if (echo) {
      mix[2 * ((i + beat * 0.75) % length) + 1] += v * echo
      mix[2 * ((i + beat * 1.5) % length)] += v * echo * 0.6
    }
  }
}

const chords = [
  [38, 57, 60, 64, 65, 69],
  [34, 53, 57, 60, 62, 65],
  [41, 57, 60, 64, 67, 69],
  [36, 55, 59, 62, 64, 67],
  [34, 53, 57, 60, 62, 65],
  [36, 55, 60, 62, 64, 67],
]
const lead = [
  81, 84, 76, 77, 74, 81, 79, 76, 77, 81, 84, 88, 86, 84, 79, 76, 81, 77, 74, 72, 76, 79, 83, 84,
]
for (let i = 0; i < 24; i++) {
  const [bass, ...notes] = chords[Math.floor(i / 4)]
  voice(
    i,
    0.46,
    0,
    (t) =>
      0.85 * sin(tau * (49 * t + 2.6 * (1 - Math.exp(-56 * t)))) * Math.exp(-9 * t) +
      0.18 * noise() * Math.exp(-700 * t),
  )
  if (i % 2) {
    let prev = 0
    voice(
      i,
      0.22,
      0,
      (t) => {
        const s = noise(),
          clap = s - 0.82 * prev
        prev = s
        return (
          0.19 * clap * Math.exp(-21 * t) * (0.7 + 0.3 * sin(330 * t)) +
          0.09 * sin(tau * 193 * t) * Math.exp(-34 * t)
        )
      },
      0.15,
    )
  }
  for (const off of [0, 0.265, 0.5, 0.765]) {
    let prev = 0
    voice(i + off, 0.16, off === 0.5 ? 0.24 : -0.32, (t) => {
      const s = noise(),
        hat = s - prev
      prev = s
      return (off === 0.5 ? 0.075 : 0.03) * hat * Math.exp(-(off === 0.5 ? 33 : 100) * t)
    })
  }
  voice(i, 0.5, 0, (t) => {
    const a = hz(bass) * tau * t
    return (
      (0.31 * sin(a) + 0.082 * sin(2 * a) + 0.038 * sin(3 * a)) * Math.min(1, t * 5, (0.5 - t) * 24)
    )
  })
  for (const [j, note] of notes.entries()) {
    voice(
      i,
      0.78,
      (j - 2) * 0.17,
      (t) => {
        const a = hz(note) * tau * t
        return (
          0.033 *
          (sin(a) + sin(1.005 * a) + 0.34 * sin(2 * a)) *
          Math.min(1, t * 9) *
          Math.exp(-4.3 * t)
        )
      },
      0.12,
    )
  }
  for (const off of [0, 0.5, 0.75]) {
    const f = hz(off === 0 ? lead[i] : notes[(i + (off === 0.5 ? 1 : 3)) % notes.length])
    voice(
      i + off,
      0.76,
      off === 0.75 ? -0.25 : 0,
      (t) => {
        const a = tau * f * t
        return (
          (off === 0 ? 0.134 : 0.065) *
          sin(a + 1.5 * sin(a * 2) * Math.exp(-26 * t)) *
          Math.min(1, t * 480) *
          Math.exp(-7 * t)
        )
      },
      0.32,
    )
  }
}
for (let n = 0; n < length * 2; n++) mix[n] = 0.92 * Math.tanh(mix[n] * 1.48)
const result = spawnSync(
  'ffmpeg',
  [
    '-v',
    'error',
    '-y',
    '-f',
    'f32le',
    '-ar',
    String(rate),
    '-ac',
    '2',
    '-i',
    'pipe:0',
    '-b:a',
    '192k',
    'public/ridgeline.mp3',
  ],
  { input: mix },
)
if (result.status !== 0) throw result.error || new Error(result.stderr.toString())
