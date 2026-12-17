import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, expect, test, type Page } from '@playwright/test'
import { gzipSync } from 'node:zlib'
import {
  ZipReader,
  TextWriter,
  ZipWriter,
  Uint8ArrayWriter,
  Uint8ArrayReader,
} from '@zip.js/zip.js/index-native.js'
import { FitEncoder, FitBaseType } from 'fit-file-parser/encoder'

const gpx =
  '<gpx><trk><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="0.01"/></trkseg></trk></gpx>'
const point = (y: number) =>
  '<Trackpoint><Time>2025-03-15T12:15:05Z</Time><AltitudeMeters>725.2</AltitudeMeters><Position><LatitudeDegrees>' +
  y +
  '</LatitudeDegrees><LongitudeDegrees>2</LongitudeDegrees></Position></Trackpoint>'
const tcx =
  '<TrainingCenterDatabase><Track>' + point(0) + point(0.02) + '</Track></TrainingCenterDatabase>'
function fit() {
  const writer = new FitEncoder()
  for (const lat of [0, 0.03]) {
    writer.writeMessage(20, [
      ...[lat, -1].map((v, number) => ({
        number,
        baseType: FitBaseType.Sint32,
        size: 4,
        value: Math.round((v * 2 ** 31) / 180),
      })),
      { number: 253, baseType: FitBaseType.Uint32, size: 4, value: 1000000000 },
      { number: 2, baseType: FitBaseType.Uint16, size: 2, value: 5000 },
      { number: 78, baseType: FitBaseType.Uint32, size: 4, value: 5630 },
    ])
  }
  return writer.close()
}
async function download(page: Page, name: string) {
  const pending = page.waitForEvent('download', { timeout: 10000 })
  await page.getByRole('button', { name }).click()
  const file = await pending
  return { name: file.suggestedFilename(), buffer: await readFile(await file.path()) }
}
async function unpack(buffer: Buffer) {
  const zip = new ZipReader(new Uint8ArrayReader(buffer), { useWebWorkers: false })
  const data = new Map<string, string>()
  try {
    for await (const file of zip.getEntriesGenerator()) {
      if (!file.directory)
        data.set(file.filename, await file.getData(new TextWriter(), { checkSignature: true }))
    }
    return data
  } finally {
    await zip.close()
  }
}

test('Strava ZIP reads only filtered GPS recordings offline and keeps the previous edit on error', async ({
  page,
}) => {
  page.setDefaultTimeout(7500)
  const year = new Date().getFullYear()
  const rows = ['Activity ID,Activity Date,Activity Name,Activity Type,Filename']
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false })
  async function add(name: string, data: Uint8Array, type = 'Run', date = year) {
    await zip.add('export_999/activities/' + name, new Uint8ArrayReader(data))
    rows.push(
      rows.length +
        ',"Jan 1, ' +
        date +
        ', 10:00:00 AM","Morning, run",' +
        type +
        ',activities/' +
        name,
    )
  }
  await add('1.fit.gz', gzipSync(fit()), 'Trail Run')
  await add('2.tcx', Buffer.from(tcx))
  await add('3.gpx.gz', gzipSync(gpx))
  await add('4.gpx', Buffer.from('<gpx/>'))
  await add('5.gpx', Buffer.from(gpx), 'Ride')
  await add('6.gpx', Buffer.from(gpx), 'Run', year - 1)
  await zip.add('export_999/activities.csv', new Uint8ArrayReader(Buffer.from(rows.join('\r\n'))))
  await zip.add('export_999/photos/other.gpx', new Uint8ArrayReader(Buffer.from(gpx)))
  const buffer = Buffer.from(await zip.close())
  const requests: string[] = []
  page.on('request', (req) => {
    if (req.method() !== 'GET' || !req.url().startsWith('http://127.0.0.1:4189/'))
      requests.push(req.url())
  })
  await page.goto('/')
  await page.getByLabel('Français').click()
  const open = page.getByRole('button', { name: 'Importer depuis Strava' })
  await open.click()
  const modal = page.getByRole('dialog', { name: 'Importer depuis Strava' })
  await expect(modal.getByRole('button', { name: 'Se connecter avec Strava' })).toHaveCount(0)
  await modal.getByRole('combobox', { name: 'Année' }).selectOption(String(year))
  await modal.getByRole('combobox', { name: 'Sport', exact: true }).selectOption('run')
  await modal
    .getByLabel('Archive ZIP')
    .setInputFiles({ name: 'export.zip', mimeType: 'application/zip', buffer })
  await expect(modal.locator('.activities button')).toHaveCount(3)
  await expect(modal.getByRole('status')).toContainText('1 activité')
  await expect(modal.locator('.activities')).toContainText('1.11 km')
  await expect(modal.locator('.activities')).toContainText('2.22 km')
  const batch = await download(page, 'Télécharger les GPX')
  expect(batch.name).toBe('tracebeat-3-gpx.zip')
  const tracks = await unpack(batch.buffer)
  expect([...tracks.keys()]).toEqual(['001-3.gpx', '002-2.gpx', '003-1.gpx'])
  expect(tracks.get('001-3.gpx')).toEqual(gpx)
  expect(tracks.get('002-2.gpx')).toContain(
    'lat="0.02000000" lon="2.00000000"><ele>725.2</ele><time>2025-03-15T12:15:05.000Z</time>',
  )
  expect(tracks.get('003-1.gpx')).toContain('<ele>626</ele><time>2021-09-08T01:46:40.000Z</time>')
  expect(tracks.get('003-1.gpx')).toContain('lon="-1.000000')
  await modal.getByText('3.34 km').click()
  await modal.getByText('2.22 km').click()
  const single = await download(page, 'Télécharger les GPX')
  expect(single.name).toBe('001-3.gpx')
  expect(single.buffer.equals(Buffer.from(gpx))).toBe(true)
  await modal.getByText('2.22 km').click()
  await modal.getByRole('button', { name: 'Importer (2)' }).click()
  await expect(page.locator('.routes + .fileinfo')).toContainText('2 tracés · Strava')
  await open.click()
  await modal
    .getByLabel('Archive ZIP')
    .setInputFiles({ name: 'bad.zip', mimeType: 'application/zip', buffer: Buffer.from('bad') })
  await expect(modal.getByRole('status')).toContainText('Archive illisible')
  await page.keyboard.press('Escape')
  await expect(page.locator('.routes + .fileinfo')).toContainText('2 tracés · Strava')
  await page.getByRole('button', { name: 'Réinitialiser' }).click()
  await expect(page.locator('.routes + .fileinfo')).toContainText('24 tracés de démo')
  expect(requests).toEqual([])
})

