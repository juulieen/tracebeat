import { parseGpx, project, type Point, type Route } from './routes.ts'

export const maxBytes = 20_000_000
export const recording = /\.(gpx|tcx|fit)(\.gz)?$/i
type Fix = { point: Point; elevation?: number; time?: number }

// Enforce the limit on the bytes produced, including nested .fit.gz files.
export async function bounded(stream: ReadableStream<Uint8Array>, limit = maxBytes) {
  let total = 0
  const buffer = stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        total += chunk.length
        if (total > limit) throw Error('Recording too large')
        controller.enqueue(chunk)
      },
    }),
  )
  return new Response(buffer).arrayBuffer()
}

function parseTcx(xml: string) {
  if (/<!DOCTYPE/i.test(xml)) throw Error('Unexpected document type')
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement
  if (root.localName !== 'TrainingCenterDatabase') throw Error('Invalid TCX')
  const segments: Fix[][] = []
  for (const track of root.getElementsByTagNameNS('*', 'Track')) {
    let points: Fix[] = []
    for (const point of track.getElementsByTagNameNS('*', 'Trackpoint')) {
      const read = (key: string) =>
        point.getElementsByTagNameNS('*', key)[0]?.textContent?.trim() || ''
      const lon = Number(read('LongitudeDegrees') || NaN)
      const lat = Number(read('LatitudeDegrees') || NaN)
      if (Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
        points.push({
          point: [lon, lat],
          elevation: Number(read('AltitudeMeters') || NaN),
          time: Date.parse(read('Time')),
        })
      } else if (points.length) {
        segments.push(points)
        points = []
      }
    }
    if (points.length) segments.push(points)
  }
  return segments
}

async function parseFit(bytes: ArrayBuffer) {
  const { readFitMessages, readFitUnsignedField, fitTimestampToUnixMilliseconds } =
    await import('fit-file-parser/raw')
  // Only FIT Record messages (20). Coordinates are signed semicircles.
  const { messages } = readFitMessages(bytes, { messageNumbers: [20], maxInputBytes: maxBytes })
  const segments: Fix[][] = []
  let points: Fix[] = []
  for (const message of messages) {
    const field = (id: number) => message.fields.find((f) => f.fieldNumber === id)
    const degrees = (number: number) => {
      const f = field(number)
      if (!f || f.size !== 4 || f.baseType !== 0x85) return NaN
      const { bytes } = f
      const value = new DataView(bytes.buffer, bytes.byteOffset, 4).getInt32(
        0,
        message.littleEndian,
      )
      return value === 0x7fffffff ? NaN : (value * 180) / 2 ** 31
    }
    const lon = degrees(1),
      lat = degrees(0)
    if (Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
      // Prefer enhanced altitude (78) over legacy altitude (2). Both use the same scale.
      const raw =
        readFitUnsignedField(field(78), 0x86, 4, message.littleEndian) ??
        readFitUnsignedField(field(2), 0x84, 2, message.littleEndian)
      points.push({
        point: [lon, lat],
        elevation: raw === undefined ? undefined : raw / 5 - 500,
        time:
          message.timestamp === undefined
            ? undefined
            : fitTimestampToUnixMilliseconds(message.timestamp),
      })
    } else if (points.length) {
      segments.push(points)
      points = []
    }
  }
  if (points.length) segments.push(points)
  return segments
}

async function decode(name: string, file: Blob) {
  if (file.size > maxBytes || !recording.test(name))
    throw Error('Unsupported or oversized recording')
  const data = /\.gz$/i.test(name)
    ? await bounded(file.stream().pipeThrough(new DecompressionStream('gzip')))
    : await file.arrayBuffer()
  if (/\.fit(\.gz)?$/i.test(name)) return parseFit(data)
  if (/\.tcx(\.gz)?$/i.test(name)) return parseTcx(new TextDecoder().decode(data))
  return data
}

export async function parseRecording(name: string, file: Blob) {
  return outline(await decode(name, file))
}

function outline(data: ArrayBuffer | Fix[][]) {
  if (data instanceof ArrayBuffer) return parseGpx(new TextDecoder().decode(data))
  return project(data.map((segment) => segment.map((fix) => fix.point)))
}

// Always go back to the original recording. The editor's normalized route
// no longer contains geographic coordinates and has been simplified for display.
export async function asGpx(name: string, file: Blob, onOutline?: (route: Route) => void) {
  const data = await decode(name, file)
  onOutline?.(outline(data))
  const type = 'application/gpx+xml'
  if (data instanceof ArrayBuffer) return new Blob([data], { type })
  const segments = data.map(
    (segment) =>
      '<trkseg>\n' +
      segment
        .map(({ point: [lon, lat], elevation, time }) => {
          const ele =
            elevation !== undefined && Number.isFinite(elevation)
              ? '<ele>' + Number(elevation.toFixed(3)) + '</ele>'
              : ''
          const stamp =
            time !== undefined && Number.isFinite(time)
              ? '<time>' + new Date(time).toISOString() + '</time>'
              : ''
          return (
            '<trkpt lat="' +
            lat.toFixed(8) +
            '" lon="' +
            lon.toFixed(8) +
            '">' +
            ele +
            stamp +
            '</trkpt>'
          )
        })
        .join('\n') +
      '\n</trkseg>\n',
  )
  return new Blob(
    [
      '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Tracebeat" xmlns="http://www.topografix.com/GPX/1/1"><trk>\n',
      ...segments,
      '</trk></gpx>\n',
    ],
    { type },
  )
}
