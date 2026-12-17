// "Ridgeline" — a short original score for plucked strings, bass and drums.
// Times are in seconds. The editor hears the finished MP3 like any other song.
import { spawnSync } from 'node:child_process'
const rate = 48000,
  length = rate * 18,
  mix = new Float32Array(length * 2)
const { PI, sin, exp, min, tanh } = Math
const tau = 2 * PI
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12)
let seed = 17
function noise() {
  return (2 * (seed = (seed * 16807) % 2147483647)) / 2147483647 - 1
}

function voice(position, duration, pan, sample, echo = 0) {
  const first = Math.round(position * rate)
  for (let n = 0; n < duration * rate && n + first < length; n++) {
    const v = sample(n / rate)
    const i = first + n
    mix[2 * i] += v * (1 - pan)
    mix[2 * i + 1] += v * (1 + pan)
    if (echo) {
      if (i + 16560 < length) mix[2 * (i + 16560) + 1] += v * echo
      if (i + 33120 < length) mix[2 * (i + 33120)] += v * echo * 0.61
    }
  }
}

function pluck(at, note, volume, pan = 0) {
  const freq = hz(note)
  voice(
    at,
    1.65,
    pan,
    (t) => {
      const a = tau * freq * (t + 0.00019 * (1 - exp(-60 * t))) + 0.025 * sin(34 * t)
      const snap = 0.19 * noise() * exp(-235 * t)
      const string =
        sin(a + 0.92 * exp(-16 * t) * sin(a * 3)) +
        0.42 * sin(2.003 * a) +
        0.17 * exp(-5 * t) * sin(4.01 * a)
      return volume * min(1, t * 800) * (snap + string * exp(-4.4 * t))
    },
    0.19,
  )
}

function kick(at, volume = 1) {
  voice(
    at,
    0.6,
    0,
    (t) =>
      volume *
      (0.74 * sin(tau * (49 * t + 2.6 * (1 - exp(-56 * t)))) * exp(-9 * t) +
        0.18 * noise() * exp(-700 * t)),
  )
}
function clap(at, volume = 1) {
  let prev = 0
  voice(
    at,
    0.26,
    0,
    (t) => {
      const s = noise(),
        diff = s - 0.76 * prev
      prev = s
      return (
        volume *
        (0.24 * diff * exp(-20 * t) * (0.7 + 0.3 * sin(330 * t)) +
          0.09 * sin(tau * 193 * t) * exp(-34 * t))
      )
    },
    0.15,
  )
}

function sweep(at, duration) {
  let last = 0
  voice(at, duration, 0.13, (t) => {
    last = 0.88 * last + 0.12 * noise()
    return last * (t / duration) ** 2 * 0.52 * min(1, (duration - t) * 150)
  })
}

const phrases = [
  // entrance, hold, chord, melody
  [1.93, 1.08, [38, 57, 60, 64, 65], [81, 77, 76, 72, 74]],
  [3.08, 0.88, [34, 53, 57, 60, 62], [74, 69, 72, 65]],
  [4.23, 1.58, [41, 57, 60, 64, 67], [81, 84, 86, 88, 84, 81]],
  [6.24, 1.35, [36, 55, 59, 62, 64], [76, 79, 74, 72, 69]],
  [7.71, 1.8, [38, 57, 60, 64, 65], [74, 81, 79, 77, 76, 74]],
  [9.56, 1.9, [34, 53, 57, 60, 62], [77, 74, 81, 84, 86, 81, 77, 74]],
  [11.84, 1.55, [41, 57, 60, 64, 67], [72, 76, 81, 79, 84, 88]],
  [13.66, 2.1, [36, 55, 59, 62, 64], [83, 79, 76, 74, 72, 76, 79, 81]],
  [16.12, 1.84, [38, 57, 60, 64, 65], [89, 88, 84, 81, 74]],
]

for (const [i, n] of [50, 57, 64, 65, 69, 72, 76, 77, 81].entries()) {
  pluck(
    [0, 0.31, 0.57, 0.84, 1.05, 1.26, 1.43, 1.57, 1.71][i],
    n,
    0.14 + i * 0.009,
    i % 2 ? -0.21 : 0.2,
  )
}
sweep(1.14, 0.79)
for (const [j, [at, hold, [root, ...notes], lead]] of phrases.entries()) {
  kick(at)
  const freq = hz(root)
  voice(at, hold, 0, (t) => {
    const a = freq * t * tau
    return (
      (0.27 * sin(a) + 0.11 * sin(a * 2) + 0.04 * sin(3 * a)) *
      min(1, t * 14, (hold - t) * 9) *
      exp(-0.51 * t)
    )
  })
  for (const [i, n] of notes.entries()) {
    pluck(at + i * 0.012, n, 0.115, (i - 1.5) * 0.24)
    voice(at, hold, (i - 1.5) * 0.21, (t) => {
      const a = hz(n) * tau * t
      return (
        0.036 *
        (sin(a) + sin(1.004 * a) + 0.35 * sin(2 * a)) *
        min(1, t * 8, (hold - t) * 5) *
        exp(-1.1 * t)
      )
    })
  }
  lead.forEach((note, i) => {
    const offset = i === 0 ? 0 : hold * (0.21 + (0.7 * (i - 1)) / (lead.length - 1))
    pluck(at + offset, note, i === 0 ? 0.178 : 0.126, i % 2 ? -0.14 : 0.2)
  })
  if (j === 0 || j === 2 || j >= 4) clap(at + 0.46, 0.76)
  if (j >= 4 && j !== 8) {
    kick(at + 0.91, 0.78)
    clap(at + 1.37, 0.68)
    for (let i = 1; i < hold / 0.115; i++) {
      let prev = 0
      voice(at + i * 0.115, 0.13, i % 2 ? 0.31 : -0.29, (t) => {
        const s = noise(),
          hat = s - prev
        prev = s
        return (i % 4 === 2 ? 0.07 : 0.025) * hat * exp(-56 * t)
      })
    }
  }
}
sweep(8.82, 0.74)
sweep(15.56, 0.56)
kick(16.82, 0.55)
for (let n = 0; n < length * 2; n++)
  mix[n] = 0.92 * tanh(mix[n] * 1.57) * min(1, (length * 2 - n) / (rate * 0.46))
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
