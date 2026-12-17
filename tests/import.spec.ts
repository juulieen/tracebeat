import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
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
  const archive = modal.getByRole('link', { name: 'demande ton archive Strava' })
  await expect(archive).toHaveAttribute(
    'href',
    'https://www.strava.com/athlete/download_my_account',
  )
  await expect(archive).toHaveAttribute('target', '_blank')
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

test('a single selection spans all pages and imports 1,000 routes from a Strava ZIP', async ({
  page,
}) => {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false })
  const csv = ['Activity Date,Activity Type,Filename']
  for (let i = 1; i <= 1002; i++) {
    const name = 'activities/' + i + '.gpx'
    await zip.add(name, new Uint8ArrayReader(Buffer.from(i === 2 ? '<gpx/>' : gpx)), { level: 0 })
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
  const rows = modal.locator('.activities button')
  await expect(rows).toHaveCount(48)
  await expect(modal.getByText('Page 1 / 21')).toBeVisible()
  await rows.first().click()
  await modal.getByRole('button', { name: 'Next' }).click()
  await expect(modal.getByText('Page 2 / 21')).toBeVisible()
  await rows.first().click()
  await expect(modal.getByRole('button', { name: 'Import (1000)' })).toBeEnabled()
  await modal.getByRole('button', { name: 'Previous' }).click()
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'false')
  await modal.getByRole('button', { name: 'Select all' }).click()
  await modal.getByRole('button', { name: 'Clear all' }).click()
  await expect(modal.getByRole('button', { name: 'Import (0)' })).toBeDisabled()
  await modal.getByRole('button', { name: 'Select all' }).click()
  await expect(modal.getByRole('button', { name: 'Import (1002)' })).toBeEnabled()
  const sport = modal.getByRole('combobox', { name: 'Sport' })
  await sport.selectOption('walk')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Hike')
  await expect(modal.getByRole('button', { name: 'Next' })).toHaveCount(0)
  await sport.selectOption('run')
  await expect(rows).toHaveCount(48)
  await modal.getByRole('button', { name: 'Import (1001)' }).click()
  await expect(page.locator('.routes + .fileinfo')).toContainText('1000 routes · Strava', {
    timeout: 30000,
  })
  await expect(page.getByText(/1 file skipped/)).toBeVisible()
  await expect(modal).toBeHidden()
  const count = page.getByRole('spinbutton', { name: 'Route count on screen' })
  await expect(count).toHaveValue('16')
  await expect(count).toHaveAttribute('max', '1000')
  const playhead = page.getByRole('slider', { name: 'Playhead' })
  await expect(playhead).toHaveAttribute('aria-valuemax', '108')
  await expect(page.locator('.strip div')).toHaveCount(48)
  const reveal = page.getByRole('switch', { name: 'Gradual reveal' })
  await reveal.check()
  await expect(playhead).toHaveAttribute('aria-valuemax', '198')
  await reveal.uncheck()
  await playhead.press('End')
  await page.getByRole('button', { name: 'Choose routes' }).click()
  const picker = page.getByRole('dialog', { name: 'Choose routes' })
  await expect(picker.locator('.choices button')).toHaveCount(48)
  await picker.locator('.choices button').first().click()
  await picker.getByRole('button', { name: 'Next' }).click()
  await picker.getByText('#49', { exact: true }).click()
  await expect(picker.getByText('998 / 1000')).toBeVisible()
  await picker.getByRole('button', { name: 'Apply' }).click()
  await expect(count).toHaveAttribute('max', '998')
  await expect(count).toHaveValue('16')
  await page.getByRole('button', { name: 'Choose routes' }).click()
  await picker.getByRole('button', { name: 'Clear all' }).click()
  await picker.locator('.choices button').first().click()
  await picker.getByRole('button', { name: 'Apply' }).click()
  await expect(playhead).toHaveAttribute('aria-valuemax', '18')
  await expect(playhead).toHaveAttribute('aria-valuenow', '0')
})

test('loose files are read progressively and cancelling restores the previous edit', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer
    File.prototype.arrayBuffer = async function () {
      if (this.name === '17.gpx')
        await new Promise<void>((resolve) =>
          window.addEventListener('resume', () => resolve(), { once: true }),
        )
      return read.call(this)
    }
  })
  await page.goto('/')
  const files = Array.from({ length: 250 }, (_, i) => ({
    name: i + 1 + '.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(gpx),
  }))
  const input = page.getByLabel('Import GPX files', { exact: true })
  const info = page.locator('.routes + .fileinfo')
  const progress = page.getByRole('progressbar', { name: 'Importing routes' })
  const video = page.getByRole('button', { name: 'Export', exact: true })
  await expect(video).toBeEnabled()
  await input.setInputFiles(files)
  await expect(progress).toHaveAttribute('value', '16')
  await expect(info).toContainText('16 routes')
  await expect(video).toBeDisabled()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.evaluate(() => window.dispatchEvent(new Event('resume')))
  await expect(info).toContainText('24 routes · Demo')
  await expect(progress).toBeHidden()
  await expect(video).toBeEnabled()
  await input.setInputFiles(files)
  await expect(progress).toHaveAttribute('value', '16')
  await expect(info).toContainText('16 routes')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('slider', { name: 'Playhead' })).not.toHaveAttribute(
    'aria-valuenow',
    '0',
  )
  await page.evaluate(() => window.dispatchEvent(new Event('resume')))
  await expect(progress).toHaveAttribute('value', '250')
  await expect(page.locator('.timecode')).toContainText('00:18.0')
  await expect(info).toContainText('16 routes')
  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(info).toContainText('250 routes')
  await expect(page.locator('.timecode')).toContainText('00:36.0')
  await expect(video).toBeEnabled()
  await expect(progress).toBeHidden()
})

test('the studio exports 117 original GPX tracks and cycles through 16 at a time', async ({
  page,
  context,
}) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/#gpx')
  const dialog = page.getByRole('dialog', { name: 'Import from Strava' })
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false })
  for (let i = 1; i <= 117; i++) {
    await zip.add('export/activities/' + i + '.gpx.gz', new Uint8ArrayReader(gzipSync(gpx)))
  }
  await dialog.getByLabel('Archive ZIP').setInputFiles({
    name: 'export.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await zip.close()),
  })
  await expect(dialog.locator('.activities button')).toHaveCount(48)
  // The studio loads its ZIP reader on demand. Once loaded, export and editing work offline.
  await context.setOffline(true)
  const batch = await download(page, 'Download GPX')
  const data = await unpack(batch.buffer)
  expect(data.size).toBe(117)
  for (const track of data.values()) expect(track).toEqual(gpx)
  await dialog.getByRole('button', { name: 'Import (117)' }).click()
  await expect(page.getByRole('switch', { name: 'Cycle through routes' })).toBeChecked()
  const count = page.getByRole('spinbutton', { name: 'Route count on screen' })
  await expect(count).toHaveValue('16')
  await expect(count).toHaveAttribute('max', '117')
  expect(errors).toEqual([])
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
