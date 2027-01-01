import { armoryIconUrl } from './armory-icons'
import { el, menu, type Controls } from './input'
import { RadarMemory } from './radar'
import { ArmoryPanel } from './armory-ui'
import { RadialWheel } from './radial-wheel'
import { utilityWheelIcon } from './wheel-icons'
import { UTILITY_DEFS, utilityById, type UtilityId } from './utility-catalog'
import { QASR_OUTLINE } from './qasr-layout'

export type QasrMode = 'training' | 'match' | 'tdm'
export type QasrTeam = 0 | 1
export type QasrBuy = string
export type QasrHudState = {
  mode: QasrMode
  team: QasrTeam
  phase: 'buy' | 'live' | 'planted' | 'round-end' | 'match-end'
  round: number
  time: number
  scores: readonly [number, number]
  alive: readonly [number, number]
  money: number
  buyAvailable: boolean
  ownedRifle: boolean
  ownedItems?: readonly string[]
  utilityInventory?: Readonly<Partial<Record<string, number>>>
  hasBomb?: boolean
  droppedBomb?: { x: number; z: number } | null
  hasKit?: boolean
  helmet?: number | boolean
  vest?: number | boolean
  boostAvailable?: boolean
  boostLabel?: string
  ownedArmor?: boolean
  boughtAmmo?: boolean
  frags?: number
  deaths?: number
  respawnIn?: number | null
  scoreLimit?: number
  canInteract: boolean
  interaction: { kind: 'plant' | 'defuse'; progress: number } | null
  objective: { site: 'a' | 'b'; x: number; z: number } | null
  message: string
  player: { x: number; z: number; yaw: number; alive: boolean }
  bots: readonly {
    id: string | number
    visible?: boolean
    x: number
    z: number
    team: QasrTeam
    alive: boolean
  }[]
}

type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number }
type Zone = { id: string; label: string; x: number; z: number; radius: number }
type Footprint = {
  x: number
  z: number
  w: number
  d: number
  y?: number
  kind?: string
}
export type QasrUIOptions = {
  mode: QasrMode
  team: QasrTeam
  startOnHome: boolean
  start: (mode: QasrMode, team: QasrTeam) => void
  control: Controls
  bounds: Bounds
  zones: readonly Zone[]
  solids?: readonly Footprint[]
  walkways?: readonly Footprint[]
}
const text = (node: HTMLElement, value: string | number) => {
  const next = String(value)
  if (node.textContent !== next) node.textContent = next
}
const hide = (node: HTMLElement, hidden: boolean) => {
  if (node.hidden !== hidden) node.hidden = hidden
}
const selected = (button: HTMLElement, value: boolean) => {
  button.classList.toggle('selected', value)
  button.setAttribute('aria-pressed', String(value))
}
const phaseNames: Record<QasrHudState['phase'], string> = {
  buy: 'ПОДГОТОВКА',
  live: 'РАУНД',
  planted: 'ЦЕЛЬ АКТИВНА',
  'round-end': 'РАУНД ЗАВЕРШЁН',
  'match-end': 'МАТЧ ЗАВЕРШЁН',
}
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value))

