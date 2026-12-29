import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import R from '@dimforge/rapier3d-compat'
import { Controls, el, menu } from './input'
import { Player, Arsenal, clamp, step } from './simulation'
import { canReload, requestWeaponAction } from './weapon-action'
import { kit, View, V } from './models'
import { Range } from './range'
import { Actor } from './actors'
import { Effects, sound, unlock } from './effects'

async function boot() {
  const canvas = el('game') as HTMLCanvasElement
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  const [make] = await Promise.all([kit(), R.init()])
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(67, 1, 0.04, 145)
  const w = new Arsenal(),
    world = new R.World({ x: 0, y: -9.81, z: 0 })
  const range = new Range(scene, world),
    player = new Player(world)
  const control = new Controls(canvas),
    view = new View(make)
  const pmrem = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment()
  view.scene.environment = scene.environment = pmrem.fromScene(room).texture
  room.dispose()
  pmrem.dispose()
  renderer.autoClear = false
  renderer.shadowMap.type = T.PCFShadowMap
  const actors = [
    new Actor(make, scene, world, true, -2.36, -4.4),
    new Actor(make, scene, world, false, 2.1, -3.1),
  ]
  const legs = [
    new Actor(make, scene, world, true, 0, 0, true),
    new Actor(make, scene, world, false, 0, 0, true),
  ]
  const fx = new Effects(scene, world)
  world.step()
  let quality = -1,
    res = 1,
    dirty = false
  function resize() {
    const q = control.quality
    if (q !== quality) {
      quality = q
      res = 1
      renderer.shadowMap.enabled = q > 0
      range.sun.shadow.mapSize.setScalar(q === 2 ? 2048 : 1024)
      range.sun.shadow.map?.dispose()
      range.sun.shadow.map = null
    }
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, [1, 1.35, 2][q]) * res,
    )
    renderer.setSize(innerWidth, innerHeight, false)
    for (const c of [camera, view.camera]) {
      c.aspect = innerWidth / innerHeight
      c.fov = Math.max(
        c === camera ? 65 : 57,
        (2 * Math.atan(1 / c.aspect) * 180) / Math.PI,
      )
      c.updateProjectionMatrix()
    }
  }
  resize()
  window.addEventListener('resize', resize)
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
  let yaw = 0,
    pitch = 0,
    rise = 0,
    drift = 0,
    hit = 0,
    toast = 0,
    time = 0,
    eye = 1.64
  function message(msg: string) {
    el('toast').textContent = msg
    toast = 1.3
  }
  function reset() {
    range.reset()
    actors.forEach((a) => a.reset())
    for (const mark of fx.marks) mark.visible = false
    Object.assign(w, new Arsenal())
    player.hp = player.armor = 100
    player.body.setTranslation(new V(0, 0.92, 6), true)
    player.vx = player.vy = player.vz = player.duck = 0
    player.capsule.setHalfHeight(0.58)
    yaw = pitch = rise = drift = 0
    message('Полигон восстановлен')
  }
  const spread = () => w.spread(player.speed, player.duck, player.ground)
  function shoot(heavy: boolean) {
    const error = spread(),
      shot = w.fire(heavy)
    if (!shot) return
    const blade = w.slot === 2
    if (!blade) {
      view.kick = w.slot ? 0.68 : 1
      fx.eject(camera)
      if (w.heat > 0.72) fx.burst(camera.localToWorld(view.smokePoint.clone()))
    }
    sound(blade ? 'knife' : !w.slot ? 'ak' : w.silencer ? 'quiet' : 'usp')
    const angle = Math.random() * Math.PI * 2,
      r = blade ? 0 : Math.sqrt(Math.random()) * error
    const d = new V(r * Math.cos(angle), r * Math.sin(angle), -1)
      .normalize()
      .applyQuaternion(camera.quaternion)
    const ray = new R.Ray(camera.position, d)
    const result = world.castRayAndGetNormal(
      ray,
      shot.reach,
      true,
      undefined,
      undefined,
      player.capsule,
      undefined,
      (c) => range.surfaces.has(c.handle) || c.isSensor(),
    )
    rise += shot.pitch
    drift += shot.yaw
    if (!result) return
    const { collider, normal } = result
    const pos = new V().copy(ray.pointAt(result.timeOfImpact))
    const surface = range.surfaces.get(collider.handle)
    if (surface) fx.burst(pos, surface, normal)
    if (surface === 'target') {
      const target = range.targets.find((s) => s.collider === collider)!
      target.mesh.visible = false
      collider.setEnabled(false)
      hit = 0.19
    }
    for (const a of actors) {
      const part = a.parts.find((p) => p.collider === collider)
      if (part) {
        a.damage(part, shot.damage, d)
        hit = 0.2
        message(part.zone + '  ·  ' + Math.max(a.hp, 0) + ' HP')
      }
    }
  }
  function update() {
    time += step
    hit -= step
    toast -= step
    if (control.take('reset') || player.hp <= 0) reset()
    yaw -= control.dx
    pitch = clamp(pitch - control.dy, -1.47, 1.46)
    view.lagX = clamp(view.lagX - control.dx * 9, -3, 3) * 0.84
    view.lagY = clamp(view.lagY + control.dy * 0.45, -0.14, 0.14) * 0.84
    control.dx = control.dy = 0
    if (w.since > 0.15) {
      rise *= 0.89
      drift *= 0.89
    }
    view.kick *= 0.68
    w.tick(step, sound)
    for (let i = 0; i < 3; i++) if (control.take(String(i))) w.switchTo(i)
    const reload = control.take('reload'),
      inspect = control.take('inspect')
    // Consume both shortcuts in the same step; contextual R takes priority.
    if (reload || inspect) requestWeaponAction(w, reload)
    const alt = control.take('alt')
    if (alt && !w.action) {
      if (w.slot === 1) {
        w.silencer = !w.silencer
        w.start('draw', 0.41)
        sound('in')
        message(w.silencer ? 'С глушителем' : 'Без глушителя')
      }
    }
    const key = (k: string) => Number(control.down(k))
    const x = key('KeyD') - key('KeyA') + control.x,
      z = key('KeyS') - key('KeyW') + control.y
    const speed =
      w.gun.speed *
      (key('slow')
        ? 0.32
        : key('run') || Math.hypot(control.x, control.y) > 0.82
          ? 1
          : 0.69)
    player.move(
      x,
      z,
      yaw,
      speed,
      control.down('duck') || control.touchDuck,
      control.take('jump'),
    )
    for (const actor of actors) {
      actor.hurt *= 0.88
      actor.animate(
        time,
        (el('motion') as HTMLInputElement).checked,
        camera.position,
        !quality,
      )
    }
    world.step()
    const pos = player.body.translation(),
      feet = pos.y - 0.9 + player.duck * 0.26
    eye +=
      (feet + 1.64 - player.duck * 0.52 - eye) * (player.ground ? 0.43 : 0.88)
    camera.position.set(
      pos.x,
      eye -
        player.land +
        (player.ground
          ? 0.0034 * player.speed * Math.sin(player.phase * 2)
          : 0),
      pos.z,
    )
    camera.rotation.set(
      clamp(pitch + rise, -1.5, 1.5),
      yaw + drift,
      view.kick * 0.008 * Math.sin(time * 194),
      'YXZ',
    )
    camera.updateMatrixWorld()
    for (const [i, a] of legs.entries()) {
      a.model.visible = i === control.team && pitch < -0.65
      if (!a.model.visible) continue
      a.model.position.set(
        pos.x + 0.13 * Math.sin(yaw),
        feet,
        pos.z + 0.13 * Math.cos(yaw),
      )
      a.model.rotation.y = yaw + Math.PI
      a.pose(
        time,
        player.speed / 6,
        player.phase,
        player.duck,
        Number(!player.ground),
      )
    }
    const tap = control.take('fire')
    if (alt && w.slot === 2) shoot(true)
    else if (tap || (w.slot !== 2 && control.down('fire'))) shoot(false)
    fx.update(step)
  }
  function hud() {
    const text = (id: string, v: string | number) => {
      const o = el(id)
      if (o.textContent !== String(v)) o.textContent = String(v)
    }
    text('hp', player.hp)
    text('armor', player.armor)
    text('rounds', w.slot === 2 ? '' : w.mag.ammo)
    text('reserve', w.slot === 2 ? '' : '/ ' + w.mag.reserve)
    text('name', w.gun.name + (w.slot === 1 && w.silencer ? ' · S' : ''))
    el('alt').style.display = w.slot === 0 ? 'none' : ''
    control.updateReloadButton(
      canReload(w),
      w.action === 'reload' || w.action === 'inspect',
    )
    el('bar').style.width = (w.action === 'reload' ? w.progress * 100 : 0) + '%'
    text('hit', hit > 0 ? '+' : '')
    if (toast <= 0) text('toast', '')
    el('sight').style.setProperty(
      '--gap',
      5 + spread() * innerHeight * 0.63 + 'px',
    )
    Array.from(el('weapons').children).forEach((b, i) =>
      b.classList.toggle('selected', w.slot === i),
    )
  }
  let last = performance.now(),
    acc = 0,
    frames = 0,
    start = last
  function frame(now: number) {
    requestAnimationFrame(frame)
    const dt = Math.min(0.16, (now - last) / 1000)
    last = now
    if (menu.open) {
      start = now
      frames = 0
      return
    }
    if (quality !== control.quality || dirty) {
      resize()
      dirty = false
    }
    acc += dt
    while (acc >= step) {
      update()
      acc -= step
    }
    view.update(w, player, time, control.team)
    hud()
    renderer.clear()
    renderer.render(scene, camera)
    renderer.clearDepth()
    renderer.render(view.scene, view.camera)
    frames++
    if (now - start >= 1000) {
      const fps = Math.round((1000 * frames) / (now - start))
      el('fps').textContent = fps + ' FPS'
      frames = 0
      start = now
      const next = clamp(
        res + (fps < 47 ? -0.085 : fps >= 58 ? 0.04 : 0),
        0.64,
        1,
      )
      if (next !== res) {
        res = next
        dirty = true
      }
    }
  }
  el('loading').remove()
  requestAnimationFrame(frame)
}
boot().catch((error) => {
  console.error(error)
  document.body.insertAdjacentText('beforeend', String(error))
  el('loading')?.replaceChildren('Ошибка запуска · ' + error)
})
