import {
  BlobReader,
  BlobWriter,
  ZipReader,
  ZipWriter,
  type FileEntry,
} from '@zip.js/zip.js/index-native.js'
import Papa from 'papaparse'
import { byName, localRecordings, type Collection, type Recording } from './library.ts'
import { asGpx, maxBytes, recording } from './recording.ts'
import { compactRoute } from './routes.ts'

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

const isIndex = /(^|\/)activities\.csv$/i
const inFolder = /(^|\/)activities\/[^/]+$/i

// The picker transfers the directory to the importer on apply. The original
// recordings are decompressed one at a time, never the whole account export.
export async function openCollection(files: File[], signal: AbortSignal): Promise<Collection> {
  const zip = files.find((file) => /\.zip$/i.test(file.name))
  if (!zip) {
    const entries = localRecordings(files).reverse()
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
      .map((file): Recording => {
        const name = file.filename.split('/').at(-1)!
        const meta = index?.get(name.toLowerCase())
        return {
          name,
          date: meta?.date || '',
          sport: meta?.sport || '',
          read: (signal) => extract(file, signal),
        }
      })
      .sort((a, b) => byName(b.name, a.name))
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

export async function exportTracks(
  tracks: Recording[],
  signal: AbortSignal,
  progress: (count: number) => void,
) {
  if (!tracks.length) throw Error('Select at least one track')
  const zip = new ZipWriter(new BlobWriter('application/zip'), { useWebWorkers: false })
  let saved = 0
  for (const [i, entry] of tracks.entries()) {
    signal.throwIfAborted()
    let blob: Blob
    try {
      // Validate unvisited pages from the same decoded data used for GPX.
      blob = await asGpx(
        entry.name,
        await entry.read(signal),
        entry.route
          ? undefined
          : (route) => {
              entry.route = compactRoute(route)
            },
      )
      signal.throwIfAborted()
    } catch (error) {
      signal.throwIfAborted()
      if (entry.route) throw error
      entry.route = null
      progress(i + 1)
      continue
    }
    saved++
    const base =
      entry.name
        .replace(recording, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .slice(0, 90) || 'track'
    const name = String(saved).padStart(3, '0') + '-' + base + '.gpx'
    if (tracks.length === 1) return { name, blob }
    await zip.add(name, new BlobReader(blob), { signal })
    progress(i + 1)
  }
  if (!saved) throw Error('No usable tracks')
  return { name: 'tracebeat-' + saved + '-gpx.zip', blob: await zip.close() }
}
