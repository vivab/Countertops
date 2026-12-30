import { writeFileSync } from 'node:fs'
import * as T from 'three'
import { WEAPONS } from '../src/weapon-catalog'
import { makeHeldProp } from '../src/view-skins'
import { bakeOcclusion } from './occlusion'

// Only ship the byte stream. Geometry is still created lazily when equipped.
// Shared twin meshes need a single bake, in isolation from the other hand.
export function bakeGear() {
  const lighting: Record<string, string> = {}
  for (const { visual } of WEAPONS) {
    const { body } = makeHeldProp(visual)!
    body.getObjectByName('twin')?.removeFromParent()
    body.updateMatrixWorld(true)
    bakeOcclusion(body)
    const bytes: number[] = []
    body.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      const color = o.geometry.getAttribute('color')
      for (let i = 0; i < color.count; i++) bytes.push(color.array[3 * i])
      o.geometry.dispose()
    })
    lighting[visual] = Buffer.from(bytes).toString('base64')
  }
  writeFileSync('public/gear-ao.json', JSON.stringify(lighting))
}
