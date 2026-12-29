import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import R from '@dimforge/rapier3d-compat'
import { Controls, el, menu } from './input'
import { Player, Arsenal, guns, clamp, step } from './simulation'
import { canReload, requestWeaponAction } from './weapon-action'
import { kit, View, V } from './models'
import { Range } from './range'
import { Actor } from './actors'
import { Effects, sound, unlock } from './effects'
import {
  QasrMatch,
  chooseSpectator,
  type QasrParticipant,
  type QasrTeam,
} from './qasr-match'
import { QasrMap } from './qasr-map'
import { QasrBots, type QasrBot } from './qasr-bots'
import { QasrUI } from './qasr-ui'
import {
  QASR_BOUNDS,
  QASR_SOLIDS,
  QASR_ZONES,
  QASR_SPAWNS,
  QASR_WALKWAYS,
  qasrFloorAt,
} from './qasr-layout'

async function boot() {
  const params = new URLSearchParams(location.search)
  const requestedMode = params.get('mode')
  const mode = requestedMode === 'match' ? 'match' : 'training'
  const startOnHome =
    requestedMode !== 'match' && requestedMode !== 'training'
  const selectedTeam: QasrTeam =
    params.get('team') === 't' || params.get('team') === '1' ? 1 : 0
  const match =
    mode === 'match' ? new QasrMatch(selectedTeam, QASR_ZONES) : null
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
  const range = match
      ? new QasrMap(scene, world)
      : new Range(scene, world),
    player = new Player(world)
  const control = new Controls(canvas),
    view = new View(make)
  if (match || params.has('team'))
    (el('team') as HTMLSelectElement).selectedIndex = selectedTeam
  const uiTeam: QasrTeam =
    match || params.has('team') ? selectedTeam : control.team === 1 ? 1 : 0
  const ui = new QasrUI({
    mode,
    team: uiTeam,
    startOnHome,
    control,
    bounds: QASR_BOUNDS,
    zones: QASR_ZONES,
    solids: QASR_SOLIDS,
    walkways: QASR_WALKWAYS,
  })
  const pmrem = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment()
  view.scene.environment = scene.environment =
    pmrem.fromScene(room).texture
  room.dispose()
  pmrem.dispose()
  renderer.autoClear = false
  renderer.shadowMap.type = T.PCFShadowMap
  const botGroup = match ? new QasrBots(make, scene, world) : null
  const trainingActors = match
    ? []
    : [
        new Actor(make, scene, world, true, -2.36, -4.4),
        new Actor(make, scene, world, false, 2.1, -3.1),
      ]
  const actors = () => botGroup?.actors ?? trainingActors
  // A deliberately abstract visual marker for the local arena objective.
  const objectiveMarker = new T.Mesh(
    new T.OctahedronGeometry(0.35),
    new T.MeshBasicMaterial({ color: 0xffc951 }),
  )
  objectiveMarker.visible = false
  if (match) scene.add(objectiveMarker)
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
  let spectator: QasrBot | null = null
  let spectating = false
  let spectatorHud = false
  const fireButton = el('fire')
  const firePath = fireButton.querySelector('path')
  const originalFirePath = firePath?.getAttribute('d') ?? ''
  const originalFireLabel = fireButton.getAttribute('aria-label') ?? 'fire'
  function updateSpectatorControls(dead: boolean) {
    if (spectatorHud === dead) return
    spectatorHud = dead
    // Keep swipe-to-look and the single advance control available. Remove
    // inactive touch controls while the player cannot move or use items.
    for (const id of ['stick', 'jump', 'duck', 'reload', 'slow', 'weapons'])
      el(id).style.display = dead ? 'none' : ''
    firePath?.setAttribute('d', dead ? 'M4 12h16M14 6l6 6-6 6' : originalFirePath)
    fireButton.setAttribute('aria-label', dead ? 'Следующий союзник' : originalFireLabel)
    el('sight').style.display = dead ? 'none' : ''
  }
  function message(msg: string) {
    el('toast').textContent = msg
    toast = 1.3
  }
  function resetRound() {
    range.reset()
    if (match) botGroup?.reset(selectedTeam, match.round)
    else trainingActors.forEach((a) => a.reset())
    fx.reset()
    Object.assign(w, new Arsenal())
    player.hp = 100
    player.armor = match ? 0 : 100
    const spawn = match
      ? QASR_SPAWNS[selectedTeam === 0 ? 'ct' : 't'][0]
      : { x: 0, y: 0, z: 6, yaw: 0 }
    const position = new V(spawn.x, spawn.y + 0.92, spawn.z)
    player.capsule.setEnabled(true)
    player.body.setTranslation(position, true)
    player.body.setNextKinematicTranslation(position)
    player.vx =
      player.vy =
      player.vz =
      player.duck =
      player.phase =
      player.land =
        0
    player.ground = false
    player.capsule.setHalfHeight(0.58)
    yaw = spawn.yaw
    pitch = rise = drift = hit = 0
    view.kick = view.lagX = view.lagY = 0
    eye = spawn.y + 1.64
    camera.position.set(spawn.x, eye, spawn.z)
    camera.rotation.set(0, yaw, 0, 'YXZ')
    objectiveMarker.visible = false
    spectator = null
    spectating = false
    // A reset starts with neutral controls in both training and match.
    control.clear()
    document.dispatchEvent(new Event('qasr-pause'))
    control.touchDuck = false
    el('duck').classList.remove('active')
    if (match) {
      // The local game grants the sidearm and melee slot each round.
      w.slot = 1
      w.mags[0] = { ammo: 0, reserve: 0 }
      w.mags[1].reserve = Math.floor(guns[1].reserve / 2)
    }
    message(match ? 'Раунд ' + match.round : 'Полигон восстановлен')
  }
  function participant(): QasrParticipant {
    const p = player.body.translation()
    return {
      id: 'player',
      team: selectedTeam,
      x: p.x,
      y: p.y - 0.9 + player.duck * 0.26,
      z: p.z,
      alive: player.hp > 0,
      interact: player.hp > 0 && ui.actionHeld && player.ground,
    }
  }
  function purchase(item: string) {
    if (!match) return
    const result = match.purchase(item, participant())
    message(result.message)
    if (!result.ok) return
    if (item === 'rifle') {
      w.mags[0] = {
        ammo: guns[0].capacity,
        reserve: match.boughtAmmo
          ? guns[0].reserve
          : Math.floor(guns[0].reserve / 2),
      }
      w.switchTo(0)
    } else if (item === 'armor') player.armor = 100
    else if (item === 'ammo') {
      w.mags[1].reserve = guns[1].reserve
      if (match.ownedRifle) w.mags[0].reserve = guns[0].reserve
    }
  }
  function canPlay() {
    return (
      !match ||
      (player.hp > 0 &&
        (match.phase === 'buy' ||
          match.phase === 'live' ||
          match.phase === 'planted'))
    )
  }
  function canTag() {
    return (
      !match ||
      (player.hp > 0 &&
        (match.phase === 'live' || match.phase === 'planted'))
    )
  }
  function tagPlayer(amount: number) {
    if (!canTag()) return
    const absorbed = Math.min(player.armor, Math.round(amount * 0.35))
    player.armor -= absorbed
    player.hp = Math.max(0, player.hp - Math.max(1, amount - absorbed))
    if (player.hp <= 0) message('Вы вне игры до следующего раунда')
  }
  const spread = () => w.spread(player.speed, player.duck, player.ground)
  function shoot(heavy: boolean) {
    if (!canTag()) return
    const error = spread(),
      shot = w.fire(heavy)
    if (!shot) return
    const blade = w.slot === 2
    if (!blade) {
      view.kick = w.slot ? 0.68 : 1
      fx.eject(camera)
      if (w.heat > 0.72)
        fx.burst(camera.localToWorld(view.smokePoint.clone()))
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
      if (target) {
        target.mesh.visible = false
        collider.setEnabled(false)
        hit = 0.19
      }
    }
    for (const a of actors()) {
      const part = a.parts.find((p) => p.collider === collider)
      if (part) {
        if (
          match &&
          botGroup?.bots.some(
            (b) => b.actor === a && b.team === selectedTeam,
          )
        )
          return
        a.damage(part, shot.damage, d)
        hit = 0.2
        message(part.zone + '  ·  ' + Math.max(a.hp, 0) + ' HP')
        return
      }
    }
  }
  function update() {
    time += step
    hit -= step
    toast -= step
    if (control.take('reset')) {
      if (match) match.reset()
      resetRound()
    } else if (!match && player.hp <= 0) resetRound()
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
    const playing = canPlay()
    for (let i = 0; i < 3; i++)
      if (control.take(String(i)) && playing) {
        if (match && i === 0 && !match.ownedRifle)
          message('Доступно в меню покупки')
        else w.switchTo(i)
      }
    const reload = control.take('reload'),
      inspect = control.take('inspect')
    // Consume both shortcuts in the same step; contextual R takes priority.
    if (playing && (reload || inspect)) requestWeaponAction(w, reload)
    const alt = control.take('alt')
    if (playing && alt && !w.action) {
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
    const jump = control.take('jump')
    if (playing)
      player.move(
        x,
        z,
        yaw,
        speed,
        control.down('duck') || control.touchDuck,
        jump,
      )
    const oldPos = player.body.translation()
    if (botGroup && match) {
      botGroup.update(
        step,
        {
          team: selectedTeam,
          position: new V(
            oldPos.x,
            oldPos.y - 0.9 + player.duck * 0.26,
            oldPos.z,
          ),
          alive: player.hp > 0,
          onTag: tagPlayer,
        },
        {
          phase: match.phase,
          round: match.round,
          objective: match.objective,
        },
        camera.position,
        !quality,
      )
    } else
      for (const actor of trainingActors) {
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
    const tap = control.take('fire')
    const dead = !!match && player.hp <= 0
    if (dead && botGroup) {
      // The first spectator selection must not consume the old player's
      // held attack. Subsequent discrete presses only cycle living allies.
      const advance = spectating && tap
      if (!spectating) {
        spectating = true
        control.clear()
        document.dispatchEvent(new Event('qasr-pause'))
      }
      const next = chooseSpectator(botGroup.bots, selectedTeam, spectator?.id ?? null, advance)
      if (next !== spectator) {
        spectator = next
        if (next) {
          yaw = next.actor.model.rotation.y + Math.PI
          pitch = rise = drift = 0
          view.kick = view.lagX = view.lagY = 0
        }
      }
    }
    if (dead && spectator) {
      // Observe from the ally's virtual eye position. Free look remains
      // independent, and their own mesh is hidden only for this render.
      const at = spectator.position
      eye = at.y + 1.64 - spectator.duck * 0.52
      camera.position.set(at.x, eye, at.z)
    } else {
      eye +=
        (feet + 1.64 - player.duck * 0.52 - eye) *
        (player.ground ? 0.43 : 0.88)
      camera.position.set(
        pos.x,
        eye -
          player.land +
          (player.ground
            ? 0.0034 * player.speed * Math.sin(player.phase * 2)
            : 0),
        pos.z,
      )
    }
    camera.rotation.set(
      clamp(pitch + rise, -1.5, 1.5),
      yaw + drift,
      view.kick * 0.008 * Math.sin(time * 194),
      'YXZ',
    )
    camera.updateMatrixWorld()
    for (const [i, a] of legs.entries()) {
      a.model.visible =
        i === (match ? selectedTeam : control.team) &&
        pitch < -0.65 &&
        player.hp > 0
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
    if (!dead) {
      if (alt && w.slot === 2) shoot(true)
      else if (tap || (w.slot !== 2 && control.down('fire'))) shoot(false)
    }
    fx.update(step)
    if (match && botGroup) {
      if (player.hp <= 0) player.capsule.setEnabled(false)
      const participants: QasrParticipant[] = [
        participant(),
        ...botGroup.bots.map((bot) => ({
          id: bot.id,
          team: bot.team,
          x: bot.position.x,
          y: bot.position.y,
          z: bot.position.z,
          alive: bot.actor.hp > 0,
          interact: !!bot.wantsObjective,
        })),
      ]
      if (match.tick(step, participants)) resetRound()
      objectiveMarker.visible = match.objective !== null
      if (match.objective) {
        const { x, z } = match.objective
        objectiveMarker.position.set(x, qasrFloorAt(x, z) + 0.4, z)
        objectiveMarker.rotation.y = time * 1.2
      }
    }
  }
  function hud() {
    const text = (id: string, v: string | number) => {
      const o = el(id)
      if (o.textContent !== String(v)) o.textContent = String(v)
    }
    const dead = !!match && player.hp <= 0
    updateSpectatorControls(dead)
    text('hp', player.hp)
    text('armor', player.armor)
    text('rounds', dead || w.slot === 2 ? '' : w.mag.ammo)
    text('reserve', dead || w.slot === 2 ? '' : '/ ' + w.mag.reserve)
    text('name', dead ? (spectator ? 'НАБЛЮДЕНИЕ' : 'ВНЕ ИГРЫ') : w.gun.name + (w.slot === 1 && w.silencer ? ' · S' : ''))
    el('alt').style.display = dead || w.slot === 0 ? 'none' : ''
    fireButton.style.display = dead && !spectator ? 'none' : ''
    control.updateReloadButton(
      canReload(w),
      w.action === 'reload' || w.action === 'inspect',
    )
    el('bar').style.width =
      (!dead && w.action === 'reload' ? w.progress * 100 : 0) + '%'
    text('hit', !dead && hit > 0 ? '+' : '')
    if (dead) {
      text('toast', match?.phase === 'match-end' ? 'Матч завершён · новое начало в меню'
        : spectator ? 'Союзник ' + (spectator.slot + 1) + ' · огонь / ЛКМ — следующий'
        : 'Вы вне игры · ждите следующий раунд')
    } else if (toast <= 0) text('toast', '')
    el('sight').style.setProperty(
      '--gap',
      5 + spread() * innerHeight * 0.63 + 'px',
    )
    Array.from(el('weapons').children).forEach((b, i) => {
      b.classList.toggle('selected', w.slot === i)
      b.classList.toggle(
        'unavailable',
        !!match && i === 0 && !match.ownedRifle,
      )
      if (match && i === 0)
        b.setAttribute('aria-disabled', String(!match.ownedRifle))
      else b.removeAttribute('aria-disabled')
    })
    const p = participant()
    ui.update({
      mode,
      team: selectedTeam,
      phase: match?.phase ?? 'live',
      round: match?.round ?? 1,
      time: match?.time ?? 0,
      scores: match?.scores ?? [0, 0],
      alive: match?.alive ?? [0, 0],
      money: match?.money ?? 0,
      buyAvailable: match?.canBuy(p) ?? false,
      ownedRifle: match?.ownedRifle ?? true,
      ownedArmor: match?.ownedArmor ?? false,
      boughtAmmo: match?.boughtAmmo ?? false,
      canInteract: player.ground && (match?.canInteract(p) ?? false),
      interaction: match?.interaction ?? null,
      objective: match?.objective ?? null,
      message: match?.message ?? '',
      player: {
        x: dead && spectator ? spectator.position.x : p.x,
        z: dead && spectator ? spectator.position.z : p.z,
        yaw,
        alive: p.alive,
      },
      bots:
        botGroup?.bots.map((bot) => ({
          id: bot.id,
          team: bot.team,
          x: bot.position.x,
          z: bot.position.z,
          alive: bot.actor.hp > 0,
        })) ?? [],
    })
  }
  let last = performance.now(),
    acc = 0,
    frames = 0,
    start = last,
    resetElapsed = false
  // The actual mobile rotate overlay prevents input. Treat it and a
  // backgrounded tab as offline pauses rather than silently running rounds.
  const portraitOverlay = matchMedia('(orientation: portrait) and (hover: none)')
  const externallyPaused = () => document.hidden || portraitOverlay.matches
  const suspendBoundary = () => {
    // Drop accumulated time and every held contact on both entry and return;
    // a resumed animation frame must not catch up time spent away.
    resetElapsed = true
    acc = 0
    control.clear()
    document.dispatchEvent(new Event('qasr-pause'))
    if (match?.interaction?.owner === 'player') match.cancelInteraction()
  }
  portraitOverlay.addEventListener('change', suspendBoundary)
  document.addEventListener('visibilitychange', suspendBoundary)
  function frame(now: number) {
    requestAnimationFrame(frame)
    if (resetElapsed) {
      // Ignore time spent away in the FPS window as well as simulation time.
      start = now
      frames = 0
    }
    const dt = resetElapsed ? 0 : clamp((now - last) / 1000, 0, 0.16)
    resetElapsed = false
    last = now
    const next = ui.takeStart()
    const home = ui.takeHome()
    if (next || home) {
      const url = new URL(location.href)
      if (home) {
        url.searchParams.delete('mode')
        url.searchParams.delete('team')
      } else if (next) {
        url.searchParams.set('mode', next.mode)
        url.searchParams.set('team', next.team === 0 ? 'ct' : 't')
      }
      location.assign(url)
      return
    }
    const buy = ui.takeBuy()
    if (buy) purchase(buy)
    if (menu.open || ui.paused || externallyPaused()) {
      if (match?.interaction?.owner === 'player') match.cancelInteraction()
      hud()
      acc = 0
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
    view.update(w, player, time, match ? selectedTeam : control.team)
    hud()
    renderer.clear()
    const observed = match && player.hp <= 0 ? spectator?.actor.model : undefined
    // Avoid seeing the observed ally's head from inside their camera;
    // visibility is restored after this frame (no change to game state).
    const visible = observed?.visible
    if (observed) observed.visible = false
    try {
      renderer.render(scene, camera)
    } finally {
      if (observed) observed.visible = visible!
    }
    renderer.clearDepth()
    if (player.hp > 0) renderer.render(view.scene, view.camera)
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
  if (match) resetRound()
  el('loading').remove()
  hud()
  requestAnimationFrame(frame)
}
boot().catch((error) => {
  console.error(error)
  document.body.insertAdjacentText('beforeend', String(error))
  el('loading')?.replaceChildren('Ошибка запуска · ' + error)
})
