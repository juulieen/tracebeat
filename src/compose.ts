import type { Music } from './music.ts'
import { hz, type Moment } from './structure.ts'
import { maxFigures, startOf, type Cue, type Figure } from './timing.ts'

function mean(data: Float32Array, from: number, to: number) {
  const start = Math.max(0, Math.round(from * hz))
  const end = Math.min(data.length, Math.round(to * hz))
  let total = 0
  for (let i = start; i < end; i++) total += data[i]
  return total / Math.max(1, end - start)
}

// Find the best sequence of cuts over the whole excerpt. A loud entrance
// can displace several weaker cuts, even if it's far from a template time.
function boundaries(music: Music, duration: number, sections: number) {
  const edge = (time: number, score = 0): Moment => ({ time, kind: 'accent', score })
  const entrances = music.events.filter((e) => e.kind === 'impact' || e.kind === 'break')
  const calls = new Set(
    music.calls.filter((t) => !entrances.some((e) => e.time !== t && Math.abs(e.time - t) < 0.65)),
  )
  const nodes = music.events.filter(
    (e) => !calls.has(e.time) && e.time >= 1.1 && Math.round((duration - e.time) * hz) >= 65,
  )
  // Give the first note of each pair a cut. The answer gets a pulse while
  // the new figure holds. A break or a stronger entrance can still win.
  for (const t of calls) {
    if (t < 0.65 || Math.round((duration - t) * hz) < 65) continue
    const event = music.events.find((e) => e.time === t) ?? edge(t)
    nodes.push({ ...event, score: Math.max(1.7, event.score) })
  }
  // Even a long sustained note must be editable as shots of at most 10 s.
  const minimum = Math.ceil(duration / 10)
  for (let i = 1; i < minimum; i++)
    nodes.push(edge(Math.round((duration * 100 * i) / minimum) / 100, -2))
  nodes.sort((a, b) => a.time - b.time)
  nodes.unshift(edge(0))
  nodes.push(edge(duration))
  const last = nodes.length - 1
  // Reserve space for short repeated phrases between the main cuts.
  const limit = Math.max(12 * sections, minimum, Math.min(maxFigures * sections, calls.size + 1))
  const best = Array.from({ length: limit + 1 }, () =>
    new Float64Array(nodes.length).fill(-Infinity),
  )
  const prev = best.map(() => new Int32Array(nodes.length))
  best[0][0] = 0
  for (let j = 1; j <= last; j++) {
    for (let i = j - 1; i >= 0; i--) {
      const gap = Math.round((nodes[j].time - nodes[i].time) * 100) / 100
      if (gap > 10) break
      // Allow a short pickup into a run, especially just after a bass return.
      const pickup = calls.has(nodes[j].time) && (i === 0 || nodes[i].kind === 'impact')
      if (gap < (j === last || pickup ? 0.65 : 1.1) && !(i === 0 && j === last)) continue
      // Give a calm phrase more uninterrupted time than a driving passage.
      const energy = mean(music.energy, nodes[i].time, nodes[j].time)
      const long = Math.max(0, gap - (4.2 - 3 * energy))
      const short = Math.max(0, 1.95 - gap)
      const score = nodes[j].score - 0.73 - 0.27 * short ** 2 - 0.24 * energy * long ** 2
      for (let n = 1; n <= limit; n++) {
        const value = best[n - 1][i] + score
        if (value > best[n][j]) {
          best[n][j] = value
          prev[n][j] = i
        }
      }
    }
  }
  let n = 1
  for (let k = 2; k <= limit; k++) if (best[k][last] > best[n][last]) n = k
  const cuts = [nodes[last]]
  for (let i = last; n > 0; n--) {
    i = prev[n][i]
    cuts.unshift(nodes[i])
  }
  return cuts
}

// Compare the whole swell around an attack with the preceding phrase.
// Several loud kicks in one section shouldn't all trigger an explosion.
function climax(music: Music, cuts: Moment[]) {
  let index = -1,
    best = 0
  for (const [i, event] of cuts.entries()) {
    if (event.kind !== 'impact') continue
    const t = event.time
    const rise = (data: Float32Array) =>
      mean(data, t - 0.35, t + 0.8) - mean(data, t - 1.6, t - 0.55)
    const support = Math.min(1, (cuts.at(-1)!.time - t) / 1.5)
    const score = 0.5 * event.score + support * (rise(music.energy) + 0.9 * rise(music.bass))
    if (score > best) {
      index = i
      best = score
    }
  }
  return index
}

