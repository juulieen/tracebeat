import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../src/music.ts'
import { compose } from '../src/compose.ts'
import { describePassage, rankPassages, searchPassages, type Search } from '../src/passages.ts'
import { fadeTail, type Cue } from '../src/timing.ts'

const sampleRate = 12000
const duration = 10
const template: Cue[] = [
  { figure: 'eye', seconds: 2 },
  { figure: 'wall', seconds: 2 },
  { figure: 'clock', seconds: 2 },
  { figure: 'wings', seconds: 2 },
  { figure: 'heart', seconds: 2 },
]
const offset = 23.24
const tone = (t: number, f: number) => Math.sin(2 * Math.PI * f * t)
const track = Float32Array.from({ length: 34 * sampleRate }, (_, i) => {
  const t = i / sampleRate
  // A loud sustained intro, a long rest, then a quieter phrase between scan steps.
  if (t < 12) return 0.92 * tone(t, 160)
  if (t < offset) return 0
  const dt = (t - offset) % 2
  return (
    0.04 * tone(t, 375) +
    (t >= offset + 2 && dt < 0.38 ? 0.4 * tone(dt, 88) * Math.exp(-5 * dt) : 0)
  )
})
const config: Search = { sampleRate, duration, length: track.length, mode: 'adaptive', template }
const read = async (start: number, length: number) => {
  assert.ok(start >= 0 && start + length <= track.length)
  const data = track.slice(start, start + length)
  return [data, data.map((v) => -v)]
}
const intro = analyze([track.slice(0, duration * sampleRate)], sampleRate)
const current = describePassage(0, intro, compose(intro, duration))

test('a quieter passage near the end beats a loud intro, even with opposite stereo phases', async () => {
  const options = await searchPassages(config, read)
  const best = rankPassages(options, current, false, true).recommended
  assert.ok(best && Math.abs(best.start - offset) < 0.5)
  assert.equal(best.regular.matched, 4)
  assert.equal(best.regular.onCut, 4)
  assert.equal(rankPassages(options, best, false, true).recommended, undefined)
  const music = analyze(await read(best.start * sampleRate, duration * sampleRate), sampleRate)
  assert.deepEqual(describePassage(best.start, music, compose(music, duration)), best)
})

test('fixed cuts refine the start between scan steps, and synced cuts follow nearby accents', async () => {
  const original = structuredClone(template)
  for (const mode of ['manual', 'sync'] as const) {
    const options = await searchPassages({ ...config, mode }, read)
    const best = rankPassages(options, current, false, false).recommended
    assert.ok(best)
    assert.equal(best.regular.onCut, 4)
    if (mode === 'manual') {
      assert.ok(Math.abs(best.start - offset) < 0.03)
      assert.equal(best.longest, 2)
    }
    assert.deepEqual(template, original)
  }
})

test('short recordings and silence never generate a looped or arbitrary suggestion', async () => {
  const none = async (): Promise<Float32Array[]> => assert.fail('read a short file')
  assert.deepEqual(await searchPassages({ ...config, length: sampleRate * duration }, none), [])
  assert.deepEqual(await searchPassages({ ...config, length: sampleRate * 4 }, none), [])
  const silent = await searchPassages(config, async (_, n) => [new Float32Array(n)])
  assert.deepEqual(silent, [])
  assert.equal(
    rankPassages([current], { ...current, start: 2 }, false, true).recommended,
    undefined,
  )
})

test('pulses, gestures and cuts inside an empty sky cannot improve a suggestion', () => {
  const music = {
    ...intro,
    landmarks: [1, 2, 3, 4],
    notes: [1],
    gestures: [{ time: 3, kind: 'turn' as const }],
  }
  const passage = describePassage(8, music, [
    { figure: 'clear', seconds: 2 },
    { figure: 'clear', seconds: 2 },
    { figure: 'heart', seconds: 6 },
  ])
  assert.deepEqual(passage.recurring, { total: 4, matched: 1, onCut: 1, responses: 1 })
  assert.equal(rankPassages([passage], current, true, true).recommended, undefined)
})

test('scoring only counts active reactions and keeps near ties on the current start', () => {
  const regular = { total: 4, onCut: 1, matched: 2, responses: 5 }
  const recurring = { ...regular, matched: 4 }
  const other = { ...current, quiet: 0, start: 8, cuts: 5, longest: 2, regular, recurring }
  assert.deepEqual(rankPassages([other], current, false, true).choices, [])
  assert.deepEqual(rankPassages([other], current, true, false).choices, [])
  assert.equal(rankPassages([other], current, true, true).recommended, other)
  const nearTie = rankPassages([other], { ...other, start: 0, quiet: 0.02 }, true, true)
  assert.equal(nearTie.recommended, undefined)
  assert.deepEqual(nearTie.choices, [other])
})

test('the comparison ranks up to three distinct passages and keeps a nearby timing fix', () => {
  const cue = (start: number, onCut: number) => ({
    ...current,
    start,
    cuts: 5,
    longest: 2,
    quiet: 0,
    regular: { total: 4, matched: 4, onCut, responses: 5 },
  })
  const best = cue(1, 4)
  const second = cue(28, 3)
  const third = cue(56, 2)
  const fourth = cue(82, 1)
  const options = [third, cue(4, 3), fourth, second, best, cue(31, 3), { ...current, start: 100 }]
  const original = structuredClone(options)
  const result = rankPassages(options, current, false, true)
  assert.equal(result.recommended, best)
  assert.deepEqual(result.choices, [best, second, third])
  assert.deepEqual(options, original)

  // A strong original still leaves room for taste, without claiming a better fit.
  const comparison = rankPassages(options, best, false, true)
  assert.equal(comparison.recommended, undefined)
  assert.deepEqual(comparison.choices, [second, third, fourth])
  assert.deepEqual(rankPassages([best, cue(1.3, 4)], best, false, true).choices, [])
})

test('a fitted montage ranks the same fade as playback without modifying the recording', async () => {
  const original = track.slice()
  const options = await searchPassages({ ...config, duration: 20 }, read)
  const choice = options.find((p) => p.start > 0 && p.start + 20 < 34)!
  assert.ok(choice)
  const channels = await read(Math.round(choice.start * sampleRate), 20 * sampleRate)
  for (const ch of channels) fadeTail(ch, sampleRate)
  const music = analyze(channels, sampleRate)
  assert.deepEqual(choice, describePassage(choice.start, music, compose(music, 20, 2)))
  assert.deepEqual(track, original)
})
