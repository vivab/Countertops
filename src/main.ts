import { shotRays } from './ballistics'
import * as T from 'three'
import { ShadowCadence } from './shadow-cadence'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import R from '@dimforge/rapier3d-compat'
import { Controls, el, menu } from './input'
import { Player, Arsenal, clamp, step } from './simulation'
import { weaponAllowed, weaponById } from './weapon-catalog'
import {
  UtilityWorld,
  isUtilityId,
  UTILITY_DEFS,
  type UtilityId,
} from './utility'
import { makeArenaProp } from './view-skins'
import { canReload, requestWeaponAction } from './weapon-action'
import { kit, View, V } from './models'
import { Range } from './range'
import { Actor } from './actors'
import { Effects, fireSound, sound, unlock } from './effects'
import {
  QasrMatch,
  chooseSpectator,
  type QasrParticipant,
  type QasrTeam,
} from './qasr-match'
import { QasrLighting } from './qasr-lighting'
import { QasrMap } from './qasr-map'
import { QasrBots, type QasrBot } from './qasr-bots'
import type { QasrUI } from './qasr-ui'
import { TeamBattle, TEAM_BATTLE_RULES } from './team-battle'
import { profiles } from './profile-store'
import {
  QASR_ZONES,
  QASR_SPAWNS,
  qasrFloorAt,
  qasrLineClear,
  qasrCanBoost,
  type QasrSpawn,
} from './qasr-layout'

interface GameSession {
  mode: 'match' | 'tdm' | 'training'
  selectedTeam: QasrTeam
  canvas: HTMLCanvasElement
  control: Controls
  ui: QasrUI
}

