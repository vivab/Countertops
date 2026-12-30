/** Offline generator. Requires Playwright Chromium, or CHROMIUM=/path/to/chromium. */
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const root = new URL('..', import.meta.url).pathname
const out = resolve(process.env.ARMORY_ICON_OUT || root + '/public/armory-icons')
const server = await createServer({
  root,
  cacheDir: process.env.ARMORY_ICON_CACHE || '/tmp/ct-armory-icon-cache',
  server: { host: '127.0.0.1', port: Number(process.env.ARMORY_ICON_PORT || 4189), strictPort: true },
  logLevel: 'error',
})
let browser
try {
  await server.listen()
  const addr = server.httpServer.address()
  assert.ok(addr && typeof addr !== 'string')
  const origin = 'http://127.0.0.1:' + addr.port
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] })
  const page = await browser.newPage({ viewport: { width: 1024, height: 512 } })
  const errors = [], external = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('request', r => {
    const u = new URL(r.url())
    if (['http:', 'https:'].includes(u.protocol) && u.origin !== origin) external.push(u.href)
  })
  await page.goto(origin + server.config.base + 'tools/armory-preview.html')
  await page.waitForFunction(() => !!window.armoryPreview)
  const options = await page.evaluate(() => ({ held: window.armoryPreview.held, utilities: window.armoryPreview.utilities }))
  const ids = process.argv.slice(2)
  const requested = ids.length ? ids : options.held
  const all = requested.includes('--all') ? [...options.held, ...options.utilities] : requested
  const bytes = new Map()
  let total = 0
  for (const id of all) {
    assert.ok([...options.held, ...options.utilities].includes(id), id)
    // Fake-flash is intentionally identical to its real inventory preview.
    const source = id === 'fake-flash' ? 'flash' : id
    let b = bytes.get(source)
    if (!b) {
      const p = await page.evaluate(id => window.armoryPreview.render(id), source)
      b = Buffer.from(p.data.split(',')[1], 'base64')
      assert.ok(b.length > 200 && b.length < 64000, id)
      assert.equal(b.toString('ascii', 0, 4), 'RIFF', id)
      assert.equal(b.toString('ascii', 8, 12), 'WEBP', id)
      assert.equal(b.toString('ascii', 12, 16), 'VP8X', id)
      assert.equal(b.readUInt32LE(4) + 8, b.length, id)
      assert.ok(b[20] & 16, id + ' alpha')
      assert.equal(b.readUIntLE(24, 3) + 1, 256, id + ' width')
      assert.equal(b.readUIntLE(27, 3) + 1, 128, id + ' height')
      bytes.set(source, b)
      console.log('Rendered', id, p.vertices, 'vertices', p.filled, 'occupied pixels', b.length, 'bytes')
    } else console.log('Identical art:', id, '=', source)
    total += b.length
    bytes.set(id, b)
  }
  assert.deepEqual(errors, [], 'Studio browser errors')
  assert.deepEqual(external, [], 'No external asset requests')
  // Write only after every requested render passed validation.
  await mkdir(out, { recursive: true })
  await Promise.all(all.map(id => writeFile(resolve(out, id + '.webp'), bytes.get(id))))
  console.log('Saved', all.length, 'transparent icons;', total, 'bytes')
} finally {
  await browser?.close()
  await server.close()
}
