import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze, repeatMusic, sample } from '../src/music.ts'
import { repeatedPairs } from '../src/structure.ts'
import { compose } from '../src/compose.ts'
import { arrange, formation } from '../src/choreography.ts'
import { frameScale, height, width } from '../src/scene.ts'
import { routeAt, rotation, travelTime } from '../src/rotation.ts'
import { maxFigures, startOf, type Cue } from '../src/timing.ts'

const rate = 12000
const tone = (t: number, hz = 330) => Math.sin(2 * Math.PI * hz * t)
const sound = (wave: (t: number) => number, seconds = 10) =>
  analyze([Float32Array.from({ length: rate * seconds }, (_, i) => wave(i / rate))], rate)

function swellAndRelease(at: number) {
  return sound((t) => {
    if (t < 3) return 0.12 * tone(t)
    if (t < 4.2) return (0.12 + 0.62 * (t - 3)) * tone(t)
    if (t < at) return 0
    return 0.87 * tone(t, 86) + 0.12 * tone(t, 440)
  })
}

test('the same crescendo followed by different rests moves the release with the music', () => {
  for (const onset of [5.54, 7.83]) {
    const music = swellAndRelease(onset)
    const cues = compose(music, 10)
    assert.ok(sample(music.build, 4.1) > 0.6)
    assert.ok(music.events.some((e) => e.kind === 'break' && Math.abs(e.time - 4.2) < 0.03))
    assert.equal(cues.filter((c) => c.figure === 'burst').length, 1)
    const i = cues.findIndex((c) => c.figure === 'burst')
    const at = startOf(cues, i)
    assert.ok(Math.abs(at - onset) < 0.03)
    assert.equal(startOf(cues, cues.length), 10)
    const plan = arrange(cues, 16, music)
    const radius = (t: number) => Math.max(...formation(plan, t).map((c) => Math.hypot(c.x, c.y)))
    assert.ok(radius(at + 0.31) > 1.4 * radius(at))
    assert.ok(Math.abs(radius(at) - radius(at - 0.00001)) < 0.0001)
    assert.deepEqual(formation(plan, 4.6), formation(plan, 4.8))
    const after = formation(plan, at + 0.19)
    formation(plan, 0)
    assert.deepEqual(formation(plan, at + 0.19), after)
  }
})

test('a strong hit gathers, opens quickly and settles once without shifting the cut', () => {
  const music = swellAndRelease(5.54)
  const cues = compose(music, 10)
  const at = startOf(
    cues,
    cues.findIndex((c) => c.figure === 'burst'),
  )
  const plan = arrange(cues, 16, music)
  const impulse = (dt: number) => sample(music.punch, at + dt)
  assert.ok(impulse(-0.07) < -0.99)
  assert.ok(Math.abs(impulse(0)) < 1e-6)
  assert.ok(impulse(0.07) > 0.99)
  assert.equal(impulse(0.34), 0)
  const radius = (t: number, intensity: number) =>
    Math.max(...formation(plan, t, intensity).map((c) => Math.hypot(c.x, c.y)))
  assert.ok(radius(at + 0.14, 0.75) > 1.25 * radius(at + 0.14, 0))
  assert.ok(Math.abs(radius(at, 1) - radius(at - 0.00001, 1)) < 0.0001)
  assert.deepEqual(formation(plan, at - 0.5, 1), formation(plan, at - 0.5, 0))
  const after = formation(plan, at + 0.14, 0.75)
  formation(plan, at - 0.07, 1)
  assert.deepEqual(formation(plan, at + 0.14, 0.75), after)
})

test('the most expanded formations keep every route and label inside the frame', () => {
  const music = swellAndRelease(5.54)
  const peak = music.events.find((e) => e.kind === 'impact')!.time + 0.07
  const half = width * 0.47
  const scale = half * 1.027
  for (const figure of ['star', 'wall', 'wings', 'spiral', 'clock'] as const) {
    const plan = arrange([{ figure, seconds: 10 }], 16, music)
    const cards = formation(plan, peak, 1)
    for (const center of [height * 0.25, height * 0.73]) {
      const fit = frameScale(cards, scale, half, center)
      assert.ok(fit > 0.7 && fit <= 1)
      for (const card of cards) {
        const margin = 0.53 * half * card.scale * fit
        assert.ok(Math.abs(card.x) * scale * fit + margin < width / 2)
        const y = center + card.y * scale * fit
        assert.ok(y > margin && y < height - margin)
      }
    }
  }
})

test('steady sound and isolated clicks do not create a false climax or a build', () => {
  for (const wave of [
    () => 0,
    (t: number) => tone(t),
    (t: number) => (t > 4.5 && t < 4.545 ? tone(t, 86) : 0),
  ]) {
    const music = sound(wave)
    assert.equal(compose(music, 10).length, 1)
    assert.ok(Math.max(...music.build) < 0.1)
    assert.ok(music.events.every((e) => e.kind !== 'impact'))
    assert.ok(Math.max(...music.punch) < 0.5)
  }
  const jump = sound((t) => tone(t, 116) * (t < 4 ? 0.05 : 1))
  assert.ok(Math.max(...jump.build) < 0.1)
  assert.ok(compose(jump, 10).some((c) => c.figure === 'burst'))
})

