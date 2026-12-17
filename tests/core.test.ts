import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distance, project } from '../src/routes.ts'
import { analyze, align, sample } from '../src/music.ts'
import { defaults, locate, startOf, figures, mark, type Figure } from '../src/timing.ts'
import { formation, arrange } from '../src/choreography.ts'
import { samples } from '../src/demo.ts'

test('one degree at the equator is about 111.2 km, with a short crossing at 180°', () => {
  assert.ok(Math.abs(distance([0, 0], [1, 0]) - 111.195) < 0.001)
  assert.ok(Math.abs(distance([179.9, 0], [-179.9, 0]) - 22.239) < 0.001)
  const route = project([
    [
      [179.9, 0],
      [-179.9, 0],
      [-179.9, 0.2],
    ],
  ])
  assert.ok(Math.abs(route.paths[0][0][0] + 0.4) < 0.001)
})

test('the projection preserves north, east and aspect at 60° latitude', () => {
  const { paths } = project([
    [
      [1, 60],
      [1.02, 60],
      [1.02, 60.01],
    ],
  ])
  const [a, b, c] = paths[0]
  assert.ok(c[1] < a[1] && a[0] < b[0])
  assert.ok(Math.abs(Math.abs(b[0] - a[0]) - Math.abs(c[1] - b[1])) < 1e-8)
})

test('separate GPS segments are never connected or included in distance', () => {
  const route = project([
    [
      [0, 0],
      [0.01, 0],
    ],
    [
      [1, 0],
      [1.01, 0],
    ],
  ])
  assert.equal(route.paths.length, 2)
  assert.ok(Math.abs(route.km - 2.224) < 0.001)
})

test('ignore stationary and incomplete tracks', () => {
  assert.throws(() => project([[[2, 1]]]))
  assert.throws(() =>
    project([
      [
        [2, 1],
        [2, 1],
      ],
    ]),
  )
})

test('each shot begins at its authored time, independent of route count and music', () => {
  const { cues } = defaults
  assert.equal(startOf(cues, cues.length), 18)
  assert.equal(locate(cues, 2.09999).index, 0)
  assert.equal(locate(cues, 2.1).index, 1)
  assert.equal(locate(cues, 16.3).index, 9)
  for (const [index] of cues.entries()) {
    const at = startOf(cues, index)
    assert.deepEqual(locate(cues, at), { index, phase: 0 })
  }
})

test('each figure places exactly the selected routes once, except for a deliberate clear sky', () => {
  for (const count of [1, 2, 3, 4, 7, 12, 16, 17, 21, 24, 29, 60, 117, 120]) {
    for (const figure of Object.keys(figures) as Figure[]) {
      const layout = formation(arrange([{ figure, seconds: 2 }], count), 0.5)
      assert.equal(layout.length, count)
      assert.equal(new Set(layout.map((card) => card.id)).size, count)
      const visible = layout.filter((card) => card.opacity > 0.01)
      assert.equal(visible.length, figure === 'clear' ? 0 : count, figure + ' ' + count)
      for (const { x, y, opacity, scale } of layout) {
        assert.ok(Number.isFinite(x + y + opacity + scale))
        assert.ok(opacity >= 0 && opacity <= 1 && scale > 0)
      }
    }
  }
})

test('transitions converge on the next pose with stable identities even when seeking', () => {
  const { cues } = defaults
  const plan = arrange(cues, 17)
  for (let i = 1; i < cues.length; i++) {
    const at = startOf(cues, i)
    const start = formation(plan, at)
    const previous = formation(plan, at - 0.000001)
    for (const card of start) {
      const other = previous[card.id]
      assert.ok(Math.hypot(card.x - other.x, card.y - other.y, card.opacity - other.opacity) < 1e-5)
    }
    assert.deepEqual(start, formation(plan, at))
  }
})

test('moving details never switch an entire card on or off in one video frame', () => {
  for (const count of [13, 17, 21, 120]) {
    for (const figure of ['eye', 'glass', 'clock'] as const) {
      const cues = [{ figure, seconds: 1.3 }]
      const plan = arrange(cues, count)
      let previous = formation(plan, 0)
      for (let frame = 1; frame < 39; frame++) {
        const cards = formation(plan, frame / 30)
        for (const card of cards) {
          const before = previous[card.id]
          assert.ok(Math.abs(card.opacity - before.opacity) < 0.5, figure)
          assert.ok(Math.abs(card.scale - before.scale) < 0.25, figure)
        }
        previous = cards
      }
    }
  }
})

