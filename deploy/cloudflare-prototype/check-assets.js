import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { parseArgs } from 'node:util'
import { readSeedCatalog } from '../../src/seed/seed.js'

const usage = `Usage: node deploy/cloudflare-prototype/check-assets.js <origin|--local> [--assets-only] [--secrets FILE]
WB_PROBE_SECRETS may also point to the prototype's .generated/secrets.json.`
const timeout = 15_000
const imageDirectory = '/exercises/images/'

async function checkHeaders(origin, paths) {
  const queue = paths.values()
  const failures = []
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (const path of queue) {
      try {
        const response = await fetch(new URL(path, origin), {
          method: 'HEAD',
          redirect: 'manual',
          signal: AbortSignal.timeout(timeout),
        })
        const type = response.headers.get('content-type')?.split(';')[0].trim()
        const length = response.headers.get('content-length')
        assert(response.status === 200 && type === 'image/jpeg' && length !== '0',
          `expected a nonempty JPEG, received HTTP ${response.status}, ${type ?? 'no content type'}, length ${length ?? 'unspecified'}`)
      } catch (error) {
        failures.push(`${path}: ${error.message}`)
      }
    }
  }))
  assert.equal(failures.length, 0,
    `${failures.length}/${paths.length} image HEAD checks failed:\n${failures.sort().slice(0, 20).join('\n')}`)
  console.log(`HEAD passed for all ${paths.length} catalogue photos.`)
}

async function checkBrowser(origin, samples, detail, assetsOnly, probeKey) {
  const { cli, expect } = await import('../../tests/e2e/runtime.js')
  const { chromium } = createRequire(cli)('playwright')
  const browser = await chromium.launch({ channel: process.env.WB_E2E_BROWSER_CHANNEL || 'chrome' })
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' })
    page.setDefaultNavigationTimeout(timeout)
    if (!assetsOnly) {
      if (probeKey) {
        await page.route(url => url.origin === origin &&
          (url.pathname === '/api/v1' || url.pathname.startsWith('/api/v1/')), async route => {
          // Keep the bearer out of browser headers and never forward it through a redirect.
          try {
            const response = await route.fetch({
              headers: { ...route.request().headers(), authorization: `Bearer ${probeKey}` },
              maxRedirects: 0,
              timeout,
            })
            try {
              await route.fulfill({ response })
            } finally {
              await response.dispose()
            }
          } catch {
            await route.abort()
          }
        })
      }
      const response = await page.goto(new URL('/#/exercises', origin).href, { waitUntil: 'domcontentloaded' })
      assert(response?.ok(), `Catalogue document returned HTTP ${response?.status()}`)
      await expect(page.locator('.exercise-catalog .exercise-card').first()).toBeVisible({ timeout })
      await page.goto(new URL(`/#/exercises/${detail.id}`, origin).href, { waitUntil: 'domcontentloaded' })
      const frames = page.locator('.exercise-motion__frame')
      await expect(frames).toHaveCount(detail.image_paths.length, { timeout })
      await expect.poll(() => frames.evaluateAll(images => images
        .filter(image => image.complete && image.naturalWidth >= 32 && image.naturalHeight >= 32)
        .map(image => image.getAttribute('src'))), { timeout }).toEqual(
        detail.image_paths.map(path => imageDirectory + path))
      await expect(page.locator('.exercise-motion__frame--visible')).toBeVisible({ timeout })
      console.log(`Catalogue and exercise detail rendered with ${detail.image_paths.length} real photo frames.`)
    } else {
      // Start on the target origin without loading the SPA or calling the prototype API.
      const documentUrl = new URL('/__workoutbuddy_asset_check__', origin).href
      await page.route(documentUrl, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
      await page.goto(documentUrl)
      console.log('Catalogue UI skipped in assets-only mode.')
    }

    await page.evaluate(async ({ samples, timeout }) => {
      await Promise.all(samples.map(async path => {
        const response = await fetch(path, { redirect: 'error', signal: AbortSignal.timeout(timeout) })
        if (!response.ok) throw new Error(`${path}: GET returned HTTP ${response.status}`)
        let bitmap
        try {
          bitmap = await createImageBitmap(await response.blob())
          if (bitmap.width < 32 || bitmap.height < 32) throw new Error('Image is smaller than 32×32')
        } catch (error) {
          throw new Error(`${path}: ${error.message}`)
        } finally {
          bitmap?.close()
        }
      }))
    }, { samples, timeout })
    console.log(`Chromium decoded ${samples.length} representative photos.`)
  } finally {
    await browser.close()
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      local: { type: 'boolean' },
      'assets-only': { type: 'boolean' },
      secrets: { type: 'string' },
      help: { type: 'boolean' },
    },
  })
  if (values.help) {
    console.log(usage)
    return
  }
  assert(positionals.length === (values.local ? 0 : 1), usage)
  const secretsPath = values.secrets ?? process.env.WB_PROBE_SECRETS
  let probeKey
  if (secretsPath && !values['assets-only']) {
    try {
      probeKey = JSON.parse(await readFile(secretsPath, 'utf8')).PROBE_KEY
    } catch {
      throw new Error('Could not read the prototype secrets JSON.')
    }
    assert(typeof probeKey === 'string' && /^[A-Za-z0-9._~+/-]+=*$/.test(probeKey),
      'Prototype secrets JSON must contain a valid bearer token in PROBE_KEY.')
  }
  const exercises = readSeedCatalog().filter(exercise => exercise.image_paths.length > 0)
  const detail = exercises.find(exercise => exercise.id === 'dumbbell_bench_press')
  assert(detail, 'The seed catalogue must include dumbbell_bench_press with photos.')
  const imagePaths = entries => [...new Set(entries.flatMap(exercise => exercise.image_paths
    .map(path => imageDirectory + path)))]
  const paths = imagePaths(exercises)
  const samples = imagePaths([exercises[0], detail, exercises.at(-1)])
  let app
  try {
    if (values.local) {
      const { isolatedApp } = await import('../../tests/e2e/environment.js')
      app = await isolatedApp()
    }
    const url = new URL(app?.url ?? positionals[0])
    assert(['http:', 'https:'].includes(url.protocol) && url.href === url.origin + '/', usage)
    await checkHeaders(url.origin, paths)
    await checkBrowser(url.origin, samples, detail, values['assets-only'], probeKey)
  } finally {
    await app?.dispose()
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
