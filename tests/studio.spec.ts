import { checkVideo } from './check-video.ts'
import { expect, test, type Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'

const cairnStarts = [0, 1.89, 3.89, 5.89, 9.89, 11.89, 13.89, 15.89]
const monkeysStarts = [
  0, 1.18, 1.92, 2.68, 3.42, 4.57, 6.44, 7.2, 7.95, 8.69, 11.32, 12.41, 13.19, 13.91, 14.69, 15.62,
  17.3,
]

test('the demo plays, seeks by figure and exports with no network uploads', async ({ page }) => {
  await checkDemo(page, 'Cairn')
})

test('the alternate score keeps its repeated figures and its music credit on export', async ({
  page,
}) => {
  await checkDemo(page, 'Monkeys Spinning Monkeys')
})

async function skyMask(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  return page.locator('canvas').evaluate((c: HTMLCanvasElement) => {
    const pixels = c.getContext('2d')!.getImageData(0, 0, 720, 720).data
    const bins = Array(144).fill(0)
    for (let j = 0; j < 720 * 720; j++) {
      if (pixels[4 * j] > pixels[4 * j + 2] + 45 && pixels[4 * j] > 95)
        bins[Math.floor(j / 43200) * 12 + Math.floor((j % 720) / 60)]++
    }
    return bins
  })
}

test('gradual reveal starts with one route and matches the exported video at each cut', async ({
  page,
}) => {
  await page.goto('/')
  const toggle = page.getByRole('switch', { name: 'Gradual reveal' })
  const cycle = page.getByRole('switch', { name: 'Cycle through routes' })
  const playhead = page.getByRole('slider', { name: 'Playhead' })
  await expect(toggle).not.toBeChecked()
  await expect(page.getByRole('button', { name: 'Export' })).toBeEnabled()
  const original = await skyMask(page)
  await toggle.check()
  const solo = await skyMask(page)
  expect(solo).not.toEqual(original)
  await expect(cycle).not.toBeChecked()
  const limit = page.getByRole('spinbutton', { name: 'Maximum route count on screen' })
  await limit.fill('8')
  await limit.press('Enter')
  await expect(page.locator('.reveal-routes')).toContainText('1 → 8')
  expect(await skyMask(page)).toEqual(solo)
  await limit.fill('16')
  await limit.press('Enter')
  await cycle.check()
  const transitions = page.getByRole('slider', { name: 'Reveal transitions' })
  await expect(transitions).toHaveValue('7')
  await transitions.press('ArrowLeft')
  await transitions.press('ArrowLeft')
  await expect(page.locator('#reveal-preview')).toContainText('1 → 2 → 3 → 7 → 11 → 16')
  await page.getByRole('switch', { name: 'Solo intro' }).check()
  await expect(page.locator('#reveal-preview')).toContainText('1 → 8 → 10 → 12 → 14 → 16')
  const recurring = page.getByRole('switch', { name: 'Recurring sounds' })
  await expect(recurring).not.toBeChecked()
  await expect(page.locator('.wave .recurring')).toHaveCount(0)
  await playhead.press('ArrowRight')
  const originalStar = await skyMask(page)
  await recurring.check()
  await expect(page.locator('.wave .recurring')).toHaveCount(7)
  expect(await skyMask(page)).not.toEqual(originalStar)
  await recurring.uncheck()
  expect(await skyMask(page)).toEqual(originalStar)
  await recurring.check()
  await playhead.press('Home')
  const snapshots = []
  for (const time of cairnStarts) {
    if (time) await playhead.press('ArrowRight')
    const actual = Number(await playhead.getAttribute('aria-valuenow'))
    expect(Math.abs(actual - time)).toBeLessThan(0.035)
    snapshots.push({ time: actual, mask: await skyMask(page) })
  }
  await playhead.press('Home')
  expect(await skyMask(page)).toEqual(solo)
  const result = page.waitForEvent('download', { timeout: 155000 })
  await page.getByRole('button', { name: 'Export' }).click()
  const path = 'renders/progressive.mp4'
  await (await result).saveAs(path)
  checkVideo(path, snapshots, false)
  await toggle.uncheck()
  await recurring.uncheck()
  expect(await skyMask(page)).toEqual(original)
  await expect(transitions).toBeHidden()
  await expect(cycle).toBeChecked()
})

test('a passage suggestion waits for a click, plays the edit and restores the original', async ({
  page,
}, testInfo) => {
  const { execFileSync } = await import('node:child_process')
  await mkdir(testInfo.outputDir, { recursive: true })
  const path = testInfo.outputPath('late.wav')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-i',
    'public/cairn.mp3',
    '-af',
    'adelay=21000:all=1',
    '-ar',
    '24000',
    '-ac',
    '1',
    path,
  ])
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeEnabled()
  await page.getByLabel('Import music', { exact: true }).setInputFiles(path)
  const start = page.getByRole('spinbutton', { name: 'Audio start (s)' })
  const tryPassage = page.getByRole('button', { name: 'Try passage' })
  const pause = page.getByRole('button', { name: 'Pause', exact: true })
  const cuts = () =>
    page.locator('.strip div').evaluateAll((nodes) => nodes.map((el) => el.getAttribute('title')))
  await expect(tryPassage).toBeVisible({ timeout: 30000 })
  await expect(start).toHaveValue('0')
  await expect(pause).toBeHidden()
  await expect(page.locator('.music-advice')).toContainText('Almost silent')
  const original = await cuts()
  await tryPassage.click()
  await pause.click()
  expect(Number(await start.inputValue())).toBeGreaterThan(15)
  expect(Number(await start.inputValue())).toBeLessThanOrEqual(21.01)
  await expect(page.getByRole('button', { name: 'Auto', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('slider', { name: 'Playhead' })).toHaveAttribute(
    'aria-valuemax',
    '18',
  )
  await expect(page.locator('.music-advice')).toBeHidden()
  expect(await cuts()).not.toEqual(original)
  await page.getByLabel('Français').click()
  await page.getByRole('button', { name: 'Revenir à 0:00' }).click()
  await pause.click()
  await page.getByLabel('English').click()
  await expect(start).toHaveValue('0')
  expect(await cuts()).toEqual(original)
  await expect(tryPassage).toBeVisible()
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(tryPassage).toBeHidden()
})

test('compare passages in place, pause the selection and return to the original trim', async ({
  page,
}, testInfo) => {
  const { execFileSync } = await import('node:child_process')
  await mkdir(testInfo.outputDir, { recursive: true })
  const path = testInfo.outputPath('medley.wav')
  // Separate three rhythmic sections with silence so each can fill an edit.
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-i',
    'public/cairn.mp3',
    '-i',
    'public/ridgeline.mp3',
    '-filter_complex',
    '[0:a]apad=pad_dur=10[a];[1:a]apad=pad_dur=10[b];[1:a]asetrate=42000[c];' +
      '[a][b][c]concat=n=3:v=0:a=1,adelay=22000:all=1',
    '-ar',
    '24000',
    '-ac',
    '1',
    path,
  ])
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeEnabled()
  await page.getByLabel('Import music', { exact: true }).setInputFiles(path)
  const start = page.getByRole('spinbutton', { name: 'Audio start (s)' })
  await start.fill('1.25')
  await start.press('Enter')
  const panel = page.getByRole('group', { name: 'Suggested passages' })
  const choices = panel.locator('.passage-choice')
  const selected = panel.locator('[aria-current=true]')
  const times = () => choices.locator('strong').allTextContents()
  const pause = page.getByRole('button', { name: 'Pause', exact: true })
  await expect(panel).toBeVisible({ timeout: 30000 })
  await expect(choices).toHaveCount(3)
  await expect(choices.first()).toContainText('Recommended')
  await expect(start).toHaveValue('1.25')
  await expect(selected).toHaveCount(0)
  const order = await times()
  const offsets = []
  for (const index of [0, 2, 1, 0]) {
    await choices.nth(index).click()
    await expect(pause).toBeVisible()
    await expect(selected).toHaveCount(1)
    await expect(selected).toContainText(order[index])
    await expect(selected).toContainText('Selected')
    await expect(page.getByRole('button', { name: 'Back to 0:01.25' })).toBeVisible()
    offsets.push(await start.inputValue())
    expect(await times()).toEqual(order)
  }
  expect(new Set(offsets).size).toBe(3)
  expect(offsets[0]).toBe(offsets[3])
  await selected.click()
  await expect(pause).toBeHidden()
  await selected.click()
  await expect(pause).toBeVisible()
  await page.getByRole('button', { name: 'Back to 0:01.25' }).click()
  await expect(start).toHaveValue('1.25')
  await expect(selected).toHaveCount(0)
  expect(await times()).toEqual(order)
  await page.getByLabel('Import music', { exact: true }).setInputFiles('public/ridgeline.mp3')
  await expect(panel).toBeHidden()
})

