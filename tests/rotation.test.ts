import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arrange, formation } from '../src/choreography.ts'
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

test('gradual reveal keeps the opening solo and visits 117 routes in 16 growing slots', () => {
  const starts = [0, 1.89, 3.89, 5.89, 9.89, 11.89, 13.89, 15.89, 18]
  const cues = (
    ['drift', 'star', 'wall', 'spiral', 'burst', 'clock', 'wings', 'heart'] as const
  ).map((figure, i) => ({ figure, seconds: starts[i + 1] - starts[i] }))
  const plan = arrange(cues, 16, undefined, true)
  const counts = plan.shots.map((shot) => shot.length)
  assert.deepEqual(counts, [1, 2, 3, 5, 8, 10, 13, 16])
  const slots = rotation(plan.cues, counts, 117)
  const frames = Array(117).fill(0)
  const shown = (t: number) =>
    formation(plan, t)
      .filter((card) => card.opacity > 0.5)
      .map(({ id }) => routeAt(slots, id, t).index)
  assert.deepEqual(shown(0), [0])
  assert.deepEqual(shown(1.89), [0, 1])
  assert.equal(shown(3.89).length, 3)
  let previous = 0
  for (let i = 0; i < 18 * 30; i++) {
    const current = shown(i / 30)
    assert.ok(current.length >= previous && current.length <= 16)
    assert.equal(new Set(current).size, current.length)
    for (const id of current) frames[id]++
    previous = current.length
  }
  assert.equal(previous, 16)
  assert.ok(Math.min(...frames) >= 15)
  const middle = shown(8.25)
  shown(17.99)
  assert.deepEqual(shown(8.25), middle)
  assert.deepEqual(shown(0), [0])
})

test('long edits add one route per visible cut until the limit, including across passes', () => {
  const cues = Array.from({ length: 4 }, () => defaults.cues).flat()
  const plan = arrange(cues, 16, undefined, true)
  assert.equal(plan.reveal?.maximum, 15)
  assert.deepEqual(
    plan.shots.map((s) => s.length),
    cues.map((_, i) => Math.min(16, i + 1)),
  )
  const slots = rotation(
    plan.cues,
    plan.shots.map((s) => s.length),
    117,
  )
  const seen = new Set<number>()
  for (let frame = 0; frame < 72 * 30; frame++) {
    const time = frame / 30
    const current = formation(plan, time)
      .filter((c) => c.opacity > 0.5)
      .map((c) => routeAt(slots, c.id, time).index)
    assert.equal(new Set(current).size, current.length)
    current.forEach((id) => seen.add(id))
  }
  assert.equal(seen.size, 117)
})

test('reveal transitions control growth independently of cuts, empty sky and the route cap', () => {
  const cues: Cue[] = [
    { figure: 'wall', seconds: 2 },
    { figure: 'clear', seconds: 1 },
    { figure: 'eye', seconds: 2 },
    { figure: 'star', seconds: 1 },
    { figure: 'heart', seconds: 2 },
    { figure: 'clock', seconds: 1 },
    { figure: 'drift', seconds: 2 },
  ]
  const original = structuredClone(cues)
  for (const [limit, requested, expected] of [
    [6, 3, [1, 0, 2, 3, 6, 6, 6]],
    [6, 1, [1, 0, 6, 6, 6, 6, 6]],
    [4, 15, [1, 0, 2, 3, 4, 4, 4]],
    [2, 15, [1, 0, 2, 2, 2, 2, 2]],
  ] as const) {
    const plan = arrange(cues, limit, undefined, true, { transitions: requested })
    assert.deepEqual(plan.cues, original)
    assert.deepEqual(
      cues.map(
        (_, i) => formation(plan, startOf(cues, i)).filter((card) => card.opacity > 0.5).length,
      ),
      expected,
    )
    assert.equal(plan.reveal?.maximum, Math.min(5, limit - 1))
  }
  const fixed = arrange(cues, 6, undefined, false, { transitions: 3, start: 4, solo: true })
  assert.equal(fixed.reveal, null)
  assert.ok(fixed.shots.every((s) => s.length === 6))
})

test('a chosen opening group can follow a solo on the first visible cut', () => {
  const cues: Cue[] = [
    { figure: 'drift', seconds: 2 },
    { figure: 'clear', seconds: 1 },
    { figure: 'star', seconds: 2 },
    { figure: 'clock', seconds: 2 },
    { figure: 'heart', seconds: 2 },
  ]
  for (const [settings, expected] of [
    [{ start: 8 }, [8, 0, 10, 13, 16]],
    [{ start: 8, solo: true }, [1, 0, 8, 12, 16]],
    [{ start: 8, solo: true, transitions: 1 }, [1, 0, 8, 16, 16]],
    [{ start: 8, transitions: 1 }, [8, 0, 16, 16, 16]],
    [{ start: 24, solo: true }, [1, 0, 16, 16, 16]],
    [{ start: 24 }, [16, 0, 16, 16, 16]],
  ] as const) {
    const plan = arrange(cues, 16, undefined, true, settings)
    assert.deepEqual(plan.cues, cues)
    assert.deepEqual(
      cues.map((_, i) => formation(plan, startOf(cues, i)).filter((p) => p.opacity > 0.5).length),
      expected,
    )
  }
})

