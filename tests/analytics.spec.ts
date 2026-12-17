import { expect, test } from '@playwright/test'

test('only the public studio counts a visit, without the query or fragment', async ({
  page,
  request,
}) => {
  const studio = 'https://juulieen.github.io/tracebeat/'
  const tracker = 'https://plausible.juulieen.fr/js/script.manual.js'
  const external: string[] = []
  // Serve the production build at the Pages URL without contacting either host.
  await page.route('https://**/*', async (route) => {
    const url = route.request().url()
    if (url.startsWith(studio)) {
      return route.fulfill({ response: await request.get('/' + url.slice(studio.length)) })
    }
    external.push(url)
    if (url !== tracker) return route.abort()
    return route.fulfill({
      contentType: 'application/javascript',
      body: `
        const domain = document.currentScript.dataset.domain
        window.visits = []
        window.plausible = (...args) => window.visits.push([domain, ...args])
      `,
    })
  })

  await page.goto('/#gpx')
  expect(external).toEqual([])
  await page.goto(studio + '?private=example#gpx')
  await expect(page.getByRole('dialog', { name: 'Import from Strava' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Reset' }).click()
  expect(await page.evaluate('window.visits')).toEqual([
    ['juulieen.github.io', 'pageview', { url: studio }],
  ])
  expect(external).toEqual([tracker])

  await page.route(tracker, (route) => route.abort())
  await page.goto(studio)
  await expect(page.getByRole('button', { name: 'Export' })).toBeEnabled()
})
