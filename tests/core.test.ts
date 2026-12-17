import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distance, project } from '../src/routes.ts'
import { estimateBeat, interval, routeAt } from '../src/timing.ts'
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

test('the cut belongs to the new route, even after 100 noninteger beat lengths', () => {
  const timing = { bpm: 127, beats: 2, start: 0.31 }
  const dt = interval(timing)
  assert.equal(routeAt(dt - 0.00001, timing, 120), 0)
  assert.equal(routeAt(100 * dt, timing, 120), 100)
  assert.equal(routeAt(120 * dt, timing, 120), 119)
})

test('estimate BPM and phase on a delayed click track', () => {
  const clicks = new Float32Array(12000)
  for (let i = 130; i < clicks.length; i += 500) clicks.fill(1, i, i + 10)
  assert.deepEqual(estimateBeat(clicks, 1000), { bpm: 120, start: 0.13 })
  assert.deepEqual(estimateBeat(new Float32Array(12000), 1000), { bpm: 120, start: 0 })
})

test('demo fits 24 different silhouettes into 12 seconds', () => {
  assert.equal(samples.length, 24)
  assert.equal(new Set(samples.map((r) => JSON.stringify(r.paths))).size, 24)
  for (const route of samples) {
    for (const [x, y] of route.paths.flat())
      assert.ok(Math.abs(x) <= 0.5001 && Math.abs(y) <= 0.4001)
  }
  assert.equal(samples.length * interval({ bpm: 120, beats: 1, start: 0 }), 12)
})
