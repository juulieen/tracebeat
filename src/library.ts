import { parseRecording, recording } from './recording.ts'
import { compactRoute, type Route } from './routes.ts'
import { matches, type Sport } from './activities.ts'

export const defaultVisible = 16

// undefined is unread, null is a recording without a usable GPS track.
export type Recording = {
  name: string
  date: string
  sport: string
  read: (signal: AbortSignal) => Promise<Blob>
  route?: Route | null
}
export type Collection = {
  entries: Recording[]
  indexed: boolean
  close: () => void
}

export const byName = new Intl.Collator('en', { numeric: true }).compare

export function localRecordings(files: File[]): Recording[] {
  return files
    .filter((file) => recording.test(file.name))
    .sort((a, b) => byName(a.name, b.name))
    .map((file) => ({ name: file.name, date: '', sport: '', read: async () => file }))
}

export function filtered(collection: Collection, year: number, sport: Sport) {
  if (!collection.indexed) return collection.entries
  return collection.entries.filter(
    (entry) =>
      (!year || entry.date.match(/\b(19|20)\d\d\b/)?.[0] === String(year)) &&
      matches(sport, entry.sport),
  )
}

async function readRoute(entry: Recording, signal: AbortSignal) {
  signal.throwIfAborted()
  if (entry.route === undefined) {
    try {
      const data = await entry.read(signal)
      signal.throwIfAborted()
      const route = await parseRecording(entry.name, data)
      signal.throwIfAborted()
      entry.route = compactRoute(route)
    } catch {
      signal.throwIfAborted()
      entry.route = null
    }
  }
  return entry.route
}

// Only one original is decoded at a time. Yield even if reads resolve from
// memory so the user can play, change filters or cancel large imports.
export async function scan(
  entries: Recording[],
  signal: AbortSignal,
  progress: (done: number, routes: readonly Route[]) => void,
) {
  const routes: Route[] = []
  let yielded = performance.now(),
    reported = yielded
  for (const [i, entry] of entries.entries()) {
    const route = await readRoute(entry, signal)
    if (route) routes.push(route)
    const now = performance.now()
    const firstGroup = !!route && routes.length === defaultVisible
    if (firstGroup || now - reported >= 100 || i === entries.length - 1) {
      signal.throwIfAborted()
      progress(i + 1, routes)
      reported = now
    }
    if (now - yielded >= 10 || firstGroup) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      yielded = performance.now()
    }
  }
  signal.throwIfAborted()
  return routes
}

export type ImportTracks = (entries: Recording[], collection?: Collection) => void
