// The renderer only receives a centered silhouette and a distance, never GPX metadata.
export type Point = [x: number, y: number]
export type Route = { paths: Point[][]; km: number }

const radians = Math.PI / 180
const earthKm = 6371.0088
const wrap = (delta: number) => ((delta + 540) % 360) - 180

export function distance([lon, lat]: Point, [nextLon, nextLat]: Point) {
  const dLat = (nextLat - lat) * radians
  const dLon = wrap(nextLon - lon) * radians
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat * radians) * Math.cos(nextLat * radians) * Math.sin(dLon / 2) ** 2
  return 2 * earthKm * Math.asin(Math.sqrt(Math.min(1, a)))
}

// Unit viewport, positive y downwards. Fit the original aspect ratio inside a 1 x 0.8 box.
export function normalize(paths: Point[][], km: number): Route {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const path of paths) {
    for (const [x, y] of path) {
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  }
  const span = Math.max(right - left, (bottom - top) / 0.8)
  if (!(span > 0) || km <= 0) throw new Error('Empty route')
  const cx = (right + left) / 2,
    cy = (bottom + top) / 2
  const fitted = paths.map((path) => {
    const points: Point[] = []
    for (let i = 0; i < path.length; i++) {
      const x = (path[i][0] - cx) / span,
        y = (path[i][1] - cy) / span
      const previous = points.at(-1)
      // Drop subpixel noise after measuring the full track.
      if (
        !previous ||
        i === path.length - 1 ||
        Math.hypot(previous[0] - x, previous[1] - y) > 0.0015
      )
        points.push([x, y])
    }
    return points
  })
  return { paths: fitted, km }
}

export function project(segments: Point[][]) {
  const paths = segments.filter((path) => path.length >= 2)
  if (!paths.length) throw new Error('No track points')
  const [lon0, lat0] = paths[0][0]
  const scale = Math.cos(lat0 * radians)
  let km = 0
  const projected = paths.map((path) => {
    let x = wrap(path[0][0] - lon0)
    return path.map((p, i): Point => {
      if (i) {
        km += distance(path[i - 1], p)
        x += wrap(p[0] - path[i - 1][0])
      }
      return [x * scale, lat0 - p[1]]
    })
  })
  return normalize(projected, km)
}

export function parseGpx(xml: string): Route {
  if (/<!DOCTYPE/i.test(xml)) throw new Error('Unexpected document type')
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.documentElement.localName !== 'gpx' || doc.querySelector('parsererror'))
    throw new Error('Invalid GPX')
  const segments: Point[][] = []
  const tracks = Array.from(doc.getElementsByTagNameNS('*', 'trkseg'))
  const groups = tracks.length ? tracks : Array.from(doc.getElementsByTagNameNS('*', 'rte'))
  for (const group of groups) {
    let path: Point[] = []
    for (const point of group.children) {
      if (point.localName !== (tracks.length ? 'trkpt' : 'rtept')) continue
      const lon = Number(point.getAttribute('lon')?.trim() || NaN)
      const lat = Number(point.getAttribute('lat')?.trim() || NaN)
      if (!(Math.abs(lon) <= 180 && Math.abs(lat) <= 90)) {
        segments.push(path)
        path = []
        continue
      }
      path.push([lon, lat])
    }
    segments.push(path)
  }
  return project(segments)
}

// Quantize only the centered display coordinates. A pair takes four bytes
// and is accurate to a fraction of a pixel even in a full-screen close-up.
// Expand it only for a thumbnail or a route entering the animation.
export function compactRoute({ km, paths }: Route): Route {
  const scale = 32767
  const separator = -32768
  const data = new Int16Array(paths.reduce((length, path) => length + 2 * path.length + 1, 0))
  let i = 0
  for (const path of paths) {
    for (const [x, y] of path) {
      data[i++] = Math.round(x * scale)
      data[i++] = Math.round(y * scale)
    }
    data[i++] = separator
  }
  return {
    km,
    get paths() {
      const result: Point[][] = []
      let path: Point[] = []
      for (let j = 0; j < data.length;) {
        const x = data[j++]
        if (x === separator) {
          result.push(path)
          path = []
        } else path.push([x / scale, data[j++] / scale])
      }
      return result
    },
  }
}