test('drag, click or nudge the passage on the waveform, then return to the original start', async ({
  page,
}, testInfo) => {
  const { execFileSync } = await import('node:child_process')
  await mkdir(testInfo.outputDir, { recursive: true })
  const path = testInfo.outputPath('long.wav')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-i',
    'public/ridgeline.mp3',
    '-filter_complex',
    '[0:a]apad=pad_dur=2[a];[a][0:a]concat=n=2:v=0:a=1,adelay=4000:all=1',
    '-ar',
    '24000',
    '-ac',
    '1',
    path,
  ])
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeEnabled()
  await page.getByLabel('Import music', { exact: true }).setInputFiles(path)
  const wave = page.getByRole('slider', { name: 'Music passage' })
  const start = page.getByRole('spinbutton', { name: 'Audio start (s)' })
  const playhead = page.getByRole('slider', { name: 'Playhead' })
  const pause = page.getByRole('button', { name: 'Pause', exact: true })
  const back = page.getByRole('button', { name: 'Back to 0:00' })
  const value = async () => Number(await start.inputValue())
  await expect(wave).toBeVisible({ timeout: 30000 })
  await expect(wave).toHaveAttribute('aria-valuetext', '0:00 – 0:18')
  const total = Number(await wave.getAttribute('aria-valuemax')) + 18
  expect(total).toBeGreaterThan(40)
  const box = (await wave.boundingBox())!
  const y = box.y + box.height / 2
  const x = (seconds: number) => box.x + (box.width * seconds) / total

  // Grab the middle of the window and drop it 15 seconds later.
  await page.mouse.move(x(9), y)
  await page.mouse.down()
  for (let i = 1; i <= 5; i++) await page.mouse.move(x(9 + 3 * i), y)
  await expect(page.locator('.passage-current')).toContainText('Release to hear')
  await expect(start).toHaveValue('0')
  await page.mouse.up()
  await expect(pause).toBeVisible()
  expect(Math.abs((await value()) - 15)).toBeLessThan(0.5)
  await expect(back).toBeVisible()
  await expect(page.locator('.passage-current')).toContainText('accents')

  // A click on the window toggles playback without moving it.
  const dropped = await value()
  await page.mouse.click(x(dropped + 9), y)
  await expect(pause).toBeHidden()
  expect(await value()).toBe(dropped)

  // Arrows nudge the start without stepping through figures.
  await page.mouse.click(x(dropped + 9), y)
  await pause.click()
  await playhead.press('Home')
  await wave.focus()
  for (let i = 0; i < 3; i++) await wave.press('ArrowRight')
  await expect(wave).toHaveAttribute(
    'aria-valuenow',
    String(Math.round((dropped + 0.3) * 100) / 100),
  )
  await expect(playhead).toHaveAttribute('aria-valuenow', '0')
  await expect(start).toHaveValue(String(Math.round((dropped + 0.3) * 100) / 100))
  await expect(pause).toBeVisible()

  // Outside the window, the excerpt starts where you click and stops at the end.
  await page.mouse.click(box.x + box.width - 2, y)
  await expect(start).toHaveValue((await wave.getAttribute('aria-valuemax'))!)
  await page.mouse.click(x(2), y)
  expect(Math.abs((await value()) - 2)).toBeLessThan(0.5)

  await back.click()
  await expect(start).toHaveValue('0')
  await expect(back).toBeHidden()
  await wave.focus()
  await wave.press('End')
  await wave.press('Home')
  await page.waitForTimeout(700)
  await expect(start).toHaveValue('0')
  await expect(back).toBeHidden()
})

