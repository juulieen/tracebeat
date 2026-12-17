import { defaults, maxFigures, startOf } from './timing.ts'

export const normalDuration = startOf(defaults.cues, defaults.cues.length)
export const maxDuration = maxFigures * 10
export const revealExponent = 1.25

// Target average screen time. The actual handovers still follow the music.
// For a gradual reveal, integrate the same growth curve used by arrange()
// over the whole edit. Only the last pose has all the slots available.
export function routeDuration(
  { poolSize, count, progressive }: { poolSize: number; count: number; progressive: boolean },
  demo: boolean,
) {
  const average = progressive ? 1 + (count - 1) / (1 + revealExponent) : count
  const target = Math.max(normalDuration, (1.5 * poolSize) / average)
  // Demo tracks have an authored ending. Keep it intact on every pass.
  const step = demo ? normalDuration : 1
  const longest = Math.floor(maxDuration / step) * step
  return { seconds: Math.min(longest, Math.ceil(target / step) * step), limited: target > longest }
}