// Draw static map geometry once. Only the small marker layer refreshes (at most 10 Hz).
class MiniMap {
  private base = document.createElement('canvas')
  private scale: number
  private xOffset: number
  private zOffset: number
  private bounds: Bounds
  private memory = new RadarMemory()
  private lastDraw = -Infinity
  private lastTag = ''
  constructor(
    private canvas: HTMLCanvasElement,
    { bounds, zones, solids = [], walkways = [] }: QasrUIOptions,
  ) {
    this.bounds = bounds
    this.base.width = canvas.width
    this.base.height = canvas.height
    const width = Math.max(1, bounds.maxX - bounds.minX)
    const depth = Math.max(1, bounds.maxZ - bounds.minZ)
    this.scale = Math.min(
      (canvas.width - 18) / width,
      (canvas.height - 18) / depth,
    )
    this.xOffset = (canvas.width - width * this.scale) * 0.5
    this.zOffset = (canvas.height - depth * this.scale) * 0.5
    const ctx = this.base.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#172831'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const outline = () => {
      ctx.beginPath()
      for (let i = 0; i < QASR_OUTLINE.length; i++) {
        const p = QASR_OUTLINE[i],
          x = this.x(p.x),
          y = this.z(p.z)
        if (!i) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
    }
    ctx.save()
    outline()
    ctx.fillStyle = '#907f60'
    ctx.fill()
    ctx.clip()
    const footprint = ({ x, z, w, d }: Footprint, fill: string) => {
      ctx.fillStyle = fill
      ctx.fillRect(
        this.x(x - w * 0.5),
        this.z(z - d * 0.5),
        w * this.scale,
        d * this.scale,
      )
    }
    for (const tile of walkways) footprint(tile, '#938263')
    for (const obstacle of solids) {
      if ((obstacle.y ?? 0) >= 2.6 && obstacle.kind === 'arch') continue
      footprint(
        obstacle,
        obstacle.kind === 'step' || obstacle.kind === 'terrace'
          ? '#ab976d'
          : obstacle.kind === 'cover' || obstacle.kind === 'column'
            ? '#3d4c4a'
            : '#263943',
      )
    }
    ctx.restore()
    outline()
    ctx.strokeStyle = '#e9d39c80'
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.font = 'bold 21px Arial'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const zone of zones) {
      if (!['a', 'b', 'mid', 'ct', 't'].includes(zone.id)) continue
      const label = zone.id.toUpperCase()
      ctx.beginPath()
      ctx.arc(
        this.x(zone.x),
        this.z(zone.z),
        Math.min(20, Math.max(10, zone.radius * this.scale)),
        0,
        Math.PI * 2,
      )
      ctx.fillStyle =
        zone.id === 'ct'
          ? '#2676a28c'
          : zone.id === 't'
            ? '#bd7f388c'
            : '#d7bc718c'
      ctx.fill()
      ctx.fillStyle = '#fff6db'
      ctx.strokeStyle = '#203238'
      ctx.lineWidth = 4.5
      ctx.strokeText(label, this.x(zone.x), this.z(zone.z))
      ctx.fillText(label, this.x(zone.x), this.z(zone.z))
    }
    canvas.getContext('2d')?.drawImage(this.base, 0, 0)
  }
  private x(value: number) {
    return this.xOffset + (value - this.bounds.minX) * this.scale
  }
  private z(value: number) {
    return this.zOffset + (value - this.bounds.minZ) * this.scale
  }
  preview(canvas: HTMLCanvasElement) {
    canvas
      .getContext('2d')
      ?.drawImage(this.base, 0, 0, canvas.width, canvas.height)
  }
  reset() {
    this.memory.reset()
    this.lastDraw = -Infinity
  }
  render(state: QasrHudState) {
    // Capture sightings even on frames when the canvas drawing is throttled.
    const marks = this.memory.observe(
      state.round,
      state.team,
      state.player.alive,
      state.bots,
    )
    const tag = `${state.phase}:${state.round}:${state.player.alive}:${state.objective?.site ?? ''}:${state.alive.join(',')}`
    const now = performance.now()
    if (tag === this.lastTag && now - this.lastDraw < 100) return
    this.lastTag = tag
    this.lastDraw = now
    const ctx = this.canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(this.base, 0, 0)
    const xy = (x: number, z: number): [number, number] => [
      clamp(this.x(x), 6, this.canvas.width - 6),
      clamp(this.z(z), 6, this.canvas.height - 6),
    ]
    for (const mark of marks) {
      const [x, y] = xy(mark.x, mark.z)
      ctx.beginPath()
      ctx.arc(x, y, mark.kind === 'ally' ? 4.8 : 6.1, 0, Math.PI * 2)
      if (mark.kind === 'last') {
        // Ring only: its center shows the actual static map underneath.
        ctx.strokeStyle = '#ff5a63'
        ctx.lineWidth = 2.3
        ctx.stroke()
      } else {
        ctx.fillStyle = mark.kind === 'ally' ? '#6fdcf2' : '#ff4855'
        ctx.fill()
        ctx.strokeStyle = '#112029'
        ctx.lineWidth = 2.1
        ctx.stroke()
      }
    }
    if (
      state.team === 1 &&
      state.droppedBomb &&
      Number.isFinite(state.droppedBomb.x + state.droppedBomb.z)
    ) {
      const [x, y] = xy(state.droppedBomb.x, state.droppedBomb.z)
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.PI / 4)
      ctx.strokeStyle = '#ffdf86'
      ctx.lineWidth = 2
      ctx.strokeRect(-4, -4, 8, 8)
      ctx.restore()
    }
    if (
      state.objective &&
      Number.isFinite(state.objective.x + state.objective.z)
    ) {
      const [x, y] = xy(state.objective.x, state.objective.z)
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.PI / 4)
      ctx.fillStyle = '#fbe49f'
      ctx.fillRect(-4, -4, 8, 8)
      ctx.strokeStyle = '#2c3226'
      ctx.strokeRect(-4, -4, 8, 8)
      ctx.restore()
    }
    if (Number.isFinite(state.player.x + state.player.z + state.player.yaw)) {
      const [x, y] = xy(state.player.x, state.player.z)
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(-state.player.yaw)
      ctx.beginPath()
      ctx.moveTo(0, -10)
      ctx.lineTo(7, 7)
      ctx.lineTo(0, 3)
      ctx.lineTo(-7, 7)
      ctx.closePath()
      ctx.fillStyle = state.player.alive ? '#ffffff' : '#9a9a9a'
      ctx.fill()
      ctx.strokeStyle = '#111c23'
      ctx.lineWidth = 2.4
      ctx.stroke()
      ctx.restore()
    }
  }
}