test('can reach every batch and change filters without reopening the archive', async ({ page }) => {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false })
  const csv = ['Activity Date,Activity Type,Filename']
  for (let i = 1; i <= 121; i++) {
    const name = 'activities/' + i + '.gpx'
    await zip.add(name, new Uint8ArrayReader(Buffer.from(gpx)))
    csv.push('2025-03-15,' + (i === 1 ? 'Hike' : 'Run') + ',' + name)
  }
  await zip.add('activities.csv', new Uint8ArrayReader(Buffer.from(csv.join('\n'))))
  await page.goto('/#gpx')
  const modal = page.getByRole('dialog')
  await modal.getByLabel('Archive ZIP').setInputFiles({
    name: 'export.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await zip.close()),
  })
  await expect(modal.locator('.activities button')).toHaveCount(120)
  await modal.getByRole('button', { name: 'Next' }).click()
  await expect(modal.locator('.activities button')).toHaveCount(1)
  await expect(modal.locator('.activities')).toContainText('Hike')
  await modal.getByRole('button', { name: 'Previous' }).click()
  await expect(modal.locator('.activities button')).toHaveCount(120)
  await modal.getByRole('combobox', { name: 'Sport' }).selectOption('walk')
  await expect(modal.locator('.activities button')).toHaveCount(1)
  await expect(modal.getByRole('button', { name: 'Next' })).toHaveCount(0)
})

test('unpacked extension opens offline and saves 117 original GPX tracks without site access', async () => {
  const path = resolve('dist-extension')
  const manifest = JSON.parse(await readFile(resolve(path, 'manifest.json'), 'utf8'))
  for (const key of ['permissions', 'host_permissions', 'content_scripts'])
    expect(manifest[key]).toBeUndefined()
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    locale: 'fr-FR',
    acceptDownloads: true,
    args: ['--disable-extensions-except=' + path, '--load-extension=' + path],
  })
  try {
    const worker =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent('serviceworker', { timeout: 10000 }))
    const requests: string[] = []
    context.on('request', (req) => {
      if (/^https?:/.test(req.url())) requests.push(req.url())
    })
    await context.setOffline(true)
    const tab = context.waitForEvent('page', { timeout: 10000 })
    await worker.evaluate('openStudio()')
    const page = await tab
    page.setDefaultTimeout(10000)
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    await page.waitForURL('chrome-extension://*/index.html#gpx')
    const dialog = page.getByRole('dialog', { name: 'Importer depuis Strava' })
    const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false })
    for (let i = 1; i <= 117; i++) {
      await zip.add('export/activities/' + i + '.gpx.gz', new Uint8ArrayReader(gzipSync(gpx)))
    }
    await dialog.getByLabel('Archive ZIP').setInputFiles({
      name: 'export.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(await zip.close()),
    })
    await expect(dialog.locator('.activities button')).toHaveCount(117)
    const batch = await download(page, 'Télécharger les GPX')
    const data = await unpack(batch.buffer)
    expect(data.size).toBe(117)
    for (const track of data.values()) expect(track).toEqual(gpx)
    await dialog.getByRole('button', { name: 'Importer (117)' }).click()
    await expect(page.getByRole('switch', { name: 'Faire défiler les tracés' })).toBeChecked()
    await expect(page.getByRole('spinbutton').last()).toHaveValue('16')
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await context.close()
  }
})

test('loose TCX converts all recorded points and preserves GPS gaps', async ({ page }) => {
  const fixtures =
    '<TrainingCenterDatabase><Track>' +
    point(0) +
    point(0.000001) +
    point(0.01) +
    '<Trackpoint/>' +
    point(1) +
    point(1.02) +
    '</Track></TrainingCenterDatabase>'
  await page.goto('/#gpx')
  const dialog = page.getByRole('dialog')
  await dialog
    .getByLabel('Archive ZIP')
    .setInputFiles({ name: 'run.tcx.gz', mimeType: 'application/gzip', buffer: gzipSync(fixtures) })
  await expect(dialog.locator('.activities button')).toHaveCount(1)
  await expect(dialog.getByRole('combobox')).toHaveCount(0)
  const { buffer, name } = await download(page, 'Download GPX')
  expect(name).toBe('001-run.gpx')
  const xml = buffer.toString()
  expect(xml.match(/<trkseg>/g)).toHaveLength(2)
  expect(xml.match(/<trkpt /g)).toHaveLength(5)
  await dialog.getByRole('button', { name: 'Back' }).click()
  await dialog
    .getByLabel('Archive ZIP')
    .setInputFiles({ name, mimeType: 'application/gpx+xml', buffer })
  await expect(dialog.locator('.activities')).toContainText('3.34 km')
})
