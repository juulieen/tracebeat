import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boundedCache } from '../src/cache.ts'
import { compactRoute, project } from '../src/routes.ts'
import { scan, type Recording } from '../src/library.ts'

test('packed outlines retain distance, segment breaks and subpixel precision', () => {
  const route = project([
    [
      [0, 0],
      [0.2, 0],
      [0.5, 0.2],
    ],
    [
      [1, 1],
      [1.2, 1.3],
    ],
  ])
  const compact = compactRoute(route)
  assert.equal(compact.km, route.km)
  const paths = compact.paths
  assert.deepEqual(
    paths.map((path) => path.length),
    [3, 2],
  )
  for (const [i, path] of paths.entries()) {
    for (const [j, [x, y]] of path.entries()) {
      const [a, b] = route.paths[i][j]
      assert.ok(Math.hypot(x - a, y - b) * 1920 < 0.05)
    }
  }
})

test('the tile cache is lazy, reuses hits and releases the least recently shown route', () => {
  const created: number[] = [],
    released: number[] = []
  const tile = boundedCache(
    2,
    (index: number) => {
      created.push(index)
      return { index }
    },
    (t) => released.push(t.index),
  )
  assert.equal(created.length, 0)
  const first = tile(0)
  tile(999)
  assert.equal(tile(0), first)
  tile(1)
  assert.deepEqual(released, [999])
  tile(999)
  assert.deepEqual(created, [0, 999, 1, 999])
  assert.deepEqual(released, [999, 0])
})

test('a cancelled scan stops before reading any more files and reuses thumbnails', async () => {
  const controller = new AbortController()
  let reads = 0
  const entry: Recording = {
    name: 'file.gpx',
    date: '',
    sport: '',
    read: async () => {
      reads++
      throw Error('Unreadable file')
    },
  }
  const route = project([
    [
      [0, 0],
      [1, 1],
    ],
  ])
  const list = [entry, ...Array.from({ length: 16 }, () => ({ ...entry, route })), { ...entry }]
  await assert.rejects(
    scan(list, controller.signal, (done, routes) => {
      if (routes.length === 16) {
        assert.equal(done, 17)
        controller.abort()
      }
    }),
    { name: 'AbortError' },
  )
  assert.equal(reads, 1)
  assert.equal(list[0].route, null)
  assert.equal(list.at(-1)?.route, undefined)
})
