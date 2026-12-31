import * as T from 'three'
import { hiddenByBuilding } from './qasr-visibility'
import { texture } from './models'
import type { QasrBot } from './qasr-bots'
import { qasrFloorAt } from './qasr-layout'

/** One shared soft contact patch per live actor. Even in deep shade, feet
 * should stay attached to the floor. No per-frame textures or draw per bot. */
export class QasrLighting {
  private readonly occluded: T.Object3D[] = []
  private readonly ground: T.InstancedMesh
  private readonly transform = new T.Matrix4()
  private readonly buildings: Set<T.Object3D>
  private readonly hiddenCasters: T.Object3D[] = []
  constructor(private readonly scene: T.Scene) {
    // At this point only the static city has been added to the world.
    this.buildings = new Set(scene.children)
    const map = texture((ctx) => {
      const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 32)
      gradient.addColorStop(0, 'rgba(27,20,19,.55)')
      gradient.addColorStop(0.46, 'rgba(28,20,19,.33)')
      gradient.addColorStop(1, 'rgba(28,20,19,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, 64, 64)
    }, 64)
    this.ground = new T.InstancedMesh(
      new T.PlaneGeometry(1.24, 1.08).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
      9,
    )
    this.ground.count = 0
    this.ground.frustumCulled = false
    this.ground.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.ground.renderOrder = 1
    scene.add(this.ground)
  }
  contacts(bots: readonly QasrBot[], eye: T.Vector3, observed?: T.Object3D) {
    let count = 0
    for (const bot of bots) {
      if (!bot.alive || bot.actor.model === observed) continue
      if (bot.actor.model.visible && hiddenByBuilding(eye, bot.position)) {
        this.occluded.push(bot.actor.model)
        bot.actor.model.visible = false
        continue
      }
      const { x, y, z } = bot.position
      const floor = qasrFloorAt(x, z)
      if (Math.abs(y - floor) > 0.24) continue
      this.ground.setMatrixAt(
        count++,
        this.transform.makeTranslation(x, floor + 0.031, z),
      )
    }
    this.ground.count = count
    this.ground.instanceMatrix.needsUpdate = true
  }
  // Low draws its shadow map once per quality change. Exclude every
  // transient caster during that pass so no ghost silhouettes are baked in.
  beginStaticPass() {
    for (const root of this.scene.children) {
      if (this.buildings.has(root)) continue
      root.traverseVisible((o) => {
        if (!o.castShadow) return
        this.hiddenCasters.push(o)
        o.castShadow = false
      })
    }
  }
  finishFrame() {
    for (const o of this.occluded) o.visible = true
    this.occluded.length = 0
    for (const o of this.hiddenCasters) o.castShadow = true
    this.hiddenCasters.length = 0
  }
}