export async function play({
  mode,
  selectedTeam,
  canvas,
  control,
  ui,
}: GameSession) {
  const battle =
    mode === 'tdm' ? new TeamBattle(selectedTeam, QASR_ZONES) : null
  const match =
    battle ??
    (mode === 'match' ? new QasrMatch(selectedTeam, QASR_ZONES) : null)
  const classic = mode === 'match' ? match! : null
  const pendingRespawns = new Set<QasrParticipant['id']>()
  const freeLoadout = new Map<number, string>()
  const freeUtilities: Partial<Record<UtilityId, number>> = {}
  let helmet = 0,
    scoped = false,
    previousTeam: QasrTeam | null = null
  let radarAt = -Infinity
  const radarVisible = new Map<string | number, { x: number; z: number }>()
  // A game page belongs to the local profile that started it. Never credit
  // a different account if another tab changes its session before completion.
  function currentProfileName() {
    try {
      return profiles.current()?.username ?? null
    } catch {
      return null
    }
  }
  function newMatchStats() {
    return {
      id:
        globalThis.crypto?.randomUUID?.() ??
        'local-' +
          Date.now().toString(36) +
          '-' +
          Math.random().toString(36).slice(2),
      owner: match ? currentProfileName() : null,
      damage: 0,
      shots: 0,
      landed: 0,
      headshots: 0,
      kills: 0,
      deaths: 0,
      seconds: 0,
      recorded: false,
      reward: null as {
        silver: number
        xp: number
        regularCrates: number
        level: number
        previousLevel: number
        levelXp: number
        nextLevelXp: number
      } | null,
    }
  }
  let stats = newMatchStats()
  // Per-life counters are transient, never written to the profile or wallet.
  const life = { dealt: 0, received: 0, tags: 0, blocked: 0, source: '' }
  function reportDeath() {
    el('death-source').textContent = life.source || 'Падение'
    el('death-data').textContent =
      'Получено ' +
      life.received +
      ' HP  ·  Поглощено ' +
      life.blocked +
      '  ·  Нанесено ' +
      life.dealt +
      ' HP'
    if (life.tags)
      el('death-source').textContent += '   ·   Попаданий ' + life.tags
    el('death-report').hidden = false
  }
  function feedback(kill: boolean, head: boolean) {
    hit = kill ? 0.26 : 0.16
    el('hit').dataset.kind = kill ? 'kill' : head ? 'head' : 'tag'
    sound(kill ? 'confirmed' : head ? 'precision' : 'contact')
  }

  function finishStats() {
    if (
      !match ||
      mode === 'training' ||
      match.phase !== 'match-end' ||
      stats.recorded
    )
      return
    stats.recorded = true
    if (!stats.owner || stats.owner !== currentProfileName()) return
    try {
      const before = profiles.current()
      const updated = profiles.recordMatch({
        mode,
        matchId: stats.id,
        kills: stats.kills,
        deaths: stats.deaths,
        seconds: Math.max(1, Math.round(stats.seconds)),
        result:
          match.winner === null
            ? 'draw'
            : match.winner === selectedTeam
              ? 'win'
              : 'loss',
      })
      if (before && updated) {
        stats.reward = {
          silver: Math.max(0, updated.silver - before.silver),
          xp: Math.max(0, updated.stats.xp - before.stats.xp),
          level: updated.stats.level,
          previousLevel: before.stats.level,
          levelXp: updated.stats.levelXp,
          nextLevelXp: updated.stats.nextLevelXp,
          regularCrates: Math.max(
            0,
            updated.crates.regular - before.crates.regular,
          ),
        }
        match.message += ' · Статистика сохранена'
      }
    } catch {
      match.message += ' · Не удалось сохранить статистику'
    }
  }
  const equipmentTeam = (): QasrTeam =>
    match ? selectedTeam : control.team === 1 ? 1 : 0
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
  const range = match ? new QasrMap(scene, world) : new Range(scene, world),
    player = new Player(world)
  const cityLighting = match ? new QasrLighting(scene) : null
  const view = new View(make)
  const pmrem = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment()
  view.scene.environment = scene.environment = pmrem.fromScene(room).texture
  room.dispose()
  pmrem.dispose()
  // The neutral filmic shoulder preserves highlights in direct desert sun
  // without clipping pale façades or changing gameplay visibility rules.
  renderer.toneMapping = T.NeutralToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.autoClear = false
  renderer.shadowMap.type = T.PCFShadowMap
  const shadowCadence = new ShadowCadence()
  renderer.shadowMap.autoUpdate = false
  const botGroup = match ? new QasrBots(make, scene, world) : null
  const trainingActors = match
    ? []
    : [
        new Actor(make, scene, world, true, -2.36, -4.4),
        new Actor(make, scene, world, false, 2.1, -3.1),
      ]
  const actors = () => botGroup?.actors ?? trainingActors
  // These are fictional game props, not real equipment models.
  const objectiveMarker = makeArenaProp('objective')
  const objectiveVisualBase = new T.Box3().setFromObject(objectiveMarker).min.y
  objectiveMarker.visible = false
  if (match) scene.add(objectiveMarker)
  const utility = new UtilityWorld(scene, {
    lineClear: (a, b) =>
      match
        ? qasrLineClear(a, b)
        : !world.castRay(
            new R.Ray(a, new V(b.x - a.x, b.y - a.y, b.z - a.z).normalize()),
            Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z),
            true,
            undefined,
            undefined,
            player.capsule,
            undefined,
            (c) => range.surfaces.has(c.handle),
          ),
    floorAt: (x, z) => (match ? qasrFloorAt(x, z) : 0),
  })
  const scopeOverlay = () => document.getElementById('scope-overlay')
  function setScope(value: boolean) {
    const next = value && w.gun.scoped && player.hp > 0
    if (next === scoped && scopeOverlay()?.hidden === !next) return
    scoped = next
    camera.fov = scoped
      ? Math.max(26, (2 * Math.atan(0.35 / camera.aspect) * 180) / Math.PI)
      : Math.max(65, (2 * Math.atan(1 / camera.aspect) * 180) / Math.PI)
    camera.updateProjectionMatrix()
    if (scopeOverlay()) scopeOverlay()!.hidden = !scoped
  }
  const legs = [
    new Actor(make, scene, world, true, 0, 0, true),
    new Actor(make, scene, world, false, 0, 0, true),
  ]
  const fx = new Effects(scene, world)
  world.step()
  let bakeCity = false
  let quality = -1,
    res = 1,
    dirty = false
  function resize() {
    const q = control.quality
    if (q !== quality) {
      quality = q
      res = 1
      renderer.shadowMap.enabled = q > 0 || !!cityLighting
      bakeCity = !!cityLighting && q === 0
      shadowCadence.reset()
      renderer.shadowMap.needsUpdate = false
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
        c === camera ? (scoped ? 26 : 65) : 57,
        (2 * Math.atan((c === camera && scoped ? 0.35 : 1) / c.aspect) * 180) /
          Math.PI,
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
    firePath?.setAttribute(
      'd',
      dead ? 'M4 12h16M14 6l6 6-6 6' : originalFirePath,
    )
    fireButton.setAttribute(
      'aria-label',
      dead ? 'Следующий союзник' : originalFireLabel,
    )
    el('sight').style.display = dead ? 'none' : ''
  }
  function message(msg: string) {
    el('toast').textContent = msg
    toast = 1.3
  }
  function spawnPlayer(spawn: QasrSpawn) {
    life.dealt = life.received = life.tags = life.blocked = 0
    life.source = ''
    el('death-report').hidden = true
    Object.assign(w, new Arsenal())
    player.hp = 100
    player.armor = battle || !match ? 100 : 0
    helmet = battle || !match ? 100 : 0
    setScope(false)
    utility.clearPlayerFlash()
    radarVisible.clear()
    radarAt = -Infinity
    ui.resetRadar()
    previousTeam = equipmentTeam()
    w.setTeamKnife(equipmentTeam())
    // Side-specific initial weapon; classic starts with this slot unavailable.
    w.equipWeapon(
      equipmentTeam() === 0 ? (classic ? 'famas' : 'm4') : 'ak47',
      equipmentTeam(),
    )
    if (!classic) {
      // Free loadout is session-only and survives individual TDM respawns.
      for (const id of freeLoadout.values()) w.equipWeapon(id, equipmentTeam())
      for (const id of Object.keys(freeUtilities) as UtilityId[])
        freeUtilities[id] = 1
      w.slot = 0
    }
    const position = new V(spawn.x, spawn.y + 0.92, spawn.z)
    player.capsule.setEnabled(true)
    player.body.setTranslation(position, true)
    player.body.setNextKinematicTranslation(position)
    player.vx =
      player.vy =
      player.vz =
      player.duck =
      player.landingDip =
      player.bob =
      player.phase =
      player.land =
        0
    player.ground = false
    player.capsule.setHalfHeight(0.58)
    yaw = spawn.yaw
    pitch = hit = 0
    view.lagX = view.lagY = 0
    eye = spawn.y + 1.64
    camera.position.set(spawn.x, eye, spawn.z)
    camera.rotation.set(0, yaw, 0, 'YXZ')
    camera.updateMatrixWorld()
    for (const a of legs) a.model.visible = false
    spectator = null
    spectating = false
    // A reset starts with neutral controls in both training and match.
    control.clear()
    document.dispatchEvent(new Event('qasr-pause'))
    control.touchDuck = false
    el('duck').classList.remove('active')
    if (match && !battle) {
      // The objective mode grants the sidearm and melee slot each round.
      w.slot = 1
      w.mags[0] = { ammo: 0, reserve: 0 }
      w.mags[1].reserve = Math.floor(w.loadout[1].reserve / 2)
    }
  }
  function resetRound() {
    shadowCadence.reset()
    range.reset()
    if (match) botGroup?.reset(selectedTeam, match.round)
    else trainingActors.forEach((a) => a.reset())
    fx.reset()
    utility.clear()
    objectiveMarker.visible = false
    pendingRespawns.clear()
    spawnPlayer(
      match
        ? QASR_SPAWNS[selectedTeam === 0 ? 'ct' : 't'][0]
        : { x: 0, y: 0, z: 6, yaw: 0 },
    )
    if (match) match.tick(0, roster()) // establish initial lives and random objective carrier
    message(
      battle
        ? 'Командный бой · до ' + TEAM_BATTLE_RULES.scoreLimit
        : match
          ? 'Раунд ' + match.round
          : 'Полигон восстановлен',
    )
  }
  function participant(): QasrParticipant {
    const p = player.body.translation()
    return {
      id: 'player',
      team: equipmentTeam(),
      hasKit: classic?.ownedKit ?? false,
      x: p.x,
      y: p.y - 0.9 + player.duck * 0.26,
      z: p.z,
      alive: player.hp > 0,
      interact: player.hp > 0 && ui.actionHeld && player.ground,
    }
  }
  function roster(): QasrParticipant[] {
    return [
      participant(),
      ...(botGroup?.bots ?? []).map((bot) => ({
        id: bot.id,
        team: bot.team,
        x: bot.position.x,
        y: bot.position.y,
        z: bot.position.z,
        alive: bot.alive,
        interact: !!bot.wantsObjective,
        hasKit: bot.hasKit,
      })),
    ]
  }
  function respawnReady() {
    if (!battle || !botGroup) return
    if (battle.phase !== 'live') {
      pendingRespawns.clear()
      return
    }
    for (const id of battle.takeRespawns()) pendingRespawns.add(id)
    for (const id of pendingRespawns) {
      if (id === 'player') {
        const spawn = botGroup.findSpawn(selectedTeam, 0)
        if (!spawn) continue
        fx.reset()
        spawnPlayer(spawn)
        message('Снова в игре')
      } else {
        const at = player.body.translation()
        const feetPosition =
          player.hp > 0
            ? { x: at.x, y: at.y - 0.9 + player.duck * 0.26, z: at.z }
            : undefined
        if (!botGroup.respawn(id, feetPosition)) continue
      }
      pendingRespawns.delete(id)
    }
  }
  function purchase(item: string) {
    if (!canPlay()) return
    const id =
      item === 'rifle' ? (equipmentTeam() === 0 ? 'famas' : 'ak47') : item
    const weapon = weaponById(id)
    if (weapon && !weaponAllowed(weapon, equipmentTeam())) return
    if (!classic) {
      if (weapon) {
        freeLoadout.set(weapon.slot, id)
        view.lowerWeapon()
        w.equipWeapon(id, equipmentTeam())
        setScope(false)
        message(weapon.name + ' · выбрано')
      } else if (isUtilityId(id)) {
        const def = UTILITY_DEFS.find((d) => d.id === id)
        if (
          !def ||
          (def.team !== 'both' &&
            def.team !== (equipmentTeam() === 0 ? 'ct' : 't'))
        )
          return
        freeUtilities[id] = 1
        message(def.name + ' · доступна')
      }
      return
    }
    const result = classic.purchase(id, participant())
    message(result.message)
    if (!result.ok) return
    if (weapon) {
      view.lowerWeapon()
      w.equipWeapon(weapon.id, equipmentTeam())
      setScope(false)
      if (!classic.boughtAmmo) w.mag.reserve = Math.floor(w.gun.reserve / 2)
    } else if (id === 'armor' || id === 'vest') {
      player.armor = 100
    } else if (id === 'helmet') helmet = 100
    else if (id === 'ammo') {
      for (let i = 0; i < 2; i++)
        if (i !== 0 || classic.ownedRifle)
          w.mags[i].reserve = w.loadout[i].reserve
    }
  }
  function utilitiesHeld(): Partial<Record<UtilityId, number>> {
    if (!classic) return freeUtilities
    return Object.fromEntries(
      UTILITY_DEFS.map((d) => [d.id, Number(classic.hasItem(d.id))]),
    )
  }
  function useUtility(id: string) {
    if (!isUtilityId(id) || !canTag() || !utilitiesHeld()[id]) return
    const dir = camera.getWorldDirection(new V())
    if (utility.throwItem(id, camera.position, dir, 'player')) {
      if (classic) classic.consumeUtility(id, participant())
      else freeUtilities[id] = 0
      message(UTILITY_DEFS.find((d) => d.id === id)?.name ?? id)
    }
  }
  function boostAvailable() {
    if (!botGroup || !player.ground || player.hp <= 0) return false
    const p = participant()
    return botGroup.bots.some(
      (b) =>
        b.alive &&
        b.team === selectedTeam &&
        qasrCanBoost({ x: p.x, y: p.y ?? 0, z: p.z }, b.position),
    )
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
      (player.hp > 0 && (match.phase === 'live' || match.phase === 'planted'))
    )
  }
  function tagPlayer(amount: number, bot?: QasrBot) {
    if (!canTag()) return
    const absorbed = Math.min(player.armor, Math.round(amount * 0.35))
    player.armor -= absorbed
    // Independent abstract game protection pools, not a medical model.
    const extra = Math.min(helmet, Math.round(amount * 0.13))
    helmet -= extra
    const taken = Math.min(player.hp, Math.max(1, amount - absorbed - extra))
    life.received += taken
    life.blocked += absorbed + extra
    life.tags++
    player.hp -= taken
    life.source = bot
      ? (bot.team === 0 ? 'КТ' : 'Т') +
        ' · Бот ' +
        (bot.slot + 1) +
        '   /   ' +
        bot.gun.name
      : 'Граната'
    if (player.hp <= 0)
      message(
        battle ? 'Ожидание возрождения' : 'Вы вне игры до следующего раунда',
      )
  }
  const spread = () =>
    w.spread(player.speed, player.duck, player.ground) * (scoped ? 0.42 : 1)
  function weaponCue(kind: string) {
    if (kind === 'silencer') {
      sound(w.silencer ? 'in' : 'out')
      message(w.silencer ? 'С глушителем' : 'Без глушителя')
    } else if (kind === 'cycle') {
      fx.eject(camera, false, w.gun)
      sound('bolt')
    } else sound(kind)
  }
  function shoot(heavy: boolean) {
    if (!canTag()) return
    // Capture accuracy before the current shot heats up the weapon.
    const error = spread(),
      shot = w.fire(heavy, player.duck)
    if (!shot) return
    const blade = w.slot === 2
    if (blade) sound('knife')
    else {
      const left = w.lastHand === 'left'
      if (!w.manualCycle && w.gun.id !== 'sawedoff' && w.gun.id !== 'revolver')
        fx.eject(camera, left, w.gun)
      if (w.heat > 0.72) fx.burst(camera.localToWorld(view.smokePoint(w)))
      fireSound(w.gun, w.silencer, left)
    }
    let landed = false,
      killed = false,
      head = false
    const castOne = (x: number, y: number, z: number) => {
      const d = new V(x, y, z)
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
          landed = true
        }
      }
      for (const a of actors()) {
        const part = a.parts.find((p) => p.collider === collider)
        if (part) {
          if (
            match &&
            botGroup?.bots.some((b) => b.actor === a && b.team === selectedTeam)
          )
            return
          const before = a.hp
          if (before <= 0) return
          a.damage(part, shot.damage, d)
          const hp = before - Math.max(0, a.hp)
          life.dealt += hp
          stats.damage += hp
          landed = true
          head ||= part.zone === 'Голова'
          if (a.hp <= 0) {
            killed = true
            if (match) stats.kills++
            if (part.zone === 'Голова') stats.headshots++
          }
          message(part.zone + '  ·  ' + Math.max(a.hp, 0) + ' HP')
          return
        }
      }
    }
    shotRays(shot, pitch, yaw, error, castOne)
    // Count one trigger event, regardless of pellet count or dual side.
    if (!blade) {
      stats.shots++
      if (landed) stats.landed++
    }
    if (landed) feedback(killed, head)
  }
  const result = el('result') as HTMLDialogElement
  let leaveIn = 0
  let returningHome = false
  function goHome() {
    if (returningHome) return
    returningHome = true
    const url = new URL(location.href)
    for (const key of ['mode', 'team', 'weapon']) url.searchParams.delete(key)
    location.assign(url)
  }
  function newGame() {
    if (match) {
      match.reset()
      stats = newMatchStats()
    }
    freeLoadout.clear()
    for (const id of Object.keys(freeUtilities) as UtilityId[])
      delete freeUtilities[id]
    resetRound()
  }
  el('leave-match').onclick = goHome
  result.oncancel = (e) => {
    e.preventDefault()
    goHome()
  }
  el('rematch').onclick = () => {
    if (!result.open || match?.phase !== 'match-end') return
    result.close()
    newGame()
    suspendBoundary()
    hud()
  }
  function showResult() {
    if (!match || result.open) return
    document.dispatchEvent(new Event('qasr-pause'))
    document.exitPointerLock?.()
    leaveIn = 20
    el('leave-seconds').textContent = '· 20 с'
    el('result-mode').textContent =
      (battle ? 'КОМАНДНЫЙ БОЙ' : 'КЛАССИКА') + '  /  QASR PASS'
    el('outcome').textContent =
      match.winner === null
        ? 'Ничья'
        : match.winner === selectedTeam
          ? 'Победа'
          : 'Поражение'
    el('final-ct').textContent = String(match.scores[0])
    el('final-t').textContent = String(match.scores[1])
    el('personal-result').textContent =
      'Убийства ' +
      stats.kills +
      '   /   Смерти ' +
      stats.deaths +
      '   /   ' +
      Math.floor(stats.seconds / 60) +
      ':' +
      String(Math.floor(stats.seconds % 60)).padStart(2, '0')
    el('combat-summary').textContent =
      'Урон ' +
      stats.damage +
      '   ·   Точность ' +
      (stats.shots
        ? Math.round((stats.landed * 100) / stats.shots) + '%'
        : '—') +
      '   ·   В голову ' +
      stats.headshots
    result.showModal()
  }
  function update() {
    time += step
    hit -= step
    toast -= step
    if (control.take('reset')) newGame()
    else if (!match && player.hp <= 0) resetRound()
    const aliveAtStart = player.hp > 0
    if (match && match.phase !== 'match-end') stats.seconds += step
    yaw -= control.dx
    pitch = clamp(pitch - control.dy, -1.47, 1.46)
    view.lagX = clamp(view.lagX - control.dx * 9, -3, 3) * 0.84
    view.lagY = clamp(view.lagY + control.dy * 0.45, -0.14, 0.14) * 0.84
    control.dx = control.dy = 0
    w.tick(step, weaponCue)
    const playing = canPlay()
    if (!match && previousTeam !== equipmentTeam()) {
      previousTeam = equipmentTeam()
      if (!weaponAllowed(w.loadout[0], equipmentTeam())) {
        const id = equipmentTeam() === 0 ? 'm4' : 'ak47'
        w.equipWeapon(id, equipmentTeam())
        freeLoadout.set(0, id)
      }
      for (const d of UTILITY_DEFS)
        if (
          d.team !== 'both' &&
          d.team !== (equipmentTeam() === 0 ? 'ct' : 't')
        )
          delete freeUtilities[d.id]
    }
    w.setTeamKnife(equipmentTeam())
    if (!playing || !w.gun.scoped) setScope(false)
    for (let i = 0; i < 3; i++)
      if (control.take(String(i)) && playing) {
        if (match && i === 0 && !match.ownedRifle)
          message('Доступно в меню покупки')
        else {
          if (w.slot !== i) view.lowerWeapon()
          w.switchTo(i)
          setScope(false)
        }
      }
    const reload = control.take('reload'),
      inspect = control.take('inspect')
    // Consume both shortcuts in the same step; contextual R takes priority.
    if (playing && (reload || inspect)) {
      setScope(false)
      requestWeaponAction(w, reload)
    }
    const alt = control.take('alt')
    if (playing && alt && !w.action) {
      if (w.gun.scoped) setScope(!scoped)
      else if (w.gun.id === 'usp') w.toggleSilencer()
    }
    const key = (k: string) => Number(control.down(k))
    const x = key('KeyD') - key('KeyA') + control.x,
      z = key('KeyS') - key('KeyW') + control.y
    const speed =
      w.gun.speed *
      (key('slow')
        ? 0.32
        : key('run')
          ? 1
          : 0.69 +
            0.31 * clamp((Math.hypot(control.x, control.y) - 0.58) / 0.38))
    const jump = control.take('jump')
    const hpBeforeMove = player.hp
    if (playing)
      player.move(
        x,
        z,
        yaw,
        speed,
        control.down('duck') || control.touchDuck,
        jump,
        jump && boostAvailable(),
      )
    if (player.hp < hpBeforeMove) {
      life.received += hpBeforeMove - player.hp
      life.source = 'Падение'
    }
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
          wantsBoost: control.down('duck') || control.touchDuck,
          onTag: tagPlayer,
          onShot: (bot) => {
            const dx = bot.position.x - camera.position.x,
              dz = bot.position.z - camera.position.z
            const d = Math.max(1, Math.hypot(dx, dz))
            if (d < 32)
              fireSound(bot.gun, false, false, {
                gain: (0.39 * (1 - d / 32)) / (1 + d * 0.065),
                pan: (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d,
              })
          },
        },
        {
          mode: battle ? 'tdm' : 'match',
          phase: match.phase,
          round: match.round,
          objective: match.objective,
          carrierId: classic?.carrierId ?? null,
          droppedBomb: classic?.droppedBomb ?? null,
          blocksSight: (a, b) => utility.blocksSight(a, b),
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
        setScope(false)
        utility.clearPlayerFlash()
        radarVisible.clear()
        ui.resetRadar()
        control.clear()
        document.dispatchEvent(new Event('qasr-pause'))
      }
      const next = chooseSpectator(
        botGroup.bots,
        selectedTeam,
        spectator?.id ?? null,
        advance,
      )
      if (next !== spectator) {
        spectator = next
        if (next) {
          yaw = next.actor.model.rotation.y + Math.PI
          pitch = 0
          w.recoil.reset()
          view.lagX = view.lagY = 0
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
        (feet + 1.64 - player.duck * 0.52 - eye) * (player.ground ? 0.43 : 0.88)
      camera.position.set(
        pos.x,
        eye -
          player.landingDip +
          0.0025 * player.bob * Math.sin(player.phase * 2),
        pos.z,
      )
    }
    camera.rotation.set(
      clamp(pitch + w.recoil.cameraPitch, -1.5, 1.5),
      yaw + w.recoil.cameraYaw,
      0,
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
    const usingObjective =
      !!classic &&
      ui.actionHeld &&
      player.ground &&
      classic.canInteract(participant())
    if (!dead && !usingObjective) {
      if (alt && w.slot === 2) shoot(true)
      else if (tap || (w.gun.mode === 'auto' && control.down('fire')))
        shoot(false)
    }
    const grenade = ui.takeUtility()
    if (grenade && !dead && !usingObjective) useUtility(grenade)
    // Arcade virtual effects only; teammates are protected, including after the owner's elimination.
    utility.tick(
      step,
      utility.hasActive
        ? [
            {
              id: 'player',
              position: camera.position,
              alive: player.hp > 0,
              onDamage: (points: number) => tagPlayer(points),
            },
            ...actors().map((actor, index) => {
              const bot = botGroup?.bots.find((b) => b.actor === actor)
              const at = actor.model.position,
                target = new V(at.x, at.y + 1.1, at.z)
              return {
                id: bot?.id ?? 'target-' + index,
                position: target,
                alive: actor.hp > 0,
                onFlash: (seconds: number) => bot?.flash(seconds),
                onDamage: (points: number, owner: string | number) => {
                  if (
                    (match &&
                      match.phase !== 'live' &&
                      match.phase !== 'planted') ||
                    (bot && bot.team === selectedTeam && owner === 'player')
                  )
                    return
                  const part = actor.parts.find((p) => p.zone === 'Корпус')
                  if (!part || actor.hp <= 0) return
                  const hp = actor.hp
                  actor.damage(part, points, new V(0, 1, 0))
                  if (owner === 'player') {
                    const dealt = hp - Math.max(0, actor.hp)
                    stats.damage += dealt
                    if (player.hp > 0) {
                      life.dealt += dealt
                      feedback(actor.hp <= 0, false)
                    }
                  }
                  if (match && actor.hp <= 0 && owner === 'player')
                    stats.kills++
                },
              }
            }),
          ]
        : [],
    )
    const flash = document.getElementById('utility-flash')
    if (flash) utility.paintFlash(flash)
    fx.update(step)
    if (match && botGroup) {
      if (player.hp <= 0) {
        player.capsule.setEnabled(false)
        if (aliveAtStart && match.phase !== 'match-end') {
          stats.deaths++
          reportDeath()
        }
      }
      const before = match.phase
      if (match.tick(step, roster())) resetRound()
      if (
        classic &&
        before !== match.phase &&
        match.phase === 'round-end' &&
        match.winner !== null
      )
        for (const bot of botGroup.bots) bot.shop.reward(match.winner)
      if (battle) respawnReady()
      finishStats()
      const marker = match.objective ?? classic?.droppedBomb
      objectiveMarker.visible = !!marker
      if (marker) {
        const { x, z } = marker
        objectiveMarker.position.set(
          x,
          qasrFloorAt(x, z) - objectiveVisualBase + 0.02,
          z,
        )
        objectiveMarker.rotation.y = time * 1.2
      }
    }
  }
  // Only enemies directly visible inside the player's camera field ever
  // become fresh radar observations. Hidden positions never reach radar state.
  function updateRadarSight() {
    if (!botGroup || player.hp <= 0) {
      radarVisible.clear()
      return
    }
    if (time - radarAt < 0.085) return
    radarAt = time
    radarVisible.clear()
    if (utility.flashLevel > 0.4) return
    const v = new V()
    for (const bot of botGroup.bots) {
      if (!bot.alive || bot.team === selectedTeam) continue
      const at = bot.position
      for (const h of [1.35 - bot.duck * 0.52, 0.75 - bot.duck * 0.2]) {
        const target = new V(at.x, at.y + h, at.z)
        v.copy(target).project(camera)
        if (v.z < -1 || v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1)
          continue
        if (
          !qasrLineClear(camera.position, target) ||
          utility.blocksSight(camera.position, target)
        )
          continue
        radarVisible.set(bot.id, { x: at.x, z: at.z })
        break
      }
    }
  }
  function hud() {
    const text = (id: string, v: string | number) => {
      const o = el(id)
      if (o.textContent !== String(v)) o.textContent = String(v)
    }
    const dead = !!match && player.hp <= 0
    const holdingBomb =
      !dead &&
      classic?.interaction?.owner === 'player' &&
      classic.interaction.kind === 'plant'
    const reward = match?.phase === 'match-end' ? stats.reward : null
    const rewardPanel = el('match-reward')
    rewardPanel.hidden = !reward
    if (reward) {
      text('reward-silver', '+' + reward.silver + ' S')
      text('reward-xp', '+' + reward.xp + ' XP')
      text(
        'reward-level',
        reward.level > reward.previousLevel
          ? 'Новый уровень: ' + reward.level
          : '',
      )
      text(
        'reward-progress',
        'УР. ' +
          reward.level +
          ' · ' +
          reward.levelXp +
          '/' +
          reward.nextLevelXp +
          ' XP',
      )
      el('reward-progress-bar').style.width =
        100 * Math.min(1, reward.levelXp / Math.max(1, reward.nextLevelXp)) +
        '%'
      text(
        'reward-crate',
        reward.regularCrates ? 'Ящики: +' + reward.regularCrates : '',
      )
    }
    updateSpectatorControls(dead)
    text('hp', player.hp)
    text('armor', Math.max(player.armor, helmet))
    updateRadarSight()
    text('rounds', dead || holdingBomb || w.slot === 2 ? '' : w.mag.ammo)
    text(
      'reserve',
      dead || holdingBomb || w.slot === 2 ? '' : '/ ' + w.mag.reserve,
    )
    text(
      'name',
      dead
        ? spectator
          ? 'НАБЛЮДЕНИЕ'
          : 'ВНЕ ИГРЫ'
        : holdingBomb
          ? 'БОМБА'
          : w.gun.name + (w.gun.id === 'usp' && w.silencer ? ' · S' : ''),
    )
    el('alt').style.display =
      dead || !(w.gun.scoped || w.gun.id === 'usp' || w.slot === 2)
        ? 'none'
        : ''
    el('alt').setAttribute(
      'aria-label',
      w.gun.scoped
        ? 'Прицел'
        : w.slot === 2
          ? 'Альтернативное действие'
          : 'Глушитель',
    )
    el('alt').classList.toggle('active', scoped || w.adjustingSilencer)
    el('sight').style.visibility = scoped || holdingBomb ? 'hidden' : ''
    fireButton.style.display = dead && !spectator ? 'none' : ''
    control.updateReloadButton(
      canReload(w),
      w.action === 'reload' || w.action === 'inspect',
    )
    el('bar').style.width =
      (!dead && w.action === 'reload' ? w.progress * 100 : 0) + '%'
    text('hit', !dead && hit > 0 ? '+' : '')
    if (dead) {
      text(
        'toast',
        match?.phase === 'match-end'
          ? 'Матч завершён · новое начало в меню'
          : battle
            ? 'Возрождение: ' +
              Math.ceil(battle.respawnIn('player') ?? 0) +
              ' с'
            : spectator
              ? 'Союзник ' + (spectator.slot + 1) + ' · огонь / ЛКМ — следующий'
              : 'Вы вне игры · ждите следующий раунд',
      )
    } else if (toast <= 0) text('toast', '')
    el('sight').style.setProperty(
      '--gap',
      5 +
        ((spread() + w.gun.pelletSpread) * innerHeight) /
          (2 * Math.tan((camera.fov * Math.PI) / 360)) +
        'px',
    )
    control.updateWeaponWheel(
      w.loadout.map((gun, i) => ({
        id: gun.id,
        name: gun.name,
        category: gun.category,
        ammo: w.mags[i].ammo,
        reserve: w.mags[i].reserve,
        available: !(match && i === 0 && !match.ownedRifle),
      })),
      w.slot,
      !dead && !holdingBomb && canPlay() && !ui.paused,
    )
    const p = participant()
    ui.update({
      mode,
      team: equipmentTeam(),
      hasBomb: classic?.carrierId === 'player',
      droppedBomb: selectedTeam === 1 ? (classic?.droppedBomb ?? null) : null,
      ownedItems: classic ? [...classic.ownedItems] : [],
      utilityInventory: utilitiesHeld(),
      boostAvailable: boostAvailable(),
      boostLabel: 'Прыжок с помощью союзника',
      helmet,
      vest: player.armor,
      hasKit: classic?.ownedKit ?? false,
      scoreLimit: battle ? TEAM_BATTLE_RULES.scoreLimit : undefined,
      frags: stats.kills,
      deaths: stats.deaths,
      respawnIn: battle?.respawnIn('player') ?? undefined,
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
          x:
            bot.team === selectedTeam
              ? bot.position.x
              : (radarVisible.get(bot.id)?.x ?? 0),
          z:
            bot.team === selectedTeam
              ? bot.position.z
              : (radarVisible.get(bot.id)?.z ?? 0),
          alive: bot.actor.hp > 0,
          visible: bot.team === selectedTeam || radarVisible.has(bot.id),
        })) ?? [],
    })
  }
  let last = performance.now(),
    acc = 0,
    frames = 0,
    start = last,
    fpsSampleActive = false,
    resetElapsed = false
  // The actual mobile rotate overlay prevents input. Treat it and a
  // backgrounded tab as offline pauses rather than silently running rounds.
  const portraitOverlay = matchMedia(
    '(orientation: portrait) and (hover: none)',
  )
  const externallyPaused = () => document.hidden || portraitOverlay.matches
  const suspendBoundary = () => {
    // Drop accumulated time and every held contact on both entry and return;
    // a resumed animation frame must not catch up time spent away.
    resetElapsed = true
    fpsSampleActive = false
    el('fps').textContent = '— FPS'
    shadowCadence.reset()
    acc = 0
    control.clear()
    document.dispatchEvent(new Event('qasr-pause'))
    if (match?.interaction?.owner === 'player') match.cancelInteraction()
  }
  portraitOverlay.addEventListener('change', suspendBoundary)
  document.addEventListener('visibilitychange', suspendBoundary)
  function frame(now: number) {
    if (returningHome) return
    requestAnimationFrame(frame)
    if (resetElapsed) {
      // Ignore time spent away in the FPS window as well as simulation time.
      start = now
      frames = 0
    }
    const dt = resetElapsed ? 0 : clamp((now - last) / 1000, 0, 0.16)
    resetElapsed = false
    last = now
    if (ui.takeHome()) return goHome()
    if (result.open) {
      if (!externallyPaused()) leaveIn = Math.max(0, leaveIn - dt)
      el('leave-seconds').textContent = '· ' + Math.ceil(leaveIn) + ' с'
      if (!leaveIn) goHome()
      return
    }
    const buy = ui.takeBuy()
    if (buy) purchase(buy)
    if (menu.open || ui.paused || externallyPaused()) {
      if (match?.interaction?.owner === 'player') match.cancelInteraction()
      hud()
      shadowCadence.reset()
      acc = 0
      start = now
      frames = 0
      fpsSampleActive = false
      el('fps').textContent = '— FPS'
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
      if (match?.phase === 'match-end') {
        acc = 0
        hud()
        showResult()
        return
      }
    }
    const planting =
      classic?.interaction?.owner === 'player' &&
      classic.interaction.kind === 'plant'
    if (planting) setScope(false)
    view.showObjective(!!planting)
    view.showUtility(
      !planting && canTag() && !scoped && !w.action && !control.down('fire')
        ? ui.utilityPreview
        : null,
    )
    view.update(w, player, time, match ? selectedTeam : control.team)
    hud()
    renderer.clear()
    const observed =
      match && player.hp <= 0 ? spectator?.actor.model : undefined
    // Avoid seeing the observed ally's head from inside their camera;
    // visibility is restored after this frame (no change to game state).
    const visible = observed?.visible
    if (observed) observed.visible = false
    try {
      if (botGroup)
        cityLighting?.contacts(botGroup.bots, camera.position, observed)
      if (bakeCity) cityLighting?.beginStaticPass()
      renderer.shadowMap.needsUpdate = bakeCity || shadowCadence.next(quality)
      renderer.render(scene, camera)
    } finally {
      cityLighting?.finishFrame()
      bakeCity = false
      if (observed) observed.visible = visible!
    }
    renderer.clearDepth()
    if (player.hp > 0 && !scoped) renderer.render(view.scene, view.camera)
    if (!fpsSampleActive) {
      fpsSampleActive = true
      start = now
      frames = 0
    } else frames++
    if (fpsSampleActive && now - start >= 1000) {
      const fps = Math.max(1, Math.round((1000 * frames) / (now - start)))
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
  resetRound()
  // Training links pass through the same catalogue and team checks as
  // the armory. Never apply a URL item to either match or after a reset.
  if (mode === 'training') {
    const requested = new URLSearchParams(location.search).get('weapon')
    if (requested && weaponById(requested)) purchase(requested)
  }
  el('loading').remove()
  hud()
  requestAnimationFrame(frame)
}
