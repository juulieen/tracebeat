import {
  BlobReader,
  BlobWriter,
  ZipReader,
  ZipWriter,
  type FileEntry,
} from '@zip.js/zip.js/index-native.js'
import Papa from 'papaparse'
import { matches, maxRoutes, type Sport } from './activities.ts'
import { asGpx, maxBytes, parseRecording, recording } from './recording.ts'

function key(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z]/g, '')
}
const sports: Record<string, string> = {
  run: 'Run',
  running: 'Run',
  course: 'Run',
  courseapied: 'Run',
  trailrun: 'TrailRun',
  trail: 'TrailRun',
  marche: 'Walk',
  walk: 'Walk',
  hike: 'Hike',
  randonnee: 'Hike',
  velo: 'Ride',
  sortieavelo: 'Ride',
  cyclisme: 'Ride',
  ride: 'Ride',
  veloderoute: 'Ride',
  mountainbikeride: 'MountainBikeRide',
  vtt: 'MountainBikeRide',
  gravelride: 'GravelRide',
  gravel: 'GravelRide',
  ebikeride: 'EBikeRide',
  veloelectrique: 'EBikeRide',
}

// Match the recording filename, not the activity ID. Strava exports may
// contain a parent folder and localized headers. Ignore unrelated CSV columns.
export function indexActivities(csv: string) {
  const [headers, ...rows] = Papa.parse<string[]>(csv, {
    skipEmptyLines: true,
    delimitersToGuess: [',', ';', '\t'],
  }).data
  const column = (keys: string[], fallback: number) => {
    const i = headers?.findIndex((h) => keys.includes(key(h)))
    return i >= 0 ? i : fallback
  }
  const file = column(['filename', 'nomdufichier', 'nomdefichier', 'fichier'], -1)
  const sport = column(['activitytype', 'typedactivite', 'typedelactivite'], 3)
  const date = column(['activitydate', 'datedelactivite', 'datedactivite'], 1)
  const index = new Map<string, { date: string; sport: string }>()
  for (const row of rows) {
    const path = (
      file >= 0 ? row[file] : row.find((v) => /activities\//i.test(v) && recording.test(v))
    )?.trim()
    if (!path || !recording.test(path)) continue
    const raw = row[sport]?.trim() || ''
    index.set(path.split('/').at(-1)!.toLowerCase(), {
      date: row[date]?.trim() || '',
      sport: sports[key(raw)] || raw,
    })
  }
  return index
}

async function extract(file: FileEntry, signal: AbortSignal) {
  if (file.encrypted || file.uncompressedSize > maxBytes || file.compressedSize > maxBytes)
    throw Error('Invalid entry')
  const chunks: BlobPart[] = []
  let size = 0
  await file.getData(
    new WritableStream<Uint8Array<ArrayBuffer>>({
      write(chunk) {
        size += chunk.length
        if (size > maxBytes) throw Error('Entry too large')
        chunks.push(chunk)
      },
    }),
    { signal, checkSignature: true },
  )
  return new Blob(chunks)
}

type Source = {
  name: string
  date: string
  sport: string
  read: (signal: AbortSignal) => Promise<Blob>
}
export type Collection = {
  entries: Source[]
  indexed: boolean
  close: () => void
}
export type Activity = Source & { route: Awaited<ReturnType<typeof parseRecording>> }
export type Page = { activities: Activity[]; skipped: number; next?: number }

const order = new Intl.Collator('en', { numeric: true })
const byName = (a: Source, b: Source) => order.compare(b.name, a.name)
const isIndex = /(^|\/)activities\.csv$/i
const inFolder = /(^|\/)activities\/[^/]+$/i

// Keep the directory open only while the picker is in use. The original
// recordings are decompressed one at a time, never the whole account export.
export async function openCollection(files: File[], signal: AbortSignal): Promise<Collection> {
  const zip = files.find((file) => /\.zip$/i.test(file.name))
  if (!zip) {
    const entries = files
      .filter((file) => recording.test(file.name))
      .map((file) => ({
        name: file.name,
        date: '',
        sport: '',
        read: async () => file,
      }))
      .sort(byName)
    if (!entries.length) throw Error('Missing tracks')
    return { entries, indexed: false, close() {} }
  }
  if (files.length !== 1) throw Error('Choose a single ZIP')
  const reader = new ZipReader(new BlobReader(zip), { useWebWorkers: false })
  try {
    const tracks: FileEntry[] = []
    let csv: FileEntry | undefined
    for await (const entry of reader.getEntriesGenerator({ signal })) {
      if (
        entry.directory ||
        entry.filename.includes('__MACOSX/') ||
        /(^|\/)\./.test(entry.filename)
      )
        continue
      if (isIndex.test(entry.filename)) csv = entry
      else if (recording.test(entry.filename)) tracks.push(entry)
      if (tracks.length > 50000) throw Error('Too many files')
    }
    const index = csv ? indexActivities(await (await extract(csv, signal)).text()) : null
    const hasFolder = tracks.some((f) => inFolder.test(f.filename))
    const entries = tracks
      .filter((f) => !hasFolder || inFolder.test(f.filename))
      .map((file): Source => {
        const name = file.filename.split('/').at(-1)!
        const meta = index?.get(name.toLowerCase())
        return {
          name,
          date: meta?.date || '',
          sport: meta?.sport || '',
          read: (signal) => extract(file, signal),
        }
      })
      .sort(byName)
    return {
      entries,
      indexed: entries.some((e) => !!(e.date || e.sport)),
      close: () => void reader.close(),
    }
  } catch (error) {
    await reader.close()
    throw error
  }
}

export async function readPage(
  collection: Collection,
  year: number,
  sport: Sport,
  offset: number,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  const list = collection.indexed
    ? collection.entries.filter(
        (entry) =>
          (!year || entry.date.match(/\b(19|20)\d\d\b/)?.[0] === String(year)) &&
          matches(sport, entry.sport),
      )
    : collection.entries
  const page: Page = { activities: [], skipped: 0 }
  for (let i = offset; i < list.length; i++) {
    signal.throwIfAborted()
    if (page.activities.length >= maxRoutes || page.skipped >= 500) {
      page.next = i
      break
    }
    const entry = list[i]
    try {
      const route = await parseRecording(entry.name, await entry.read(signal))
      page.activities.push({ ...entry, route })
    } catch {
      signal.throwIfAborted()
      page.skipped++
    }
    progress(i - offset + 1)
  }
  return page
}

export async function exportTracks(
  tracks: Activity[],
  signal: AbortSignal,
  progress: (count: number) => void,
) {
  if (!tracks.length) throw Error('Select at least one track')
  const zip = new ZipWriter(new BlobWriter('application/zip'), { useWebWorkers: false })
  for (const [i, entry] of tracks.entries()) {
    signal.throwIfAborted()
    const base =
      entry.name
        .replace(recording, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .slice(0, 90) || 'track'
    const name = String(i + 1).padStart(3, '0') + '-' + base + '.gpx'
    const blob = await asGpx(entry.name, await entry.read(signal))
    if (tracks.length === 1) return { name, blob }
    await zip.add(name, new BlobReader(blob), { signal })
    progress(i + 1)
  }
  return { name: 'tracebeat-' + tracks.length + '-gpx.zip', blob: await zip.close() }
}
