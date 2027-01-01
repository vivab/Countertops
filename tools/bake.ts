import { bakeBotGear } from './bot-gear'
import { bakeGear } from './bake-gear'
import { bakeOcclusion } from './occlusion'
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { mkdirSync, writeFileSync } from 'node:fs'
import { ak, usp, knife } from './weapons'
import { batch, group } from './mesh'
import { hand, sleeve, stockHand } from './hands'
import { eagleHand } from './mitts'
import { actor } from './actor'
Object.assign(globalThis, {
  FileReader: class {
    result?: ArrayBuffer
    onloadend?: () => void
    async readAsArrayBuffer(blob: Blob) {
      this.result = await blob.arrayBuffer()
      this.onloadend?.()
    }
  },
})
const scene = new T.Scene()
for (const [i, make] of [ak, usp, knife].entries()) {
  make(group(scene, 'gun' + i))
  for (const left of [true, false])
    hand(group(scene, (left ? 'left' : 'right') + i), left, i)
}
// Bake the neutral glove geometry for the full-body rigs. Fingers in
// first-person retain their skin weights, distant gloves share a single wrist.
for (const model of [...scene.children]) {
  if (!/^(left|right)[01]$/.test(model.name)) continue
  const target = group(scene, 'grip' + model.name)
  model.updateMatrixWorld(true)
  model.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const g = o.geometry.clone()
    g.deleteAttribute('skinIndex')
    g.deleteAttribute('skinWeight')
    target.add(new T.Mesh(g.applyMatrix4(o.matrixWorld), o.material))
  })
}
eagleHand(group(scene, 'rightEagle'), false)
eagleHand(group(scene, 'leftEagle'), true)
stockHand(group(scene, 'stockHand'))
sleeve(group(scene, 'sleeve'))
actor(group(scene, 'ct'), true)
actor(group(scene, 't'), false)
batch(scene)
scene.updateMatrixWorld()
scene.children.forEach(bakeOcclusion)
await bakeBotGear(scene)
const glb = await new GLTFExporter().parseAsync(scene, {
  binary: true,
  trs: true,
})
mkdirSync('public', { recursive: true })
writeFileSync('public/kit.glb', new Uint8Array(glb as ArrayBuffer))

bakeGear()
