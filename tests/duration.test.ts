import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routeDuration, maxDuration, normalDuration } from '../src/duration.ts'
import { analyze, repeatMusic } from '../src/music.ts'
import { compose } from '../src/compose.ts'
import { startOf } from '../src/timing.ts'

test('auto duration uses the selected pool, concurrent slots and reveal curve', () => {
  const size = (poolSize: number, count: number, progressive = false, demo = true) =>
    routeDuration({ poolSize, count, progressive }, demo)
  assert.equal(normalDuration, 18)
  assert.equal(size(16, 16).seconds, 18)
  assert.equal(size(117, 16).seconds, 18)
  assert.equal(size(117, 8).seconds, 36)
  assert.equal(size(117, 16, true).seconds, 36)
  assert.equal(size(1000, 16).seconds, 108)
  assert.equal(size(1000, 16, true).seconds, 198)
  assert.equal(size(1000, 16, false, false).seconds, 94)
  assert.equal(size(1000, 16, true, false).seconds, 196)
  assert.deepEqual(size(1000, 1), { seconds: 234, limited: true })
  assert.deepEqual(size(1000, 1, true, false), { seconds: maxDuration, limited: true })
  for (const demo of [false, true]) {
    let last = 0
    for (let poolSize = 16; poolSize <= 5000; poolSize++) {
      const { seconds } = size(poolSize, 16, false, demo)
      assert.ok(seconds >= last && seconds <= maxDuration)
      assert.ok(seconds <= size(poolSize, 16, true, demo).seconds)
      if (demo) assert.equal(seconds % normalDuration, 0)
      last = seconds
    }
  }
})

test('repeating a song carries the cuts, gestures and cumulative motion into each pass', () => {
  const rate = 12000
  const samples = Float32Array.from(
    { length: rate * 3 },
    (_, i) => Math.sin((2 * Math.PI * 180 * i) / rate) * Math.exp(-7 * ((i / rate) % 1)),
  )
  const original = analyze([samples], rate)
  original.phrases = [[0.11, 1.01, 1.91]]
  assert.ok(original.events.length && original.accents.length)
  const repeated = repeatMusic(original, 3)
  assert.equal(repeated.energy.length, 900)
  assert.equal(repeated.motion.length, 901)
  assert.deepEqual(repeated.punch.slice(600), original.punch)
  assert.deepEqual(repeated.bass.slice(300, 600), original.bass)
  assert.deepEqual(repeated.phrases[2], [6.11, 7.01, 7.91])
  assert.equal(repeated.events.length, original.events.length * 3)
  assert.ok(Math.abs(repeated.accents.at(-1)!.time - original.accents.at(-1)!.time - 6) < 1e-8)
  for (let i = 1; i < repeated.motion.length; i++)
    assert.ok(repeated.motion[i] >= repeated.motion[i - 1])
  assert.equal(repeated.motion[900], original.motion[300] * 3)
})

test('a long imported song can keep responding to accents beyond the first 24 shots', () => {
  const music = analyze([new Float32Array(12000)], 12000)
  const duration = 94
  music.energy = new Float32Array(100 * duration).fill(0.7)
  music.events = Array.from({ length: 46 }, (_, i) => ({
    time: 2 * (i + 1),
    score: 1.55,
    kind: 'accent' as const,
  }))
  const cues = compose(music, duration, Math.ceil(duration / normalDuration))
  assert.equal(cues.length, 47)
  assert.equal(startOf(cues, cues.length), duration)
  assert.ok(cues.every((c) => c.seconds === 2))
})