test('a quiet upload offers demos and a way back to the same excerpt', async ({
  page,
}, testInfo) => {
  const { execFileSync } = await import('node:child_process')
  await mkdir(testInfo.outputDir, { recursive: true })
  const path = testInfo.outputPath('quiet.wav')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=12000:cl=mono:d=24',
    path,
  ])
  await page.goto('/')
  const advice = page.locator('.music-advice')
  const tile = page.locator('.song + .fileinfo')
  await expect(tile).toContainText('Cairn')
  await expect(advice).toBeHidden()
  await page.getByLabel('Import music', { exact: true }).setInputFiles(path)
  await expect(advice).toContainText('Almost silent')
  await expect(page.locator('.passage-status')).toContainText('No other suitable passage found.')
  await expect(page.getByRole('switch', { name: 'Recurring sounds' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Export' })).toBeEnabled()
  const start = page.getByRole('spinbutton', { name: 'Audio start (s)' })
  await start.fill('3')
  await start.press('Enter')
  await page.getByRole('button', { name: 'Manual', exact: true }).click()
  await expect(advice).toBeHidden()
  await page.getByRole('button', { name: 'Auto', exact: true }).click()
  await expect(advice).toContainText('Spaced bass hits')
  await advice.getByRole('button', { name: 'Cairn' }).click()
  await expect(tile).toContainText('Cairn')
  await expect(advice).toBeHidden()
  await page.getByRole('button', { name: 'Ridgeline', exact: true }).click()
  await expect(tile).toContainText('Ridgeline')
  await page.getByLabel('Français').click()
  const back = page.getByRole('button', { name: 'Revenir à mon extrait' })
  await back.click()
  await expect(tile).toContainText('quiet.wav')
  await expect(page.getByRole('spinbutton', { name: 'Début du son (s)' })).toHaveValue('3')
  await expect(advice).toContainText('Extrait presque silencieux')
  await expect(back).toBeHidden()
  await advice.getByRole('button', { name: 'Ridgeline' }).click()
  await expect(back).toBeVisible()
  await page.getByRole('button', { name: 'Réinitialiser' }).click()
  await expect(back).toBeHidden()
  await expect(tile).toContainText('Cairn')
})

test('the first group can open the edit or arrive after a single solo pose', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('switch', { name: 'Gradual reveal' }).check()
  const solo = page.getByRole('switch', { name: 'Solo intro' })
  const start = page.getByRole('slider', { name: 'Starting routes' })
  const group = page.getByRole('slider', { name: 'Routes after solo' })
  const transitions = page.getByRole('slider', { name: 'Reveal transitions' })
  const preview = page.locator('#reveal-preview')
  const head = page.getByRole('slider', { name: 'Playhead' })
  await expect(start).toHaveValue('1')
  const one = await skyMask(page)
  await start.fill('8')
  await expect(page.locator('.reveal-routes')).toContainText('8 → 16')
  const eight = await skyMask(page)
  expect(eight).not.toEqual(one)
  await transitions.press('Home')
  await expect(preview).toContainText('8 → 16')
  await solo.check()
  await expect(group).toHaveValue('8')
  await expect(preview).toContainText('1 → 8 → 16')
  expect(await skyMask(page)).toEqual(one)
  await head.press('ArrowRight')
  const star = await skyMask(page)
  await group.fill('12')
  await expect(preview).toContainText('1 → 12 → 16')
  expect(await skyMask(page)).not.toEqual(star)
  await expect(head).toHaveAttribute('aria-valuenow', '1.89')
  const cap = page.getByRole('spinbutton', { name: 'Maximum route count on screen' })
  await cap.fill('6')
  await cap.press('Enter')
  await expect(group).toHaveValue('6')
  await expect(preview).toContainText('1 → 6')
  await expect(transitions).toBeHidden()
  await cap.fill('16')
  await cap.press('Enter')
  await expect(group).toHaveValue('12')
  await group.fill('8')
  expect(await skyMask(page)).toEqual(star)
  await head.press('Home')
  await page.getByLabel('Français').click()
  await expect(page.getByRole('slider', { name: 'Tracés après le solo' })).toHaveValue('8')
  await page.getByRole('switch', { name: 'Intro en solo' }).uncheck()
  await expect(page.getByRole('slider', { name: 'Tracés au départ' })).toHaveValue('8')
  expect(await skyMask(page)).toEqual(eight)
})

