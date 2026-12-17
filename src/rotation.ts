import { startOf, type Cue } from './timing.ts'

type Change = { time: number; route: number }

// Share the exact start of each transition with the geometry renderer.
export function travelTime(cues: Cue[], index: number) {
  return cues[index + 1] ? Math.min(0.42 * cues[index].seconds, 0.64) : 0
}

// Schedule one pass through the pool. Replacing the oldest slot first keeps
// every route on screen until at least one full pose has been shown.
export function rotation(cues: Cue[], visible: number, total: number) {
  const slots = Array.from({ length: visible }, (): Change[] => [])
  const extra = total - visible
  if (extra <= 0) return slots

  const holds = cues.flatMap((cue, i) => {
    if (cue.figure === 'clear') return []
    const start = startOf(cues, i)
    return [{ start, end: start + cue.seconds - travelTime(cues, i) }]
  })
  if (!holds.length) return slots

  // With very few figures or slots, subdivide the longest holds as needed.
  // Empty sky never consumes a group of routes.
  while (holds.length * visible < total) {
    const longest = holds.reduce((a, b) => (a.end - a.start >= b.end - b.start ? a : b))
    const middle = (longest.start + longest.end) / 2
    holds.splice(
      holds.indexOf(longest),
      1,
      { start: longest.start, end: middle },
      { start: middle, end: longest.end },
    )
  }

  let replaced = 0
  for (let i = 1; i < holds.length; i++) {
    const stop = Math.round((extra * i) / (holds.length - 1))
    const batch = stop - replaced
    const before = holds[i - 1],
      after = holds[i]
    const center = (before.end + after.start) / 2
    const spread = Math.min(
      0.34,
      after.start > before.end
        ? 0.6 * (after.start - before.end)
        : 0.4 * Math.min(before.end - before.start, after.end - after.start),
    )
    for (let j = 0; j < batch; j++) {
      const time = center + spread * ((j + 0.5) / batch - 0.5)
      slots[replaced % visible].push({ time, route: visible + replaced })
      replaced++
    }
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