test('opening settings respect available poses and add no unnecessary splits', () => {
  const short: Cue[] = [
    { figure: 'wall', seconds: 1 },
    { figure: 'clock', seconds: 1 },
  ]
  const solo = arrange(short, 16, undefined, true, { start: 8, solo: true })
  assert.equal(solo.reveal?.minimumGroup, 16)
  assert.deepEqual(solo.reveal?.counts, [1, 16])
  const hold: Cue[] = [{ figure: 'clock', seconds: 8 }]
  const full = arrange(hold, 8, undefined, true, { start: 8 })
  assert.deepEqual(full.cues, hold)
  assert.deepEqual(full.reveal?.counts, [8])
  const jump = arrange(hold, 8, undefined, true, { start: 8, solo: true })
  assert.equal(jump.cues.length, 2)
  assert.deepEqual(jump.reveal?.counts, [1, 8])
  const three = arrange(hold, 16, undefined, true, { start: 8, solo: true, transitions: 2 })
  assert.equal(three.cues.length, 3)
  assert.deepEqual(three.reveal?.counts, [1, 8, 16])
  assert.equal(startOf(three.cues, three.cues.length), 8)
})

test('gradual reveal keeps existing routes, fades new ones in and lands exactly on each cut', () => {
  const plan = arrange(defaults.cues, 12, undefined, true)
  const slots = rotation(
    plan.cues,
    plan.shots.map((s) => s.length),
    12,
  )
  assert.ok(slots.every((slot) => slot.length === 0))
  for (let i = 1; i < plan.cues.length; i++) {
    const start = startOf(plan.cues, i)
    const previous = formation(plan, start - 0.000001)
    const pose = formation(plan, start)
    const during = formation(plan, start - 0.3 * travelTime(plan.cues, i - 1))
    for (const card of pose) {
      const last = previous[card.id]
      assert.ok(Math.hypot(last.x - card.x, last.y - card.y) < 0.0001)
      assert.ok(Math.abs(last.opacity - card.opacity) < 0.0001)
      assert.ok(Math.abs(last.scale - card.scale) < 0.0001)
      if (card.id >= plan.shots[i - 1].length) {
        const entrance = during[card.id]
        assert.ok(entrance.opacity > 0 && entrance.opacity < 1)
      }
    }
  }
})

test('a single figure can build up between empty skies without changing the edit', () => {
  const cues: Cue[] = [
    { figure: 'clear', seconds: 1 },
    { figure: 'wall', seconds: 6 },
    { figure: 'clear', seconds: 1 },
  ]
  const original = structuredClone(cues)
  const plan = arrange(cues, 7, undefined, true)
  const active = (time: number) => formation(plan, time).filter((card) => card.opacity > 0.5).length
  assert.deepEqual(cues, original)
  assert.equal(startOf(plan.cues, plan.cues.length), 8)
  assert.equal(active(0), 0)
  assert.equal(active(1), 1)
  assert.ok(active(4) > 1 && active(4) < 7)
  assert.equal(active(6), 7)
  assert.equal(active(7.5), 0)
  const quick = arrange(cues, 7, undefined, true, { transitions: 1 })
  assert.equal(quick.reveal?.maximum, plan.reveal?.maximum)
  assert.deepEqual(quick.reveal?.counts, [1, 7])
  assert.equal(quick.cues.length, 4)
  assert.equal(startOf(quick.cues, quick.cues.length), 8)
  const single = arrange(cues, 1, undefined, true)
  assert.deepEqual(single.cues, cues)
  assert.equal(formation(single, 3).length, 1)
  const empty = arrange([cues[0]], 16, undefined, true)
  assert.ok(formation(empty, 0.5).every((card) => card.opacity === 0))
})

test('1,000 routes fit a default edit with 16 slots and bounded lookahead', () => {
  for (const progressive of [false, true]) {
    const plan = arrange(defaults.cues, 16, undefined, progressive)
    const slots = rotation(
      plan.cues,
      plan.shots.map((shot) => shot.length),
      1000,
    )
    const frames = Array(1000).fill(0)
    for (let i = 0; i < 30 * 18; i++) {
      const t = i / 30
      for (const card of formation(plan, t)) {
        // Match paint(), including the eye figure's brief blink.
        if (card.opacity <= 0.001) continue
        const { index, upcoming, dip } = routeAt(slots, card.id, t)
        assert.ok(dip >= 0 && dip <= 1)
        if (upcoming !== undefined) assert.ok(upcoming > index && upcoming < 1000)
        frames[index]++
      }
    }
    assert.ok(Math.min(...frames) >= 2)
  }
})