test('reveal length follows the route cap and the available cuts without changing the song', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Monkeys Spinning Monkeys', exact: true }).click()
  const shots = page.locator('.strip div')
  await expect(shots).toHaveCount(monkeysStarts.length)
  const before = await shots.evaluateAll((nodes) => nodes.map((el) => el.getAttribute('title')))
  const toggle = page.getByRole('switch', { name: 'Gradual reveal' })
  const slider = page.getByRole('slider', { name: 'Reveal transitions' })
  const reset = page.getByRole('button', { name: 'Automatic reveal transitions' })
  await toggle.check()
  await expect(slider).toHaveAttribute('max', '15')
  await expect(slider).toHaveValue('15')
  await expect(reset).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#reveal-preview')).toContainText('1 → 2 → 3 → 4 → … → 16')
  const head = page.getByRole('slider', { name: 'Playhead' })
  await head.press('ArrowRight')
  await head.press('ArrowRight')
  const trio = await skyMask(page)
  await slider.press('Home')
  await expect(slider).toHaveValue('1')
  await expect(page.locator('#reveal-preview')).toContainText('1 → 16')
  expect(await skyMask(page)).not.toEqual(trio)
  await slider.fill('5')
  await expect(reset).toHaveAttribute('aria-pressed', 'false')
  expect(await skyMask(page)).toEqual(trio)
  const count = page.getByRole('spinbutton', { name: 'Maximum route count on screen' })
  await count.fill('4')
  await count.press('Enter')
  await expect(slider).toHaveValue('3')
  await count.fill('2')
  await count.press('Enter')
  await expect(slider).toBeHidden()
  await count.fill('16')
  await count.press('Enter')
  await expect(slider).toHaveValue('5')
  await reset.click()
  await expect(slider).toHaveValue('15')
  await expect(head).toHaveAttribute('aria-valuenow', '1.92')
  expect(await shots.evaluateAll((nodes) => nodes.map((el) => el.getAttribute('title')))).toEqual(
    before,
  )
  await page.getByLabel('Français').click()
  await expect(page.getByRole('slider', { name: 'Transitions d’apparition' })).toHaveValue('15')
  await page.getByRole('switch', { name: 'Apparition progressive' }).uncheck()
  await expect(page.locator('.reveal-settings')).toBeHidden()
})

