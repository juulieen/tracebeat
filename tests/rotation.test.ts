import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rotation, routeAt, travelTime } from '../src/rotation.ts'
import { defaults, startOf, type Cue } from '../src/timing.ts'

function at(slots: ReturnType<typeof rotation>, seconds: number) {
  return slots.map((_, id) => routeAt(slots, id, seconds).index)
}

test('117 routes occupy 16 slots with no repeats or double draws at 30 fps', () => {
  const cues = defaults.cues
  const slots = rotation(cues, 16, 117)
  const seen = new Set<number>()
  const exposure = Array(117).fill(0)
  let previous: number[] = []
  for (let frame = 0; frame < 30 * startOf(cues, cues.length); frame++) {
    const current = at(slots, frame / 30)
    assert.equal(current.length, 16)
    assert.equal(new Set(current).size, 16)
    for (const route of current) {
      if (!previous.includes(route)) assert.ok(!seen.has(route))
      seen.add(route)
      exposure[route]++
    }
    previous = current
  }
  assert.equal(seen.size, 117)
  assert.ok(Math.min(...exposure) >= 20)
  for (let i = 1; i < cues.length; i++) {
    const start = startOf(cues, i)
    const previousHold = at(slots, start - travelTime(cues, i - 1))
    const introduced = at(slots, start).filter((r) => !previousHold.includes(r))
    assert.ok(introduced.length === 11 || introduced.length === 12)
    assert.deepEqual(at(slots, start), at(slots, start + 0.2))
  }
})

test('fixed selection and random seeking have no playback history', () => {
  const fixed = rotation(defaults.cues, 3, 3)
  assert.deepEqual(at(fixed, 16), [0, 1, 2])
  assert.equal(routeAt(fixed, 1, 7).dip, 0)
  const rotating = rotation(defaults.cues, 3, 24)
  const expected = at(rotating, 6.4)
  at(rotating, 16.9)
  assert.deepEqual(at(rotating, 6.4), expected)
  const { time, route } = rotating[0][0]
  assert.equal(routeAt(rotating, 0, time - 0.001).index, 0)
  assert.equal(routeAt(rotating, 0, time).index, route)
  assert.equal(routeAt(rotating, 0, time).dip, 1)
  assert.equal(routeAt(rotating, 0, time + 0.15).dip, 0)
})

test('short selections can rotate within a single pose and skip empty sky', () => {
  const cues: Cue[] = [
    { figure: 'clear', seconds: 2 },
    { figure: 'wall', seconds: 4 },
    { figure: 'clear', seconds: 2 },
  ]
  const slots = rotation(cues, 2, 9)
  const shown = new Set<number>()
  for (let i = 0; i < 100; i++) at(slots, 2 + i / 30).forEach((id) => shown.add(id))
  assert.equal(shown.size, 9)
  assert.ok(slots.flat().every(({ time }) => time > 2 && time < 6))
  assert.deepEqual(rotation(cues.slice(0, 1), 2, 9), [[], []])
})