test('sustained changes in timbre can drive cuts even at a constant level', () => {
  const clean = sound((t) => tone(t))
  const changed = sound((t) => tone(t, t < 5.55 ? 330 : 1320))
  const score = compose(changed, 10)
  assert.notDeepEqual(
    score.map((c) => c.figure),
    compose(clean, 10).map((c) => c.figure),
  )
  assert.ok(Math.abs(score[0].seconds - 5.55) < 0.03)
  assert.ok(!score.some((c) => c.figure === 'burst'))
})

function playNotes(times: number[], pitches: number[]) {
  return sound((t) => {
    const i = times.findIndex((at) => t >= at && t < at + 0.25)
    const bed = 0.15 * tone(t, 180)
    if (i < 0) return bed
    const dt = t - times[i]
    return bed + tone(dt, pitches[i % pitches.length]) * Math.exp(-6 * dt) * (i % 2 ? 0.54 : 0.8)
  }, 9)
}

test('a repeated sound gets a cut at each return despite small shifts in time and gain', () => {
  const times = [1.21, 1.93, 2.69, 3.4]
  const music = playNotes(times, [330])
  assert.deepEqual(music.phrases, [times])
  const cues = compose(music, 9)
  const starts = cues.map((_, i) => startOf(cues, i))
  const poses = times.map((t) => cues[starts.indexOf(t)].figure)
  assert.notEqual(poses[0], poses[1])
  assert.deepEqual(poses.slice(2), poses.slice(0, 2))
  for (const t of times) assert.equal(travelTime(cues, starts.indexOf(t) - 1, music), 0.24)
  assert.equal(startOf(cues, cues.length), 9)
  assert.deepEqual(playNotes(times, [330, 2640]).phrases, [])
})

test('different phrases keep their own timing and share a single climax', () => {
  const first = [0.92, 1.57, 2.23, 2.92]
  const second = [4.55, 5.55, 6.53, 7.53]
  const music = playNotes([...first, ...second], [86])
  assert.deepEqual(music.phrases, [first, second])
  const cues = compose(music, 9)
  assert.deepEqual(
    cues.map((_, i) => startOf(cues, i)),
    [0, ...first, ...second],
  )
  assert.equal(cues.filter((c) => c.figure === 'burst').length, 1)
  assert.ok(cues.every((c) => c.seconds >= 0.5))
})

test('a continuous backing rhythm does not become an endless sequence of cuts', () => {
  const times = Array.from({ length: 11 }, (_, i) => 0.72 + i * 0.7)
  const music = playNotes(times, [86])
  assert.deepEqual(music.phrases, [])
  assert.deepEqual(music.calls, [])
})

test('a repeating short-long rhythm changes pose on the call and pulses on the reply', () => {
  for (const times of [
    [1.11, 1.67, 2.62, 3.2, 4.14, 4.69, 5.63, 6.21, 7.15, 7.73],
    [1.23, 1.97, 3.04, 3.8, 4.87, 5.61, 6.68, 7.45],
  ]) {
    const music = playNotes(times, [330, 1740])
    const calls = times.filter((_, i) => i % 2 === 0)
    assert.deepEqual(music.calls, calls)
    const cues = compose(music, 9)
    assert.deepEqual(
      cues.map((_, i) => startOf(cues, i)),
      [0, ...calls],
    )
    for (const [i, t] of calls.entries()) {
      assert.equal(travelTime(cues, i, music), 0.24)
      assert.notEqual(cues[i].figure, cues[i + 1].figure)
      assert.ok(sample(music.punch, t + 0.07) > 0.5)
      assert.ok(sample(music.punch, times[i * 2 + 1] + 0.07) > 0.5)
    }
    assert.equal(startOf(cues, cues.length), 9)
    assert.deepEqual(repeatMusic(music, 2).calls, [
      ...calls,
      ...calls.map((t) => +(9 + t).toFixed(2)),
    ])
  }
})

test('pairs can recover a masked attack but never invent a missing note or ignore timbre', () => {
  const times = [1, 1.55, 2.5, 3.05, 4, 4.55, 5.5, 6.05]
  const picked = [1, 1.55, 2.5, 3.05, 3.8, 4.55, 5.5, 6.05]
  const bands = [new Float32Array(700).fill(1), new Float32Array(700)]
  assert.deepEqual(repeatedPairs(picked, [...picked, 4], bands), [times])
  assert.deepEqual(repeatedPairs(picked, picked, bands), [])
  bands[0].fill(0, 400, 410)
  bands[1].fill(1, 400, 410)
  assert.deepEqual(repeatedPairs(picked, [...picked, 4], bands), [])
  assert.deepEqual(repeatedPairs(times.slice(0, 4), times.slice(0, 4), bands), [])
})

