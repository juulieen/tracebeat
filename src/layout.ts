import type { Figure } from './timing.ts'
import type { Point } from './routes.ts'

const tau = 2 * Math.PI
const { sin, cos, min, max, sqrt, round, ceil, floor } = Math
const at = (x: number, y: number, scale: number, opacity = 1) => ({ x, y, scale, opacity })
export type Track = (t: number) => ReturnType<typeof at>
const series = <T>(n: number, make: (i: number) => T) =>
  Array.from({ length: n }, (_, i) => make(i))

// Sample by distance along a closed outline. This keeps both the tips and the
// flatter sections legible, even if the route count isn't a multiple of four.
function outline(vertices: Point[], count: number) {
  const edges = vertices.map(([x, y], i) => {
    const [u, v] = vertices[(i + 1) % vertices.length]
    return { x, y, dx: u - x, dy: v - y, length: Math.hypot(u - x, v - y) }
  })
  const perimeter = edges.reduce((total, e) => total + e.length, 0)
  // Large collections get concentric outlines instead of ever smaller type.
  const layers = ceil(sqrt(count / 28))
  let left = count
  const points = []
  for (let layer = layers; layer > 0; layer--) {
    const radius = layer / layers
    const n = round((2 * left) / (layer + 1))
    left -= n
    const step = perimeter / n
    let edge = 0,
      distance = 0
    for (let i = 0; i < n; i++) {
      while (distance > edges[edge].length && edge < edges.length - 1) {
        distance -= edges[edge++].length
      }
      const { x, y, dx, dy, length } = edges[edge]
      const k = distance / length
      points.push(at(radius * (x + dx * k), radius * (y + dy * k), radius * step))
      distance += step
    }
  }
  return points
}