export function compose(music: Music, duration: number, sections = 1): Cue[] {
  const cuts = boundaries(music, duration, sections)
  const peak = climax(music, cuts)
  const cues: Cue[] = []
  for (let i = 0; i < cuts.length - 1; i++) {
    const { time, kind } = cuts[i]
    const end = cuts[i + 1].time
    const seconds = Math.round((end - time) * 100) / 100
    const energy = mean(music.energy, time, end)
    const bright = mean(music.light, time, end)
    const low = mean(music.bass, time, end)
    const rise = mean(music.build, time, end)
    // Keep a recognisable motif but rotate through complementary figures.
    const choose = (...options: Figure[]) =>
      options.find((f) => !cues.some((c) => c.figure === f)) ??
      options.find((f) => !cues.slice(-4).some((c) => c.figure === f)) ??
      options.find((f) => f !== cues.at(-1)?.figure) ??
      options[0]
    let figure: Figure
    if (i === peak) figure = 'burst'
    else if (kind === 'break' || energy < 0.14) figure = choose('drift', 'heart', 'wall')
    else if (i === peak - 1 || (rise > 0.35 && kind !== 'impact'))
      figure = choose('spiral', 'glass', 'wings')
    else if (i === 0) figure = energy < 0.41 ? 'drift' : 'eye'
    else if (
      i === cuts.length - 2 &&
      cues.at(-1)?.figure !== 'heart' &&
      mean(music.energy, end - 0.4, end) < energy
    )
      figure = 'heart'
    else if (kind === 'impact') figure = choose('star', 'wall', 'clock', 'wings', 'glass')
    else if (bright > low) figure = choose('wings', 'eye', 'spiral', 'heart')
    else if (energy > 0.48) figure = choose('star', 'clock', 'glass', 'wall', 'eye')
    else figure = choose('eye', 'heart', 'drift', 'glass')
    cues.push({ figure, seconds })
  }
  return answerPhrases(cues, music.phrases, maxFigures * sections)
}

// Keep the main cuts and fill the gaps in a repeated phrase with the same
// two alternating poses. Add the entire response or none of it so the rhythm
// never drops a note halfway through a phrase.
function answerPhrases(cues: Cue[], phrases: number[][], limit: number) {
  if (!phrases.length) return cues
  const ms = (seconds: number) => Math.round(seconds * 1000)
  const duration = ms(startOf(cues, cues.length))
  const shots = cues.map(({ figure }, i) => ({ time: ms(startOf(cues, i)), figure }))
  for (const phrase of phrases) {
    // Let the opening pose carry a pickup too early for a cut of its own.
    const times = phrase.map((t) => (t < 0.5 ? 0 : ms(t)))
    const first = times[0],
      last = times.at(-1)!
    if (duration - last < 500) continue
    const nearby = shots.filter((s) => s.time > first - 500 && s.time < last + 500)
    if (shots.length + times.length - nearby.length > limit) continue
    if (nearby.some((s) => !times.includes(s.time))) continue
    const fixed = times.map((time) => nearby.find((s) => s.time === time)?.figure)
    // The climax can stand in for one response, but must never repeat.
    const pair = [0, 1].map((side) => fixed.find((f, i) => i % 2 === side && f && f !== 'burst'))
    const before = shots.findLast((s) => s.time < first)
    const after = shots.find((s) => s.time > last)
    const choices: Figure[] = ['heart', 'wall', 'eye', 'star', 'wings']
    for (const i of [0, 1]) {
      pair[i] ??= choices.find(
        (f) => !pair.includes(f) && f !== before?.figure && f !== after?.figure,
      )
    }
    const poses = fixed.map((f, i) => f ?? pair[i % 2]!)
    if (poses[0] === before?.figure || poses.at(-1) === after?.figure) continue
    if (poses.some((f, i) => f === poses[i - 1])) continue
    for (const [i, time] of times.entries()) {
      if (!fixed[i]) shots.push({ time, figure: poses[i] })
    }
    shots.sort((a, b) => a.time - b.time)
  }
  return shots.map(({ figure, time }, i) => ({
    figure,
    seconds: ((shots[i + 1]?.time ?? duration) - time) / 1000,
  }))
}