test('a bass entrance just before a run keeps the burst and the first call', () => {
  const music = playNotes([2.15, 2.7, 3.65, 4.2, 5.15, 5.7, 6.65, 7.2], [330, 1740])
  music.events.unshift({ time: 1.35, kind: 'impact', score: 1.3 })
  const cues = compose(music, 9)
  assert.equal(cues[1].figure, 'burst')
  assert.deepEqual(
    cues.map((_, i) => startOf(cues, i)),
    [0, 1.35, 2.15, 3.65, 5.15, 6.65],
  )
})

test('a fading ending still changes figure if the previous pose was a heart', () => {
  const music = sound(() => 0, 8)
  music.energy.fill(0.35)
  music.energy.fill(0.2, 760)
  music.events = [2, 4, 6].map((time) => ({ time, kind: 'accent', score: 1.4 }))
  const cues = compose(music, 8)
  assert.equal(cues.at(-2)?.figure, 'heart')
  assert.notEqual(cues.at(-1)?.figure, 'heart')
})

test('a repeated rapid pattern leaves breathing room and no artificial crescendo', () => {
  const music = sound((t) => tone(t, 127) * Math.exp(-12 * (t % 0.35)))
  const cues = compose(music, 10)
  assert.ok(music.accents.length > 20)
  assert.deepEqual(music.phrases, [])
  assert.deepEqual(music.calls, [])
  assert.ok(cues.length < 7)
  assert.ok(Math.max(...music.build) < 0.15)
  assert.ok(cues.every((c) => c.figure !== 'burst'))
  assert.ok(music.events.every((e, i, events) => i === 0 || e.time - events[i - 1].time >= 0.459))
  const peaks: number[] = []
  for (const [i, value] of music.punch.entries()) {
    assert.ok(Math.abs(value) <= 1)
    if (i > 0) assert.ok(Math.abs(value - music.punch[i - 1]) < 0.23)
    if (value > 0 && value > music.punch[i - 1] && value > music.punch[i + 1]) peaks.push(i)
  }
  assert.ok(peaks.length >= 5)
  assert.ok(peaks.every((peak, i) => i === 0 || peak - peaks[i - 1] >= 42))
})

test('sparse and crowded excerpts retain the exact duration within the editor limits', () => {
  const music = sound(() => 0, 0.5)
  for (const duration of [0.5, 0.65, 1, 3.75, 10, 10.01, 17.8, 41.53, 109.9, 119.99, 120]) {
    const events = Array.from({ length: Math.floor(duration * 2) }, (_, i) => ({
      time: i * 0.5,
      score: 1.55,
      kind: 'accent' as const,
    }))
    for (const choices of [[], events]) {
      const cues = compose(
        { ...music, energy: new Float32Array(duration * 100).fill(0.6), events: choices },
        duration,
      )
      assert.ok(cues.length >= 1 && cues.length <= 12)
      assert.ok(cues.every((c) => c.seconds >= 0.5 && c.seconds <= 10))
      assert.equal(startOf(cues, cues.length), duration)
    }
  }
})

test('an expanded edit can be recomposed at the longest supported duration', () => {
  const music = sound(() => 0, 0.5)
  for (const duration of [120.01, 165, maxFigures * 10]) {
    const cues = compose(music, duration)
    assert.ok(cues.length <= maxFigures)
    assert.ok(cues.every((c) => c.seconds >= 0.5 && c.seconds <= 10))
    assert.equal(startOf(cues, cues.length), duration)
  }
})

test('the clock hands pass through their gestures without swapping labels', () => {
  const cues: Cue[] = [{ figure: 'clock', seconds: 2 }]
  const plan = arrange(cues, 16)
  let prev = formation(plan, 0)
  for (let n = 1; n < 60; n++) {
    const current = formation(plan, n / 30)
    for (const c of current) {
      const p = prev[c.id]
      assert.ok(Math.hypot(c.x - p.x, c.y - p.y) < 0.14)
    }
    prev = current
  }
})

test('musical travel windows and cycling stay in sync with 117 routes and 16 spots', () => {
  const music = sound((t) => (t % 2 < 1.15 ? 0.8 : 0.1) * tone(t, 110), 18)
  const cues = compose(music, 18)
  assert.ok(cues.length >= 8)
  const slots = rotation(cues, 16, 117, music)
  const seen = new Set()
  for (let frame = 0; frame < 540; frame++) {
    const ids = slots.map((_, id) => routeAt(slots, id, frame / 30).index)
    assert.equal(new Set(ids).size, 16)
    for (const id of ids) seen.add(id)
  }
  assert.equal(seen.size, 117)
  for (const change of slots.flat()) {
    assert.ok(
      cues.some((_, i) => {
        const end = startOf(cues, i + 1)
        return change.time < end && change.time >= end - travelTime(cues, i, music)
      }),
    )
  }
})
