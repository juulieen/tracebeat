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
  if (
    next.figure !== 'burst' &&
    (music?.calls.includes(at) || music?.phrases.some((phrase) => phrase.includes(at)))
  )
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

  const poses = cues.flatMap((cue, i) => {
    const count = counts[i]
    // Keep the opening solo in place as the second route joins it.
    if (cue.figure === 'clear' || (limit > 1 && count === 1)) return []
    const start = startOf(cues, i)
    return [{ start, duration: cue.seconds - travelTime(cues, i, music), count, parts: 1 }]
  })
  if (!poses.length) return slots

  // Only slots already on screen before a transition can be replaced.
  // Subdivide the longest hold first. Compare the original poses only,
  // even when a large collection needs thousands of subdivisions.
  let capacity = poses.slice(0, -1).reduce((sum, pose) => sum + pose.count, 0)
  while (capacity < extra) {
    const longest = poses.reduce((a, b) => (a.duration / a.parts >= b.duration / b.parts ? a : b))
    longest.parts++
    capacity += longest.count
  }
  const holds = poses.flatMap(({ start, duration, count, parts }) =>
    Array.from({ length: parts }, (_, i) => ({
      start: start + (duration * i) / parts,
      end: start + (duration * (i + 1)) / parts,
      count,
    })),
  )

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
  const changes = slots[id]
  let low = 0,
    high = changes.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (changes[mid].time <= time) low = mid + 1
    else high = mid
  }
  const last = changes[low - 1],
    next = changes[low]
  const start = last?.time ?? -Infinity
  const end = next?.time ?? Infinity
  // Leave the silhouette fully visible between tightly spaced changes.
  const fade = Math.min(0.12, (end - start) / 3)
  const distance = Math.min(fade, time - start, end - time)
  return {
    index: last?.route ?? id,
    dip: 0.5 + 0.5 * Math.cos((Math.PI * distance) / fade),
    upcoming: next && next.time - time < 0.16 ? next.route : undefined,
  }
}