async function checkDemo(page: Page, track: 'Cairn' | 'Monkeys Spinning Monkeys') {
  const classic = track === 'Monkeys Spinning Monkeys'
  const starts = classic ? monkeysStarts : cairnStarts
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
  if (classic) await page.getByRole('button', { name: track, exact: true }).click()
  await expect(page.locator('.song + .fileinfo')).toContainText(track)
  await mkdir('renders', { recursive: true })
  if (!classic) await page.screenshot({ path: 'renders/studio.png' })
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.locator('.counter')).toContainText('Star', { timeout: 10000 })
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.getByRole('slider', { name: 'Playhead' }).focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.counter')).toContainText('Star')
  const snapshots = []
  await expect(page.locator('.strip div')).toHaveCount(starts.length)
  const figures = await page.locator('.strip div span').allTextContents()
  if (classic) {
    expect(figures.slice(0, 5)).toEqual(['Eye', 'Star', 'Eye', 'Star', 'Eye'])
    expect(figures.slice(6, 10)).toEqual(['Grid', 'Spiral', 'Grid', 'Spiral'])
    expect(figures.slice(11, 15)).toEqual(['Wings', 'Heart', 'Wings', 'Heart'])
  } else {
    expect(figures).toEqual(['Drift', 'Star', 'Grid', 'Spiral', 'Burst', 'Clock', 'Wings', 'Heart'])
  }
  for (let i = 1; i < starts.length; i++) {
    if (i > 1) await page.keyboard.press('ArrowRight')
    const time = Number(
      await page.getByRole('slider', { name: 'Playhead' }).getAttribute('aria-valuenow'),
    )
    expect(Math.abs(time - starts[i])).toBeLessThan(0.035)
    const mask = await skyMask(page)
    snapshots.push({ time, mask })
  }
  if (!classic) {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: 'renders/mobile.png', fullPage: true })
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.screenshot({ path: 'renders/laptop.png' })
  }
  const result = page.waitForEvent('download', { timeout: 155000 })
  await page.getByRole('button', { name: 'Export' }).click()
  const file = await result
  expect(file.suggestedFilename()).toBe('tracebeat.mp4')
  const path = classic ? 'renders/monkeys.mp4' : 'renders/tracebeat.mp4'
  await file.saveAs(path)
  checkVideo(path, snapshots, classic)
  expect(errors).toEqual([])
  expect(requests).toEqual([])
}

