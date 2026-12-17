import { test } from 'node:test'
import assert from 'node:assert/strict'
test('localized Strava CSV indexes only track filenames, sports and dates', async () => {
  const { indexActivities } = await import('../src/archive.ts')
  const index = indexActivities(
    'ID;Date de l’activité;Nom;Type d’activité;Nom du fichier\n4;14 janv. 2025;"a;b";Course à pied;activities/77.GPX\n5;15 janv. 2025;walk;Randonnée;activities/78.fit.gz',
  )
  assert.deepEqual(index.get('77.gpx'), { date: '14 janv. 2025', sport: 'Run' })
  assert.deepEqual(index.get('78.fit.gz'), { date: '15 janv. 2025', sport: 'Hike' })
})
test('gzip expansion stops at the actual byte limit', async () => {
  const { bounded } = await import('../src/recording.ts')
  const { gzipSync } = await import('node:zlib')
  const compressed = new Blob([gzipSync('0'.repeat(65536))])
  await assert.rejects(
    bounded(compressed.stream().pipeThrough(new DecompressionStream('gzip')), 1024),
    /too large/,
  )
})
