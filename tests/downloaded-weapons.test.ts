import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { WEAPONS } from '../src/weapon-catalog'

const folder = new URL('../public/third-party/weapons/', import.meta.url)
type Record = {
  id: string
  author: string
  source: string
  download: string
  license: string
  licenseUrl: string
  bytes: number
  sha256: string
  sourceSha256: string
  triangles: number
  file: string
}
const manifest = JSON.parse(
  readFileSync(new URL('manifest.json', folder), 'utf8'),
) as { assets: Record[] }
test('each held item has one local, permission-cleared, static downloaded model with manifest provenance', () => {
  const keys = manifest.assets.map((x) => x.id).sort()
  assert.deepEqual(keys, [...WEAPONS.map((x) => x.id)].sort())
  let bytes = 0
  for (const entry of manifest.assets) {
    assert.ok(
      entry.source.startsWith('https://') &&
        entry.download.startsWith('https://') &&
        entry.author.length > 1,
      entry.id,
    )
    assert.ok(
      ['CC0 1.0 Universal', 'CC BY 4.0'].includes(entry.license),
      entry.id,
    )
    assert.match(entry.licenseUrl, /creativecommons\.org/)
    assert.equal(entry.file, entry.id + '.glb')
    assert.match(entry.sourceSha256, /^[a-f0-9]{64}$/)
    const file = readFileSync(new URL(entry.file, folder))
    bytes += file.byteLength
    assert.equal(file.byteLength, entry.bytes, entry.id)
    assert.equal(
      createHash('sha256').update(file).digest('hex'),
      entry.sha256,
      entry.id,
    )
    assert.equal(file.toString('utf8', 0, 4), 'glTF')
    assert.equal(file.readUInt32LE(4), 2)
    assert.equal(file.readUInt32LE(8), file.byteLength)
    const json = JSON.parse(
      file.toString('utf8', 20, 20 + file.readUInt32LE(12)),
    )
    assert.equal(json.asset.version, '2.0')
    // No remote references, donor rig or functional animation content.
    assert.ok(!json.animations?.length && !json.skins?.length, entry.id)
    assert.ok(
      (json.images ?? []).every(
        (x: { uri?: string; bufferView?: number }) =>
          !x.uri && Number.isInteger(x.bufferView),
      ),
      entry.id,
    )
    assert.ok(
      json.buffers.every((x: { uri?: string }) => !x.uri),
      entry.id,
    )
    if (entry.id === 'm4') {
      // The separate matte artist prop is a compact standard GLB (PNG PBR,
      // no auxiliary decoder), reducing dependency on mobile WebKit decode.
      assert.equal(entry.license, 'CC0 1.0 Universal')
      assert.match(entry.source, /^https:\/\/opengameart\.org\//)
      assert.ok(!json.extensionsRequired?.length)
      assert.ok(entry.bytes < 1_000_000 && entry.triangles < 12_000)
      assert.ok(json.images.every((x: { mimeType: string }) => x.mimeType === 'image/png'))
      assert.ok(json.materials.some((x: { pbrMetallicRoughness?: { baseColorTexture?: unknown; metallicRoughnessTexture?: unknown }; normalTexture?: unknown }) =>
        x.pbrMetallicRoughness?.baseColorTexture && x.pbrMetallicRoughness.metallicRoughnessTexture && x.normalTexture))
      assert.ok(json.nodes.some((x: { name: string }) => x.name === 'mag'))
      assert.ok(json.nodes.find((x: { name: string }) => x.name === 'm4')?.extras?.texturedExternal)
    } else {
      assert.ok(json.extensionsRequired.includes('EXT_meshopt_compression'), entry.id)
    }
    const marker = json.nodes.find((x: { name: string }) => x.name === entry.id)
      ?.extras?.visualTip
    assert.ok(
      Array.isArray(marker) &&
        marker.length === 3 &&
        marker.every(Number.isFinite) &&
        marker[2] < 0,
      entry.id,
    )
    assert.ok(entry.triangles < 25000 && entry.triangles > 100, entry.id)
  }
  assert.ok(bytes < 10 * 1024 * 1024)
})