// Coordinates and card widths are fractions of the formation's half-width.
// Every track owns one route for the entire shot, including through a blink.
export function layout(figure: Figure, n: number): Track[] {
  const size = min(1.4, 1.88 / sqrt(n))
  if (figure === 'clear') return series(n, () => () => at(0, 0, size * 0.4, 0))
  if (n === 1) return [(t) => at(0.045 * sin(t * tau), -0.035 * cos(t * tau), size)]
  if (n < 4)
    return series(n, (i) => (t) => {
      const a = (tau * i) / n + (n === 3 ? -Math.PI / 2 : 0) + 0.17 * sin(t * tau)
      return at(0.55 * cos(a), 0.52 * sin(a), 0.93)
    })

  switch (figure) {
    case 'drift':
      return series(n, (i) => {
        const radius = i ? 0.92 * sqrt((i + 1.4) / (n + 0.4)) : 0
        return (t) => {
          const a = i * Math.PI * (3 - sqrt(5)) + 0.2 * t
          return at(
            radius * cos(a) + 0.02 * sin(3 * t + i),
            0.94 * radius * sin(a) + 0.02 * cos(4 * t + i),
            0.83 * size,
          )
        }
      })
    case 'wall': {
      const rows = round(sqrt(n * 0.87))
      const gap = min(2 / ceil(n / rows), 1.8 / rows)
      return series(rows, (row) => {
        const cols = floor(((row + 1) * n) / rows) - floor((row * n) / rows)
        return series<Track>(cols, (col) => {
          const x = (col - (cols - 1) / 2) * gap
          const y = (row - (rows - 1) / 2) * gap
          return (t) =>
            at(
              x * (1.05 + 0.04 * cos(t * tau - 2 * x)),
              y + 0.055 * sin(t * tau - 2 * x),
              gap * 0.92,
            )
        })
      }).flat()
    }
    case 'star': {
      const star = series<Point>(8, (i) => {
        const a = (i * tau) / 8,
          r = i % 2 ? 0.4 : 0.94
        return [r * cos(a), r * sin(a)]
      })
      return outline(star, n).map(({ x, y, scale }) => (t) => {
        const angle = 0.22 * sin(t * tau),
          zoom = 0.96 + 0.04 * cos(t * tau)
        return at(
          zoom * (x * cos(angle) - y * sin(angle)),
          zoom * (x * sin(angle) + y * cos(angle)),
          min(size, scale * 0.91),
        )
      })
    }
    case 'eye': {
      const pupil = max(1, floor(n / 10))
      const lid = series<Point>(100, (i) => {
        const x = 1 - Math.abs(1 - i / 50) * 2
        return [x * 0.94, (i < 50 ? -0.56 : 0.56) * (1 - x * x)]
      })
      const points = outline(lid, n - pupil)
      const blink = (t: number) => Math.exp(-(((t - 0.68) / 0.09) ** 2))
      return series(n, (i) => {
        if (i < pupil) {
          const a = (i * tau) / pupil,
            r = pupil === 1 ? 0 : 0.18
          return (t) =>
            at(
              0.23 * sin(t * tau) + r * cos(a),
              r * sin(a) * (1 - blink(t)),
              min(size, 1.15 / pupil) * (1 - 0.55 * blink(t)),
            )
        }
        const { x, y, scale } = points[i - pupil]
        return (t) =>
          at(
            x,
            y * (1 - 0.91 * blink(t)),
            min(size, scale * 0.92) * (1 - 0.45 * blink(t)),
            1 - (y > 0 ? 0.91 : 0) * blink(t),
          )
      })
    }
    case 'glass': {
      const grains = max(1, round(n / 16))
      const frame = outline(
        [
          [-0.7, -0.77],
          [0.7, -0.77],
          [0.19, 0],
          [0.7, 0.77],
          [-0.7, 0.77],
          [-0.19, 0],
        ],
        n - grains,
      )
      const falling = series<Track>(grains, (i) => (t) => {
        const spacing = min(0.23, 0.8 / grains)
        const y = (t - 0.5) * (1 - spacing * (grains - 1)) + (i - (grains - 1) / 2) * spacing
        return at(0, y, min(spacing, size * 0.78))
      })
      return frame
        .map<Track>(
          ({ x, y, scale }) =>
            (t) =>
              at(x * (1 + 0.04 * sin(5 * y + t * tau)), y, min(size, scale * 0.82)),
        )
        .concat(falling)
    }
    case 'clock': {
      const minutes = max(1, round(sqrt(n) * 0.55))
      const hours = max(1, round(minutes * 0.6))
      const face = outline(
        series(100, (i) => [0.87 * cos((i * tau) / 100), 0.87 * sin((i * tau) / 100)]),
        n - minutes - hours - 1,
      )
      const hand = (length: number, steps: number, angle: (t: number) => number) =>
        series<Track>(steps, (i) => (t) => {
          const r = (length * (i + 1)) / steps
          return at(r * sin(angle(t)), -r * cos(angle(t)), min(size, length / steps))
        })
      return [
        ...face.map<Track>(
          ({ x, y, scale }) =>
            () =>
              at(x, y, min(size, scale * 0.88)),
        ),
        () => at(0, 0, size * 0.66),
        // Stop short of the hour hand. A crossing would make the spacing
        // solver flip two route labels to opposite sides in a single frame.
        ...hand(0.59, minutes, (t) => t * tau * 0.74),
        ...hand(0.4, hours, (t) => -1 + t * 0.48),
      ]
    }
    case 'spiral': {
      const arms = max(2, round(sqrt(n) * 0.75))
      return series(n, (i) => (t) => {
        const k = sqrt((i + 0.5) / n)
        const a = (tau * i) / arms + 2.95 * t - 3.85 * k
        return at(0.93 * k * cos(a), 0.93 * k * sin(a), size * (0.63 + 0.17 * k))
      })
    }
    case 'wings': {
      const wing = outline(
        [
          [0.21, 0],
          [0.96, -0.73],
          [0.84, 0.12],
          [0.48, 0.51],
        ],
        ceil(n / 2),
      )
      return series(n, (i) => {
        const { x, y, scale } = wing[floor(i / 2)]
        return (t) => {
          const beat = sin(t * tau * 1.55 - x * 1.7)
          return at(
            (i % 2 ? -x : x) * (0.94 + 0.05 * beat),
            y + 0.27 * x * beat,
            min(size, scale) * 0.82,
          )
        }
      })
    }
    case 'burst': {
      const rings = max(1, round(sqrt(n) / 2))
      let remaining = n
      return series(rings, (j) => {
        const ring = rings - j
        const count = round((2 * remaining) / (ring + 1))
        remaining -= count
        return series<Track>(count, (i) => (t) => {
          const a = (tau * (i + 0.5 * j)) / count + 0.58 * t
          const r = (ring / rings) * (0.82 + 0.15 * sin(t * tau * 1.25 - j * 0.3))
          return at(r * cos(a), r * sin(a), size * (0.73 + 0.09 * sin(t * tau * 1.25)))
        })
      }).flat()
    }
    case 'heart': {
      const heart = series<Point>(160, (i) => {
        const a = (tau * i) / 160
        return [
          0.92 * sin(a) ** 3,
          -(13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a) + 2) / 18,
        ]
      })
      return outline(heart, n).map(({ x, y, scale }) => (t) => {
        const pulse = 1 + 0.024 * sin(t * tau)
        return at(x * pulse, y * pulse, min(size, scale * 0.9) * pulse)
      })
    }
  }
}

// Give neighboring labels breathing room without carrying any physics state
// from frame to frame. Make symmetric corrections so the center stays put.
export function positions(tracks: Track[], t: number) {
  const poses = tracks.map((track) => track(t))
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < poses.length; i++)
      for (let j = i + 1; j < poses.length; j++) {
        const a = poses[i],
          b = poses[j]
        const gap = (a.scale + b.scale) * 0.55
        const dx = a.x - b.x,
          dy = a.y - b.y
        const d2 = dx * dx + dy * dy
        if (d2 >= gap * gap) continue
        const d = sqrt(d2)
        const push = ((0.38 * (gap - d)) / max(d, 0.35 * gap)) * a.opacity * b.opacity
        a.x += dx * push
        a.y += dy * push
        b.x -= dx * push
        b.y -= dy * push
      }
  }
  return poses
}
