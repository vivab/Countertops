import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

test('original character kit is the only baked held art; no donor or external model URI', () => {
  const root = new URL('../', import.meta.url)
  assert.equal(existsSync(new URL('public/third-party/weapons/', root)), false)
  assert.equal(existsSync(new URL('src/downloaded-weapons.ts', root)), false)
  assert.equal(existsSync(new URL('src/weapon-art-queue.ts', root)), false)
  const data = readFileSync(new URL('public/kit.glb', root))
  assert.equal(data.toString('utf8', 0, 4), 'glTF')
  const json = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
  assert.equal(json.asset.version, '2.0')
  for (const x of [...(json.images ?? []), ...json.buffers])
    assert.equal(x.uri, undefined, 'no external art reference')
  for (const name of ['gun0', 'gun1', 'gun2', 'ct', 't', 'left0', 'right0'])
    assert.ok(json.nodes.some((n: {name?: string, extras?: {name?: string}}) => n.name === name || n.extras?.name === name), name)
  assert.ok(json.meshes.length > 10)
})