test('the rotating spiral eases into and out of its transition', () => {
  const cues: typeof defaults.cues = [
    { figure: 'spiral', seconds: 2 },
    { figure: 'spiral', seconds: 2 },
  ]
  const plan = arrange(cues, 17)
  for (const boundary of [1.36, 2]) {
    const at = formation(plan, boundary)
    for (const dt of [-0.001, 0.001]) {
      for (const card of formation(plan, boundary + dt)) {
        const other = at[card.id]
        assert.ok(Math.hypot(card.x - other.x, card.y - other.y) < 0.0001)
      }
    }
  }
})

test('demo uses 24 unique fictional silhouettes', () => {
  assert.equal(samples.length, 24)
  assert.equal(new Set(samples.map((r) => JSON.stringify(r.paths))).size, 24)
  for (const route of samples) {
    for (const [x, y] of route.paths.flat())
      assert.ok(Math.abs(x) <= 0.5001 && Math.abs(y) <= 0.4001)
  }
})

test('irregular notes pull cuts towards the music without changing total length', () => {
  const rate = 48000,
    channel = new Float32Array(rate * 6)
  const attacks = [1.57, 4.36]
  for (const time of attacks) {
    for (let i = 0; i < rate * 0.6; i++) {
      channel[Math.round(rate * time) + i] =
        Math.cos((2 * Math.PI * 880 * i) / rate) * Math.exp((-5 * i) / rate)
    }
  }
  const analysis = analyze([channel, channel.map((v) => -v)], rate)
  const cues = defaults.cues.slice(0, 3).map((c) => ({ ...c, seconds: 2 }))
  const synced = align(cues, analysis.accents)
  assert.equal(startOf(synced, 3), 6)
  attacks.forEach((time, i) => {
    assert.ok(Math.abs(startOf(synced, i + 1) - time) < 0.025)
    assert.ok(sample(analysis.attack, time + 0.035) > sample(analysis.attack, time - 0.1))
  })
  assert.ok(sample(analysis.level, 3) < 0.01)
})

test('a change in note without a rise in amplitude can drive a cut', () => {
  const rate = 48000
  const channel = Float32Array.from(
    { length: rate * 3 },
    (_, i) => Math.sin((2 * Math.PI * (i < rate * 1.7 ? 440 : 660) * i) / rate) * 0.5,
  )
  const { accents } = analyze([channel], rate)
  assert.ok(accents.some((a) => Math.abs(a.time - 1.7) < 0.03))
})

test('a rapid double hit gives one smooth pulse that peaks on the selected note', () => {
  const rate = 48000
  const channel = new Float32Array(2 * rate)
  for (const onset of [0.5, 0.58, 1.3]) {
    for (let i = 0; i < rate * 0.07; i++) {
      const t = i / rate
      const sound = 0.5 * Math.sin(2 * Math.PI * 90 * t) + 0.4 * Math.cos(2 * Math.PI * 3200 * t)
      channel[Math.round(rate * onset) + i] = sound * Math.exp(-t / 0.02)
    }
  }
  const { accents, attack, level, bass, light } = analyze([channel], rate)
  assert.equal(accents.length, 2)
  for (const { time } of accents) {
    assert.ok(sample(attack, time) > 0.9)
    for (let i = 1; i <= 20; i++) {
      assert.ok(sample(attack, time + i / 100) <= sample(attack, time + (i - 1) / 100))
    }
  }
  for (const curve of [attack, level, bass, light]) {
    assert.ok(curve.every((v, i) => i === 0 || Math.abs(v - curve[i - 1]) < 0.17))
    assert.ok(curve.every((v) => v >= 0 && v <= 1))
  }
})

test('silence keeps authored cuts, manual marks only adjust their two neighboring shots', () => {
  const { cues } = defaults
  const { accents } = analyze([new Float32Array(96000)], 48000)
  assert.deepEqual(accents, [])
  assert.deepEqual(align(cues, accents), cues)
  const changed = mark(cues, 1.77)
  assert.equal(startOf(changed, 1), 1.77)
  assert.equal(startOf(changed, 2), startOf(cues, 2))
  assert.deepEqual(changed.slice(2), cues.slice(2))
  assert.deepEqual(mark(cues, 0.04), cues)
})

test('the same timestamp gives the same positions after a backward seek', () => {
  const music = analyze(
    [
      Float32Array.from(
        { length: 48000 * 2 },
        (_, i) => Math.sin(i * 0.05) * Math.exp(-i * 0.0001),
      ),
    ],
    48000,
  )
  const plan = arrange(defaults.cues, 13, music)
  const frame = (time: number) => formation(plan, time)
  const first = frame(0.6)
  frame(1.7)
  assert.deepEqual(first, frame(0.6))
  assert.notDeepEqual(first, formation(arrange(defaults.cues, 13), 0.6))
})
