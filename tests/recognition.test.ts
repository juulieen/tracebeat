import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze, repeatMusic } from '../src/music.ts'
import { assessExcerpt } from '../src/recognition.ts'
import { compose } from '../src/compose.ts'
import { arrange, formation } from '../src/choreography.ts'

const rate = 12000
const times = [0.8, 1.5, 2.41, 3.8, 4.68, 6.35, 7.24, 8.11]
const pitches = [86, 1740, 620, 86, 1740, 86, 1740, 1180]

function excerpt(notes: number[], frequencies: number[], gain = 1) {
  const tone = (t: number, f: number) => Math.sin(2 * Math.PI * f * t)
  const signal = Float32Array.from({ length: rate * 9 }, (_, i) => {
    const t = i / rate
    const bed = 0.08 * tone(t, 180)
    const n = notes.findIndex((at) => t >= at && t < at + 0.32)
    if (n < 0) return bed * gain
    const dt = t - notes[n]
    return (
      gain *
      (bed +
        tone(dt, frequencies[n % frequencies.length]) * (0.75 - 0.1 * (n % 3)) * Math.exp(-dt * 6))
    )
  })
  return analyze([signal], rate)
}

test('irregular returns survive changes in volume and unrelated notes stay unmarked', () => {
  const gestures = [
    { time: 0.8, kind: 'lift' },
    { time: 1.5, kind: 'turn' },
    { time: 3.8, kind: 'lift' },
    { time: 4.68, kind: 'turn' },
    { time: 6.35, kind: 'lift' },
    { time: 7.24, kind: 'turn' },
  ]
  const music = excerpt(times, pitches)
  assert.deepEqual(music.gestures, gestures)
  const quieter = excerpt(times, pitches, 0.3).gestures
  assert.deepEqual(
    quieter.map((g) => g.kind),
    gestures.map((g) => g.kind),
  )
  // A quieter attack can cross the onset threshold one analysis frame later.
  assert.ok(quieter.every((g, i) => Math.abs(g.time - gestures[i].time) < 0.011))
  assert.deepEqual(excerpt(times.slice(0, 4), pitches).gestures, [])
  assert.deepEqual(excerpt(times, [330, 440, 620, 890]).gestures, [])
  const loop = repeatMusic(music, 2)
  assert.deepEqual(loop.gestures, [
    ...gestures,
    ...gestures.map((g) => ({ ...g, time: +(g.time + 9).toFixed(2) })),
  ])
  assert.equal(loop.landmarks.length, music.landmarks.length * 2)
  assert.equal(loop.notes.length, music.notes.length * 2)
})

test('fast accompaniment leaves room for each gesture and the original pulses', () => {
  const rapid = Array.from({ length: 24 }, (_, i) => 0.45 + 0.35 * i)
  const music = excerpt(rapid, [86])
  assert.ok(music.gestures.length >= 3)
  const events = [...new Set([...music.gestures.map((g) => g.time), ...music.notes])].sort(
    (a, b) => a - b,
  )
  assert.ok(events.every((t, i) => !i || Math.round(100 * (t - events[i - 1])) >= 42))
})

test('the optional motion peaks on the sound, survives seeking and does not change the edit', () => {
  const music = excerpt(times, pitches)
  const cues = compose(music, 9)
  const plan = arrange(cues, 16, music, true, { start: 10, solo: true })
  const base = (t: number) => formation(plan, t, 1)
  const enabled = (t: number) => formation(plan, t, 1, true)
  for (const { time, kind } of music.gestures) {
    const before = base(time)
    const after = enabled(time)
    assert.deepEqual(enabled(time - 0.13), base(time - 0.13))
    assert.deepEqual(enabled(time + 0.29), base(time + 0.29))
    assert.notDeepEqual(after, before)
    for (const [i, card] of after.entries()) {
      const { x, y, id, opacity } = before[i]
      assert.equal(card.id, id)
      assert.equal(card.opacity, opacity)
      if (kind === 'lift') assert.ok(Math.abs(card.y - y + 0.17) < 1e-8)
      else assert.ok(Math.abs(Math.hypot(x, y) - Math.hypot(card.x, card.y)) < 1e-8)
    }
    assert.deepEqual(enabled(time), after)
    assert.deepEqual(formation(plan, time, 0, true), formation(plan, time, 0))
    assert.deepEqual(formation(plan, time, 1, false), before)
  }
  assert.deepEqual(compose(music, 9), cues)
})

test('guidance distinguishes silence, sparse changes and clear hits the animation misses', () => {
  const silent = excerpt([], [], 0)
  const steady = excerpt([], [])
  const clear = excerpt(times, pitches)
  assert.deepEqual(assessExcerpt(silent, compose(silent, 9), false), { reason: 'silent' })
  assert.deepEqual(assessExcerpt(steady, compose(steady, 9), false), { reason: 'sparse' })
  assert.equal(assessExcerpt(clear, compose(clear, 9), false), null)
  const masked = { ...clear, landmarks: [0.8, 1.5, 3.8, 4.68], notes: [1.6, 2.4, 5.1] }
  const cues = [{ figure: 'wall' as const, seconds: 9 }]
  assert.deepEqual(assessExcerpt(masked, cues, false), { reason: 'missed', matched: 1, total: 4 })
  assert.equal(assessExcerpt(masked, cues, true), null)
})