export class QasrUI {
  private home = el('qasr-home')
  private shop = el('qasr-buy') as HTMLDialogElement
  private map: MiniMap
  private panel: ArmoryPanel
  private freeBuy = el('free-armory') as HTMLButtonElement
  private utilityWheel!: RadialWheel
  private utilitySelected: UtilityId | null = null
  private utilityRequested: UtilityId | null = null
  private throwPointer: number | null = null
  private utilityOptions: UtilityId[] = []
  private beltKey = ''
  private utilityBelt = el('utility-belt')
  private bombSlot = el('bomb-slot') as HTMLButtonElement
  private matchOnly = Array.from(
    document.querySelectorAll<HTMLElement>('.qasr-match-only'),
  )
  private buyButton = el('buy-button') as HTMLButtonElement
  private actionButton = el('objective-action') as HTMLButtonElement
  private homeMode: QasrMode = 'match'
  private homeTeam: QasrTeam
  private portraitTeam: QasrTeam | null = null
  private startRequested = false
  private homeRequested = false
  private buyRequested: QasrBuy | null = null
  private actionRequested = false
  private actionPointer = new Set<number>()
  private actionKey = false
  private lastPause = false
  private matchState: QasrHudState | null = null
  constructor(private options: QasrUIOptions) {
    this.homeTeam = options.team
    this.homeMode = options.startOnHome ? 'match' : options.mode
    ;(el('team') as HTMLSelectElement).selectedIndex = options.team
    this.map = new MiniMap(el('qasr-minimap') as HTMLCanvasElement, options)
    this.map.preview(el('home-map') as HTMLCanvasElement)
    hide(this.home, !options.startOnHome)
    document.body.classList.toggle('qasr-home', options.startOnHome)
    document.body.classList.toggle(
      'qasr-match',
      options.mode !== 'training' && !options.startOnHome,
    )
    this.matchOnly.forEach((node) =>
      hide(
        node,
        options.startOnHome ||
          options.mode === 'training' ||
          (options.mode === 'tdm' &&
            node.classList.contains('qasr-objective-only')),
      ),
    )
    hide(this.actionButton, true)
    this.buyButton.disabled = true
    ;(el('team') as HTMLSelectElement).disabled =
      !options.startOnHome && options.mode !== 'training'
    el('reset').textContent =
      options.mode !== 'training'
        ? 'Начать матч заново'
        : 'Восстановить полигон'
    const choose = (mode: QasrMode) => {
      this.homeMode = mode
      this.renderHome()
    }
    const team = (value: QasrTeam) => {
      this.homeTeam = value
      const field = el('team') as HTMLSelectElement
      field.selectedIndex = value
      field.dispatchEvent(new Event('input'))
      this.renderHome()
    }
    el('home-match').onclick = () => choose('match')
    el('home-tdm').onclick = () => choose('tdm')
    el('home-training').onclick = () => choose('training')
    el('home-ct').onclick = () => team(0)
    el('home-t').onclick = () => team(1)
    const modePicker = el('home-mode-picker') as HTMLDialogElement
    const closePicker = () => {
      if (modePicker.open) modePicker.close()
    }
    el('home-play').onclick = () => {
      if (this.home.hidden || modePicker.open || menu.open) return
      this.options.control.clear()
      this.renderHome()
      modePicker.showModal()
    }
    el('home-confirm-play').onclick = () => {
      if (!modePicker.open || this.home.hidden) return
      closePicker()
      this.startRequested = true
      requestAnimationFrame(() =>
        this.options.start(this.homeMode, this.homeTeam),
      )
      this.options.control.clear()
    }
    el('home-mode-back').onclick = el('home-mode-close').onclick = closePicker
    modePicker.addEventListener('close', () => {
      this.options.control.clear()
      if (!this.home.hidden && !this.startRequested)
        el('home-play').focus({ preventScroll: true })
    })
    el('home-options').onclick = () => el('options').click()
    el('home-return').onclick = () => {
      this.homeRequested = true
      if (menu.open) menu.close()
      this.options.control.clear()
      this.clearAction()
    }
    el('options').addEventListener('click', () => this.syncPause())
    menu.addEventListener('toggle', () => this.syncPause())
    menu.addEventListener('close', () => {
      this.clearAction()
      if (options.startOnHome) {
        this.homeTeam =
          (el('team') as HTMLSelectElement).selectedIndex === 1 ? 1 : 0
        this.renderHome()
      }
      this.syncPause()
    })
    this.panel = new ArmoryPanel((id) => {
      if (!this.armoryAvailable()) return
      this.buyRequested = id
      this.shop.close()
      this.syncPause()
    })
    this.buyButton.onclick = this.freeBuy.onclick = () => this.openBuy()
    el('buy-close').onclick = () => this.shop.close()
    this.utilityWheel = new RadialWheel(
      el('utility-select') as HTMLButtonElement,
      el('utility-list'),
      'ГРАНАТЫ',
      'utility',
      (id) => {
        if (this.utilityOptions.includes(id as UtilityId))
          this.setUtility(id as UtilityId)
      },
      () => !this.paused && !this.utilityBelt.hidden,
    )
    const throwButton = el('utility-throw') as HTMLButtonElement
    throwButton.onpointerdown = (event) => {
      if (
        event.button !== 0 ||
        throwButton.disabled ||
        this.paused ||
        this.throwPointer !== null
      )
        return
      this.throwPointer = event.pointerId
    }
    const releaseThrow = (event: PointerEvent) => {
      if (event.pointerId === this.throwPointer) this.throwPointer = null
    }
    window.addEventListener('pointerup', releaseThrow, true)
    window.addEventListener('pointercancel', releaseThrow, true)
    throwButton.addEventListener('lostpointercapture', releaseThrow)
    throwButton.onclick = () => this.queueUtility()
    this.shop.addEventListener('close', () => this.syncPause())
    this.shop.addEventListener('cancel', () => this.clearAction())
    const startAction = (event: PointerEvent) => {
      if (this.paused || this.actionButton.hidden || event.button > 0) return
      event.preventDefault()
      this.actionPointer.add(event.pointerId)
      this.actionRequested = true
      ;(event.currentTarget as HTMLButtonElement).setPointerCapture(
        event.pointerId,
      )
      this.actionButton.classList.add('active')
    }
    const release = (event: PointerEvent) => {
      this.actionPointer.delete(event.pointerId)
      this.actionButton.classList.toggle('active', this.actionHeld)
    }
    for (const button of [this.actionButton, this.bombSlot]) {
      button.onpointerdown = startAction
      button.onpointerup =
        button.onpointercancel =
        button.onlostpointercapture =
          release
    }
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.repeat || this.paused) return
        if (event.code === 'KeyB' && this.armoryAvailable()) {
          event.preventDefault()
          this.openBuy()
        }
        if (event.code === 'KeyG' && !this.utilityBelt.hidden) {
          event.preventDefault()
          this.queueUtility()
        }
        if (
          event.code === 'Digit4' &&
          !this.utilityBelt.hidden &&
          this.utilityOptions.length
        ) {
          event.preventDefault()
          const index = this.utilitySelected
            ? this.utilityOptions.indexOf(this.utilitySelected)
            : -1
          this.setUtility(
            this.utilityOptions[(index + 1) % this.utilityOptions.length],
          )
        }
        if (event.code === 'KeyE' && !this.actionButton.hidden) {
          event.preventDefault()
          this.actionKey = this.actionRequested = true
          this.actionButton.classList.add('active')
        }
      },
      true,
    )
    window.addEventListener('keyup', (event) => {
      if (event.code !== 'KeyE') return
      this.actionKey = false
      this.actionButton.classList.toggle('active', this.actionHeld)
    })
    window.addEventListener('blur', () => this.clearAction())
    // External game suspensions (rotation, background, respawn) use the
    // same input-clear event as the modal controls.
    document.addEventListener('qasr-pause', () => this.clearAction())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearAction()
    })
    this.renderHome()
    this.syncPause()
  }
  get paused() {
    return !this.home.hidden || menu.open || this.shop.open
  }
  get actionHeld() {
    return (
      !this.paused &&
      !this.actionButton.hidden &&
      (this.actionKey || this.actionPointer.size > 0)
    )
  }
  takeHome() {
    const value = this.homeRequested
    this.homeRequested = false
    return value
  }
  takeBuy() {
    const value = this.buyRequested
    this.buyRequested = null
    return value
  }
  takeAction() {
    const value = this.actionRequested
    this.actionRequested = false
    return value
  }
  resetRadar() {
    this.map.reset()
  }
  get utilityPreview() {
    // Keep throw-on-release semantics. Holding the button shows the selected
    // item; cancelling the contact never consumes inventory.
    return this.throwPointer !== null &&
      !this.utilityBelt.hidden &&
      !this.paused
      ? this.utilitySelected
      : null
  }
  takeUtility() {
    const id = this.utilityRequested
    this.utilityRequested = null
    return id
  }
  private queueUtility() {
    const s = this.matchState,
      id = this.utilitySelected
    if (
      !id ||
      !s ||
      this.paused ||
      this.utilityBelt.hidden ||
      (el('utility-throw') as HTMLButtonElement).disabled ||
      !(s.utilityInventory?.[id] ?? 0)
    )
      return
    this.utilityRequested = id
    this.closeUtilityList()
  }
  private closeUtilityList() {
    this.utilityWheel?.cancel()
  }
  private setUtility(id: UtilityId) {
    this.utilitySelected = id
    this.closeUtilityList()
    text(el('utility-name'), utilityById(id)?.name ?? id)
    el('utility-select')
      .querySelector('path')
      ?.setAttribute('d', utilityWheelIcon[id])
    el('utility-select').setAttribute(
      'aria-label',
      'Выбор гранат. Сейчас: ' +
        (utilityById(id)?.name ?? id) +
        '. Удерживайте и проведите',
    )
    const s = this.matchState
    if (s) this.refreshBelt(s)
  }
  private refreshBelt(s: QasrHudState) {
    const ids = UTILITY_DEFS.filter(
      (d) => (s.utilityInventory?.[d.id] ?? 0) > 0,
    )
    const active =
      this.home.hidden &&
      s.player.alive &&
      !['round-end', 'match-end'].includes(s.phase)
    hide(this.utilityBelt, !active || !ids.length)
    const enabled =
      active && !this.paused && (s.phase === 'live' || s.phase === 'planted')
    if (!enabled) this.throwPointer = null
    ;(el('utility-throw') as HTMLButtonElement).disabled = !enabled
    const key = ids
      .map((d) => d.id + ':' + s.utilityInventory?.[d.id])
      .join('|')
    if (key !== this.beltKey) {
      this.beltKey = key
      this.utilityOptions = ids.map((d) => d.id)
      if (
        !this.utilitySelected ||
        !this.utilityOptions.includes(this.utilitySelected)
      )
        this.utilitySelected = ids[0]?.id ?? null
      if (this.utilitySelected) {
        text(
          el('utility-name'),
          utilityById(this.utilitySelected)?.name ?? this.utilitySelected,
        )
        el('utility-select')
          .querySelector('path')
          ?.setAttribute('d', utilityWheelIcon[this.utilitySelected])
      }
    }
    this.utilityWheel.setItems(
      ids.map((d) => ({
        id: d.id,
        name: d.name,
        detail: '×' + s.utilityInventory![d.id],
        icon: utilityWheelIcon[d.id],
        image: armoryIconUrl(d.id),
        available: true,
      })),
      this.utilitySelected ?? '',
      active && !this.paused,
    )
  }
  private clearAction() {
    this.throwPointer = null
    this.utilityRequested = null
    this.closeUtilityList()
    this.actionPointer.clear()
    this.actionKey = false
    this.actionRequested = false
    this.actionButton.classList.remove('active')
  }
  private syncPause() {
    const paused = this.paused
    document.body.classList.toggle('qasr-paused', paused)
    if (paused && !this.lastPause) {
      this.clearAction()
      this.options.control.clear()
      document.dispatchEvent(new Event('qasr-pause'))
      document.exitPointerLock?.()
    }
    this.lastPause = paused
  }
  private renderHome() {
    selected(el('home-match'), this.homeMode === 'match')
    selected(el('home-tdm'), this.homeMode === 'tdm')
    selected(el('home-training'), this.homeMode === 'training')
    selected(el('home-ct'), this.homeTeam === 0)
    selected(el('home-t'), this.homeTeam === 1)
    text(
      el('home-side-name'),
      this.homeTeam === 0 ? 'CT · СПЕЦНАЗ' : 'T · ТЕРРОРИСТЫ',
    )
    text(
      el('home-mode-name'),
      this.homeMode === 'match'
        ? '5 VS 5'
        : this.homeMode === 'tdm'
          ? 'TEAM DEATHMATCH'
          : 'TRAINING',
    )
    text(
      el('home-mode-description'),
      this.homeMode === 'tdm'
        ? 'Командная арена: 30 очков или 5 минут. Возрождение через 3 секунды.'
        : this.homeMode === 'training'
          ? 'Свободный полигон без таймера и ограничений.'
          : 'Песчаная крепость. Побеждает команда, выигравшая 5 раундов.',
    )
    this.home.dataset.mode = this.homeMode
    this.home.dataset.team = String(this.homeTeam)
    if (!this.options.startOnHome || this.portraitTeam === this.homeTeam) return
    this.portraitTeam = this.homeTeam
    const portrait = el('home-portrait') as HTMLImageElement
    const art = portrait.parentElement!
    const base = new URL(import.meta.env.BASE_URL, document.baseURI)
    const source = new URL(
      `qasr-${this.homeTeam === 0 ? 'ct' : 't'}.webp`,
      base,
    ).href
    hide(portrait, true)
    art.classList.remove('portrait-loaded')
    portrait.onload = () => {
      if (!portrait.naturalWidth || portrait.src !== source) return
      hide(portrait, false)
      art.classList.add('portrait-loaded')
    }
    portrait.onerror = () => {
      hide(portrait, true)
      art.classList.remove('portrait-loaded')
    }
    portrait.src = source
  }
  private armoryAvailable() {
    const s = this.matchState
    if (!this.home.hidden || !s || !s.player.alive) return false
    return s.mode === 'match' ? s.buyAvailable : s.phase === 'live'
  }
  private openBuy() {
    if (!this.armoryAvailable() || !this.matchState || this.paused) return
    this.panel.open(this.matchState)
    this.syncPause()
  }
  update(state: QasrHudState) {
    this.matchState = state
    this.syncPause()
    if (!this.home.hidden) return
    const available = this.armoryAvailable()
    if (this.shop.open) {
      if (!available) this.shop.close()
      else this.panel.refresh(state)
    }
    hide(this.freeBuy, state.mode === 'match' || !available)
    this.refreshBelt(state)
    const kit = !!state.hasKit
    const gear = [
      state.helmet ? 'Ш' : null,
      state.vest ? 'Б' : null,
      kit ? 'Набор' : null,
    ]
      .filter(Boolean)
      .join(' · ')
    const gearNode = el('gear-status')
    hide(gearNode, !gear)
    if (gear) text(gearNode, gear)
    const boost = el('boost-hint')
    hide(boost, !state.boostAvailable || !state.player.alive)
    if (state.boostAvailable) text(boost, state.boostLabel ?? 'Прыжок с опоры')
    if (state.mode === 'training') return
    const seconds = Number.isFinite(state.time)
      ? Math.max(0, Math.ceil(state.time))
      : 0
    text(
      el('round-timer'),
      `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
    )
    text(el('ct-score'), state.scores[0])
    text(el('t-score'), state.scores[1])
    text(el('ct-alive'), `${state.alive[0]}/5`)
    text(el('t-alive'), `${state.alive[1]}/5`)
    const teamBattle = state.mode === 'tdm'
    text(
      el('round-number'),
      teamBattle
        ? 'До ' + (state.scoreLimit ?? 30) + ' очков'
        : 'Раунд ' + state.round,
    )
    text(
      el('match-phase'),
      teamBattle && state.phase === 'live'
        ? 'КОМАНДНЫЙ БОЙ'
        : phaseNames[state.phase],
    )
    text(
      el('objective-label'),
      teamBattle
        ? `• ${state.frags ?? 0}/${state.deaths ?? 0}`
        : state.objective
          ? '• ' + state.objective.site.toUpperCase()
          : '',
    )
    text(
      el('qasr-message'),
      teamBattle && !state.player.alive && state.phase !== 'match-end'
        ? 'Возрождение через ' +
            Math.max(0, Math.ceil(state.respawnIn ?? 0)) +
            ' с'
        : state.message,
    )
    text(el('match-money'), '$' + state.money)
    this.buyButton.disabled = !state.buyAvailable
    hide(
      this.bombSlot,
      !(
        state.hasBomb &&
        state.team === 1 &&
        state.mode === 'match' &&
        state.player.alive
      ),
    )
    this.bombSlot.disabled = !state.canInteract
    hide(this.actionButton, !state.canInteract)
    if (
      !state.canInteract &&
      (this.actionKey || this.actionPointer.size || this.actionRequested)
    ) {
      this.actionPointer.clear()
      this.actionKey = this.actionRequested = false
      this.actionButton.classList.remove('active')
    }
    const kind =
      state.interaction?.kind ?? (state.team === 0 ? 'defuse' : 'plant')
    text(
      el('objective-action-label'),
      kind === 'defuse' ? 'Обезвредить' : 'Установить',
    )
    const percent =
      Math.round(clamp(state.interaction?.progress ?? 0, 0, 1) * 100) + '%'
    const progress = el('objective-action-progress')
    if (progress.style.width !== percent) progress.style.width = percent
    this.map.render(state)
  }
}