test('intensity redraws a paused accent without moving the playhead or editing the sequence', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Export' })).toBeEnabled()
  const slider = page.getByRole('slider', { name: 'Intensity' })
  await expect(slider).toHaveValue('75')
  const timeline = page.getByRole('slider', { name: 'Playhead' })
  const box = (await timeline.boundingBox())!
  await page.mouse.click(box.x + box.width * ((cairnStarts[4] + 0.07) / 18), box.y + 10)
  const time = await timeline.getAttribute('aria-valuenow')
  const cuts = () =>
    page.locator('.strip div').evaluateAll((nodes) => nodes.map((el) => el.getAttribute('title')))
  const sequence = await cuts()
  const sky = () => page.locator('canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL())
  await slider.press('Home')
  await expect(slider).toHaveValue('0')
  const soft = await sky()
  await slider.press('End')
  await expect(slider).toHaveValue('100')
  await expect.poll(async () => (await sky()) !== soft).toBe(true)
  await slider.press('Home')
  await expect.poll(async () => (await sky()) === soft).toBe(true)
  await expect(timeline).toHaveAttribute('aria-valuenow', time!)
  await expect(page.getByRole('button', { name: 'Auto', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(await cuts()).toEqual(sequence)
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(slider).toHaveValue('75')
})

test('switch demo music without losing route choices or manual cuts', async ({ page }) => {
  await page.goto('/')
  const music = page.locator('.song + .fileinfo')
  const credit = page.getByRole('button', { name: 'Copy music credit' })
  await expect(music).toContainText('Cairn')
  await expect(credit).toHaveCount(0)
  await page.getByRole('button', { name: 'Monkeys Spinning Monkeys', exact: true }).click()
  await expect(music).toContainText('Monkeys Spinning Monkeys')
  await expect(music).toContainText('Kevin MacLeod')
  await expect(page.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by/4.0/',
  )
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await credit.click()
  await expect(credit).toHaveText('Copied')
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('Kevin MacLeod')
  expect(text).toContain('USUAN1400011')
  expect(text).toContain('https://creativecommons.org/licenses/by/4.0/')
  const count = page.getByRole('spinbutton', { name: 'Route count' })
  await count.fill('9')
  await count.press('Enter')
  const manual = page.getByRole('button', { name: 'Manual', exact: true })
  await manual.click()
  const cuts = () =>
    page.locator('.strip div').evaluateAll((nodes) => nodes.map((el) => el.getAttribute('title')))
  const locked = await cuts()
  await page.getByRole('button', { name: 'Ridgeline', exact: true }).click()
  await expect(music).toContainText('Ridgeline')
  await expect(credit).toHaveCount(0)
  await expect(count).toHaveValue('9')
  await expect(manual).toHaveAttribute('aria-pressed', 'true')
  expect(await cuts()).toEqual(locked)
  await page.getByRole('button', { name: 'Sync cuts', exact: true }).click()
  expect(await cuts()).not.toEqual(locked)
  expect((await cuts()).map((t) => t?.split(' · ')[0])).toEqual(
    locked.map((t) => t?.split(' · ')[0]),
  )
  await page.getByRole('button', { name: 'Monkeys Spinning Monkeys', exact: true }).click()
  await expect(credit).toBeVisible()
  await expect(count).toHaveValue('9')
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
  await expect(page.locator('.routes + .fileinfo')).toContainText('24 tracés')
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
  await expect(page.locator('.routes + .fileinfo')).toContainText('2 tracés')
  const count = page.getByRole('spinbutton', { name: 'Nombre de tracés' })
  await expect(count).toHaveValue('2')
  await expect(count).toHaveAttribute('max', '2')
  await expect(page.getByRole('button', { name: 'Lecture', exact: true })).toBeVisible()
  await expect(page.locator('.routes polyline').first()).toHaveAttribute('points', '10,50 110,50')
  await page.getByLabel('Importer de la musique').setInputFiles('public/ridgeline.mp3')
  await expect(page.locator('.song + .fileinfo')).toContainText('ridgeline.mp3')
  await expect(page.getByLabel('Copier le crédit musical')).toHaveCount(0)
  const automatic = page.getByRole('button', { name: 'Auto', exact: true })
  await expect(automatic).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.wave i').first()).toBeVisible()
  await page.getByLabel('Importer une photo ou vidéo').setInputFiles(clip)
  await expect(page.locator('.overlay')).toHaveCount(0)
  await page.getByRole('combobox').selectOption('eye')
  await page.getByTitle('#d5ff47').click()
  await page.getByRole('switch', { name: 'Distance (km)' }).click()
  await expect(page.locator('.timecode')).toContainText('00:18.0')
  await page.getByTitle('Figure suivante').click()
  await expect(page.locator('.counter')).toContainText('Éclat')
  const scrubber = page.locator('.scrubber')
  const box = (await scrubber.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.1, box.y + 10)
  await page.keyboard.press('m')
  await expect(page.getByRole('button', { name: 'Manuel', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('slider', { name: 'Position de lecture' }).focus()
  await page.keyboard.press('Home')
  const seconds = page.getByRole('spinbutton', { name: 'Durée de la figure' })
  expect(Number(await seconds.inputValue())).toBeCloseTo(1.8, 1)
  await page.getByTitle('Ajouter une figure').click()
  await expect(page.locator('.counter')).toContainText('Cœur')
  await expect(page.locator('.strip div')).toHaveCount(11)
  for (let i = 0; i < 9; i++) await page.getByTitle('Supprimer la figure').click()
  await expect(page.locator('.strip div')).toHaveCount(2)
  await seconds.fill('1.4')
  await seconds.press('Enter')
  await expect(seconds).toHaveValue('1.4')
  const result = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exporter' }).click()
  await (await result).saveAs('renders/custom.mp4')
  expect(
    execFileSync('ffprobe', ['-v', 'error', '-show_format', 'renders/custom.mp4'], {
      encoding: 'utf8',
    }),
  ).not.toContain('Kevin MacLeod')
  await page.getByRole('button', { name: 'Réinitialiser' }).click()
  await expect(page.locator('.song + .fileinfo')).toContainText('Cairn')
  await expect(page.getByLabel('Copier le crédit musical')).toHaveCount(0)
  await expect(page.locator('.routes + .fileinfo')).toContainText('24 tracés')
  await expect(count).toHaveValue('16')
  await expect(automatic).toHaveAttribute('aria-pressed', 'true')
  expect(errors).toEqual([])
  expect(network).toEqual([])
})

test('choose the exact count or hand-pick routes without changing playback time', async ({
  page,
}) => {
  await page.goto('/')
  const number = page.getByRole('spinbutton', { name: 'Route count' })
  const slider = page.getByRole('slider', { name: 'Route count' })
  const playhead = page.getByRole('slider', { name: 'Playhead' })
  const choose = page.getByRole('button', { name: 'Choose routes' })
  const picker = page.getByRole('dialog', { name: 'Choose routes' })
  await expect(number).toHaveValue('16')
  await expect(page.locator('.overlay')).toHaveCount(0)
  await page.getByTitle('Next figure').click()
  const time = await playhead.getAttribute('aria-valuenow')
  await slider.press('Home')
  await expect(number).toHaveValue('1')
  await slider.press('End')
  await expect(number).toHaveValue('24')
  await number.fill('7')
  await number.press('Enter')
  await expect(slider).toHaveValue('7')
  await page.setViewportSize({ width: 390, height: 844 })
  await choose.click()
  await expect(picker.locator('[aria-pressed=true]')).toHaveCount(7)
  await picker.getByText('Select all').click()
  await picker.getByText('Clear all').click()
  await expect(picker.getByText('Apply')).toBeDisabled()
  await picker.getByText('30.01 km').click()
  await picker.getByText('4.87 km').click()
  await picker.getByText('Apply').click()
  await expect(number).toHaveValue('2')
  await slider.press('ArrowLeft')
  await slider.press('ArrowRight')
  await choose.click()
  await expect(picker.locator('[aria-pressed=true]')).toHaveCount(2)
  await expect(picker.getByText('30.01 km')).toHaveAttribute('aria-pressed', 'true')
  await expect(picker.getByText('4.87 km')).toHaveAttribute('aria-pressed', 'true')
  await picker.getByText('Select all').click()
  await page.keyboard.press('Escape')
  await expect(picker).toBeHidden()
  await expect(slider).toHaveValue('2')
  await expect(playhead).toHaveAttribute('aria-valuenow', time!)
})

test('cycling keeps the on-screen count separate from the chosen pool', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.overlay')).toHaveCount(0)
  const toggle = page.getByRole('switch', { name: 'Cycle through routes' })
  const count = page.getByRole('spinbutton', { name: 'Route count' })
  const picker = page.getByRole('dialog', { name: 'Choose routes' })
  const choose = page.getByRole('button', { name: 'Choose routes' })
  const playhead = page.getByRole('slider', { name: 'Playhead' })
  const image = () =>
    page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await playhead.press('End')
  const fixed = await image()
  await toggle.check()
  await expect(count).toHaveValue('16')
  await expect(count).toHaveAttribute('max', '24')
  await expect.poll(async () => (await image()) !== fixed).toBe(true)
  await choose.click()
  await expect(picker.locator('[aria-pressed=true]')).toHaveCount(24)
  await picker.getByText('30.01 km').click()
  await picker.getByText('Apply').click()
  await expect(count).toHaveValue('16')
  await expect(count).toHaveAttribute('max', '23')
  await toggle.uncheck()
  await expect.poll(async () => (await image()) === fixed).toBe(true)
  await toggle.check()
  await expect(count).toHaveAttribute('max', '23')
  await choose.click()
  await picker.getByText('Clear all').click()
  await picker.getByText('4.87 km').click()
  await picker.getByText('Apply').click()
  await expect(count).toHaveValue('1')
  await expect(count).toBeDisabled()
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(toggle).not.toBeChecked()
  await expect(count).toHaveValue('16')
})

test('Auto recomposes for the excerpt while a manual edit survives auditioning another song', async ({
  page,
}) => {
  await page.goto('/')
  const shapes = page.locator('.strip div')
  const auto = page.getByRole('button', { name: 'Auto', exact: true })
  const manual = page.getByRole('button', { name: 'Manual', exact: true })
  const first = page.getByRole('combobox', { name: 'Figure' })
  await expect(auto).toHaveAttribute('aria-pressed', 'true')
  await expect(shapes).toHaveCount(cairnStarts.length)
  await expect(first).toHaveValue('drift')
  await page.getByRole('button', { name: 'Ridgeline', exact: true }).click()
  await expect(shapes).toHaveCount(10)
  await expect(first).toHaveValue('spiral')
  await first.selectOption('wings')
  await expect(manual).toHaveAttribute('aria-pressed', 'true')
  const before = await shapes.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('title')))
  await auto.click()
  await page.getByRole('button', { name: 'Monkeys Spinning Monkeys', exact: true }).click()
  await expect(shapes).toHaveCount(monkeysStarts.length)
  await manual.click()
  expect(await shapes.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('title')))).toEqual(
    before,
  )
  await auto.click()
  await page.getByLabel('Import music').setInputFiles('public/ridgeline.mp3')
  const start = page.getByRole('spinbutton', { name: 'Audio start (s)' })
  await start.fill('3')
  await start.press('Enter')
  await expect(auto).toHaveAttribute('aria-pressed', 'true')
  await expect(shapes.first()).not.toHaveAttribute('title', before[0]!.replace('Wings', 'Spiral'))
  await expect(page.locator('.timecode')).toContainText('00:18.0')
})

test('auto duration retimes both playback and the timeline without changing manual cuts', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      document.documentElement.dataset.playingLength = String(this.buffer?.duration)
      return start.apply(this, args)
    }
  })
  await page.goto('/')
  const cycling = page.getByRole('switch', { name: 'Cycle through routes' })
  const length = page.getByRole('switch', { name: 'Auto duration' })
  const count = page.getByRole('spinbutton', { name: 'Route count' })
  const playhead = page.getByRole('slider', { name: 'Playhead' })
  const seconds = (n: number) => expect(playhead).toHaveAttribute('aria-valuemax', String(n))
  const sound = (n: number) =>
    expect(page.locator('html')).toHaveAttribute('data-playing-length', String(n))
  const setCount = async (n: number) => {
    await count.fill(String(n))
    await count.press('Enter')
  }
  await cycling.check()
  await expect(length).toBeChecked()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await sound(18)
  await setCount(1)
  await seconds(36)
  await sound(36)
  await expect(page.locator('.duration-setting')).toContainText('0:36')
  const shots = await page
    .locator('.strip div')
    .evaluateAll((nodes) => nodes.map((el) => el.getAttribute('title')))
  expect(shots.slice(8)).toEqual(shots.slice(0, 8))
  await length.uncheck()
  await seconds(18)
  await sound(18)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await length.check()
  await seconds(36)
  await page.getByRole('button', { name: 'Manual', exact: true }).click()
  await setCount(16)
  await seconds(36)
  await expect(length).toBeHidden()
  await page.getByRole('button', { name: 'Sync cuts', exact: true }).click()
  await seconds(36)
  await page.getByRole('button', { name: 'Auto', exact: true }).click()
  await seconds(18)
  await page.getByRole('button', { name: 'Manual', exact: true }).click()
  await seconds(36)
  expect(
    await page
      .locator('.strip div')
      .evaluateAll((nodes) => nodes.map((el) => el.getAttribute('title'))),
  ).toEqual(shots)
  await page.getByRole('button', { name: 'Reset' }).click()
  await seconds(18)
  await expect(cycling).not.toBeChecked()
})

test('uploaded music uses a continuous excerpt from the chosen offset for the fitted duration', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByLabel('Import music').setInputFiles('public/ridgeline.mp3')
  await page.getByRole('switch', { name: 'Cycle through routes' }).check()
  const count = page.getByRole('spinbutton', { name: 'Route count' })
  await count.fill('2')
  await count.press('Enter')
  await page.getByRole('switch', { name: 'Gradual reveal' }).check()
  const start = page.getByRole('spinbutton', { name: 'Audio start (s)' })
  await start.fill('3')
  await start.press('Enter')
  await expect(start).toHaveValue('3')
  await expect(page.locator('.timecode')).toContainText('00:25.0')
  await expect(page.locator('.duration-setting')).toContainText('loops')
  await page.getByRole('switch', { name: 'Auto duration' }).uncheck()
  await expect(page.locator('.timecode')).toContainText('00:18.0')
  await expect(start).toHaveValue('3')
})
