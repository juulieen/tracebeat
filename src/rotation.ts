import { startOf, type Cue } from './timing.ts'
import { sample, type Music } from './music.ts'

type Change = { time: number; route: number }

// Share the exact start of each transition with the geometry renderer.
export function travelTime(cues: Cue[], index: number, music?: Music) {
  const next = cues[index + 1]
  if (!next) return 0
  const at = startOf(cues, index + 1)
  // Keep the lead-in identical across a short call and response, including
  // the first cut after a long hold. The next pose lands on the attack.
  if (next.figure !== 'burst' && music?.phrases.some((phrase) => phrase.includes(at)))
    return Math.min(0.24, 0.42 * cues[index].seconds)
  const hit = music ? sample(music.attack, at) : 0
  // Glide through legato changes, arrive more sharply on a strong attack.
  const travel = music && next.figure !== 'burst' ? 0.78 - 0.36 * hit : 0.64
  return Math.min(0.42 * cues[index].seconds, travel)
}

// Schedule one pass through the pool. Replacing the oldest slot first keeps
// every route on screen until at least one full pose has been shown.
export function rotation(cues: Cue[], visible: number | number[], total: number, music?: Music) {
  const counts = typeof visible === 'number' ? cues.map(() => visible) : visible
  const limit = Math.max(...counts)
  const slots = Array.from({ length: limit }, (): Change[] => [])
  const extra = total - limit
  if (extra <= 0) return slots

  const holds = cues.flatMap((cue, i) => {
    const count = counts[i]
    // Keep the opening solo in place as the second route joins it.
    if (cue.figure === 'clear' || (limit > 1 && count === 1)) return []
    const start = startOf(cues, i)
    return [{ start, end: start + cue.seconds - travelTime(cues, i, music), count }]
  })
  if (!holds.length) return slots

  // With very few figures or slots, subdivide the longest holds as needed.
  // Empty sky never consumes a group of routes.
  // Only slots already on screen before a transition can be replaced.
  let capacity = holds.slice(0, -1).reduce((sum, hold) => sum + hold.count, 0)
  while (capacity < extra) {
    const longest = holds.reduce((a, b) => (a.end - a.start >= b.end - b.start ? a : b))
    const middle = (longest.start + longest.end) / 2
    holds.splice(
      holds.indexOf(longest),
      1,
      { ...longest, end: middle },
      { ...longest, start: middle },
    )
    capacity += longest.count
  }

  const oldest = Array.from({ length: holds[0].count }, (_, id) => id)
  let available = 0
  let replaced = 0
  for (let i = 1; i < holds.length; i++) {
    const before = holds[i - 1],
      after = holds[i]
    available += before.count
    const stop = Math.round((extra * available) / capacity)
    const batch = stop - replaced
    const center = (before.end + after.start) / 2
    const spread = Math.min(
      0.34,
      after.start > before.end
        ? 0.6 * (after.start - before.end)
        : 0.4 * Math.min(before.end - before.start, after.end - after.start),
    )
    for (let j = 0; j < batch; j++) {
      const time = center + spread * ((j + 0.5) / batch - 0.5)
      const id = oldest.shift()!
      slots[id].push({ time, route: limit + replaced })
      oldest.push(id)
      replaced++
    }
    for (let id = before.count; id < after.count; id++) oldest.push(id)
  }
  return slots
}

// Exactly one image (including its distance) per slot. A brief dip conceals
// the handover without drawing two routes on top of each other.
export function routeAt(slots: Change[][], id: number, time: number) {
  let index = id
  let distance = 0.12
  for (const change of slots[id]) {
    distance = Math.min(distance, Math.abs(time - change.time))
    if (time < change.time) break
    index = change.route
  }
  return { index, dip: 0.5 + 0.5 * Math.cos((Math.PI * distance) / 0.12) }
}
