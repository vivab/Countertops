import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three'

test('both current NPC classes have compact, independently decodable, sourced art', async () => {
  const folder = new URL('../public/third-party/weapons/npc/', import.meta.url)
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', folder), 'utf8'))
  assert.deepEqual(manifest.assets.map((x: { id: string })=>x.id).sort(), ['ak47','usp'])
  for (const entry of manifest.assets) {
    const bytes = readFileSync(new URL(entry.file, folder))
    assert.equal(bytes.length, entry.bytes)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256)
    assert.ok(entry.triangles < 2700 && bytes.length < 85_000, entry.id)
    assert.match(entry.source, /^https:\/\//)
    const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength) as ArrayBuffer
    // Neither texture nor compression extension is necessary for these NPC
    // LODs, even on a browser using the compatibility visual path.
    const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
    assert.ok(!(json.extensionsRequired?.length || json.images?.length || json.animations?.length))
    const {scene} = await new GLTFLoader().parseAsync(data,'')
    const prop = scene.getObjectByName(entry.id)!
    assert.ok(prop)
    assert.ok(!new T.Box3().setFromObject(prop).isEmpty())
    assert.ok(Array.isArray(prop.userData.visualSupport))
  }
})
