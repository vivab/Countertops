import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { WEAPONS } from '../src/weapon-catalog'
import { UTILITY_DEFS } from '../src/utility-catalog'

const icon = (id: string) =>
  readFileSync(new URL('../public/armory-icons/' + id + '.webp', import.meta.url))
test('all catalogue items and objective have bounded transparent WebP art', () => {
  const ids = [...WEAPONS.map((w) => w.id), ...UTILITY_DEFS.map((u) => u.id), 'objective']
  assert.equal(WEAPONS.length, 27)
  let total = 0
  for (const id of ids) {
    const bytes = icon(id)
    assert.ok(bytes.length > 200 && bytes.length < 64000, id)
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', id)
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', id)
    assert.equal(bytes.toString('ascii', 12, 16), 'VP8X', id)
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, id)
    assert.ok((bytes[20] & 16) !== 0, id + ' alpha')
    assert.equal(bytes.readUIntLE(24, 3) + 1, 256, id + ' width')
    assert.equal(bytes.readUIntLE(27, 3) + 1, 128, id + ' height')
    total += bytes.length
  }
  assert.ok(total < 850_000, 'entire catalogue should remain light for phones')
})
test('all held item previews differ; fake flash precisely retains flash artwork', () => {
  const hashes = WEAPONS.map((w) =>
    createHash('sha256').update(icon(w.id)).digest('hex'),
  )
  assert.equal(new Set(hashes).size, hashes.length)
  assert.deepEqual(icon('flash'), icon('fake-flash'))
})
