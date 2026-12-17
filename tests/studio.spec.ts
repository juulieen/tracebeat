import { checkVideo } from './check-video.ts'
import { expect, test } from '@playwright/test'
import { mkdir } from 'node:fs/promises'

test('the demo plays, seeks by beat and exports with no network uploads', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text())
  })
  const requests: string[] = []
  page.on('request', (req) => {
    if (
      req.method() !== 'GET' ||
      (!req.url().startsWith('http://127.0.0.1:4189/') && !req.url().startsWith('blob:'))
    )
      requests.push(req.url())
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Export' })).toBeEnabled()
  await expect(page.locator('.overlay')).toHaveCount(0)
  await mkdir('renders', { recursive: true })
  await page.screenshot({ path: 'renders/studio.png' })
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.locator('.counter')).not.toContainText('01 /')
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.getByRole('slider', { name: 'Playhead' }).focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.counter')).toHaveText('02 / 24')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: 'renders/mobile.png', fullPage: true })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.screenshot({ path: 'renders/laptop.png' })
  const result = page.waitForEvent('download', { timeout: 80000 })
  await page.getByRole('button', { name: 'Export' }).click()
  const file = await result
  expect(file.suggestedFilename()).toBe('tracebeat.mp4')
  await file.saveAs('renders/tracebeat.mp4')
  checkVideo('renders/tracebeat.mp4')
  expect(errors).toEqual([])
  expect(requests).toEqual([])
})

test('local GPX, audio, video, style, seek and reset work in French', async ({
  page,
}, testInfo) => {
  const { execFileSync } = await import('node:child_process')
  const clip = testInfo.outputPath('clip.mp4')
  await mkdir(testInfo.outputDir, { recursive: true })
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=180x320:r=30:d=0.6',
    '-c:v',
    'libx264',
    clip,
  ])
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  const network: string[] = []
  page.on('request', (req) => {
    if (
      req.method() !== 'GET' ||
      (!req.url().startsWith('http://127.0.0.1:4189/') && !req.url().startsWith('blob:'))
    )
      network.push(req.url())
  })
  await page.goto('/')
  await page.getByLabel('Français').click()
  const route = (name: string, xml: string) => ({
    name,
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(xml),
  })
  const tracks = page.getByLabel('Importer des GPX', { exact: true })
  const invalid = route('broken.gpx', '<gpx><trkseg><trkpt lat="0"/></trkseg></gpx>')
  await tracks.setInputFiles(invalid)
  await expect(page.getByRole('status').filter({ has: page.locator('button') })).toContainText(
    'Aucun parcours',
  )
  await expect(page.locator('.counter')).toHaveText('01 / 24')
  await page.getByRole('button', { name: 'Lecture', exact: true }).click()
  await tracks.setInputFiles([
    route('run10.gpx', '<gpx><rte><rtept lat="1" lon="2"/><rtept lat="1.02" lon="2"/></rte></gpx>'),
    route(
      'run2.gpx',
      '<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1"><g:trk><g:trkseg><g:trkpt lat="0" lon="0"/><g:trkpt lat="0" lon="0.01"/></g:trkseg></g:trk></g:gpx>',
    ),
    invalid,
  ])
  await expect(page.getByRole('status').filter({ has: page.locator('button') })).toContainText(
    '1 fichier',
  )
  await expect(page.locator('.counter')).toHaveText('01 / 02')
  await expect(page.getByRole('button', { name: 'Lecture', exact: true })).toBeVisible()
  await expect(page.locator('.strip polyline').first()).toHaveAttribute('points', '10,50 110,50')
  await page.getByLabel('Importer de la musique').setInputFiles('public/ridgeline.mp3')
  await expect(page.getByRole('status').filter({ has: page.locator('button') })).toContainText(
    'estimés',
  )
  await expect(page.getByRole('spinbutton', { name: 'BPM', exact: true })).toHaveValue('120')
  await page.getByLabel('Importer une photo ou vidéo').setInputFiles(clip)
  await expect(page.locator('.overlay')).toHaveCount(0)
  await page.getByRole('combobox').selectOption('2')
  await page.getByTitle('#d5ff47').click()
  await page.getByRole('switch').click()
  await expect(page.locator('.timecode')).toContainText('00:02.0')
  await page.getByTitle('Tracé suivant').click()
  await expect(page.locator('.counter')).toHaveText('02 / 02')
  const result = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exporter' }).click()
  await (await result).saveAs('renders/custom.mp4')
  await page.getByRole('button', { name: 'Réinitialiser' }).click()
  await expect(page.locator('.counter')).toHaveText('01 / 24')
  await expect(page.getByRole('switch')).toBeChecked()
  expect(errors).toEqual([])
  expect(network).toEqual([])
})
