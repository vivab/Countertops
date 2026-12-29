import { el, menu, type Controls } from './input'

export type QasrMode = 'training' | 'match'
export type QasrTeam = 0 | 1
export type QasrBuy = 'rifle' | 'armor' | 'ammo'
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
  ownedArmor?: boolean
  boughtAmmo?: boolean
  canInteract: boolean
  interaction: { kind: 'plant' | 'defuse'; progress: number } | null
  objective: { site: 'a' | 'b'; x: number; z: number } | null
  message: string
  player: { x: number; z: number; yaw: number; alive: boolean }
  bots: readonly {
    id: string | number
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
const costs: Record<QasrBuy, number> = { rifle: 1000, armor: 400, ammo: 200 }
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
    ctx.fillStyle = '#776c4f'
    ctx.fillRect(
      this.x(bounds.minX),
      this.z(bounds.minZ),
      width * this.scale,
      depth * this.scale,
    )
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
        obstacle.kind === 'cover' || obstacle.kind === 'column'
          ? '#3d4c4a'
          : '#263943',
      )
    }
    ctx.strokeStyle = '#e9d39c80'
    ctx.lineWidth = 1.5
    ctx.strokeRect(
      this.x(bounds.minX),
      this.z(bounds.minZ),
      width * this.scale,
      depth * this.scale,
    )
    ctx.font = 'bold 18px Arial'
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
      ctx.lineWidth = 3.2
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
  render(state: QasrHudState) {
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
    for (const bot of state.bots) {
      if (!bot.alive || !Number.isFinite(bot.x + bot.z)) continue
      const [x, y] = xy(bot.x, bot.z)
      ctx.beginPath()
      ctx.arc(x, y, 3.8, 0, Math.PI * 2)
      ctx.fillStyle = bot.team === state.team ? '#6fdcf2' : '#f39272'
      ctx.fill()
      ctx.strokeStyle = '#112029'
      ctx.lineWidth = 1.2
      ctx.stroke()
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
      ctx.moveTo(0, -7)
      ctx.lineTo(5, 5)
      ctx.lineTo(0, 3)
      ctx.lineTo(-5, 5)
      ctx.closePath()
      ctx.fillStyle = state.player.alive ? '#ffffff' : '#9a9a9a'
      ctx.fill()
      ctx.strokeStyle = '#111c23'
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.restore()
    }
  }
}

export class QasrUI {
  private home = el('qasr-home')
  private shop = el('qasr-buy') as HTMLDialogElement
  private map: MiniMap
  private matchOnly = Array.from(
    document.querySelectorAll<HTMLElement>('.qasr-match-only'),
  )
  private buyButton = el('buy-button') as HTMLButtonElement
  private actionButton = el('objective-action') as HTMLButtonElement
  private homeMode: QasrMode = 'match'
  private homeTeam: QasrTeam
  private portraitTeam: QasrTeam | null = null
  private startRequested: { mode: QasrMode; team: QasrTeam } | null = null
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
      options.mode === 'match' && !options.startOnHome,
    )
    this.matchOnly.forEach((node) =>
      hide(node, options.startOnHome || options.mode !== 'match'),
    )
    hide(this.actionButton, true)
    this.buyButton.disabled = true
    ;(el('team') as HTMLSelectElement).disabled =
      !options.startOnHome && options.mode === 'match'
    el('reset').textContent =
      options.mode === 'match' ? 'Начать матч заново' : 'Восстановить полигон'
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
    el('home-training').onclick = () => choose('training')
    el('home-ct').onclick = () => team(0)
    el('home-t').onclick = () => team(1)
    el('home-play').onclick = () => {
      this.startRequested = { mode: this.homeMode, team: this.homeTeam }
      this.options.control.clear()
    }
    el('home-options').onclick = () => el('options').click()
    el('home-nav-play').onclick = () => {
      hide(el('home-guide-panel'), true)
      el('home-guide').setAttribute('aria-expanded', 'false')
    }
    el('home-guide').onclick = () => {
      const panel = el('home-guide-panel')
      hide(panel, !panel.hidden)
      el('home-guide').setAttribute('aria-expanded', String(!panel.hidden))
    }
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
    this.buyButton.onclick = () => this.openBuy()
    el('buy-close').onclick = () => this.shop.close()
    for (const key of Object.keys(costs) as QasrBuy[]) {
      el('buy-' + key).onclick = () => {
        const button = el('buy-' + key) as HTMLButtonElement
        if (!this.matchState?.buyAvailable || button.disabled) return
        this.buyRequested = key
        this.shop.close()
        this.syncPause()
      }
    }
    this.shop.addEventListener('close', () => this.syncPause())
    this.shop.addEventListener('cancel', () => this.clearAction())
    this.actionButton.onpointerdown = (event) => {
      if (this.paused || this.actionButton.hidden || event.button > 0) return
      event.preventDefault()
      this.actionPointer.add(event.pointerId)
      this.actionRequested = true
      this.actionButton.setPointerCapture(event.pointerId)
      this.actionButton.classList.add('active')
    }
    const release = (event: PointerEvent) => {
      this.actionPointer.delete(event.pointerId)
      this.actionButton.classList.toggle('active', this.actionHeld)
    }
    this.actionButton.onpointerup =
      this.actionButton.onpointercancel =
      this.actionButton.onlostpointercapture =
        release
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.repeat || this.paused) return
        if (event.code === 'KeyB' && this.matchState?.buyAvailable) {
          event.preventDefault()
          this.openBuy()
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
  takeStart() {
    const value = this.startRequested
    this.startRequested = null
    return value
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
  private clearAction() {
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
    selected(el('home-training'), this.homeMode === 'training')
    selected(el('home-ct'), this.homeTeam === 0)
    selected(el('home-t'), this.homeTeam === 1)
    text(
      el('home-side-name'),
      this.homeTeam === 0 ? 'CT · СПЕЦНАЗ' : 'T · ТЕРРОРИСТЫ',
    )
    text(
      el('home-mode-name'),
      this.homeMode === 'match' ? '5 VS 5' : 'TRAINING',
    )
    this.home.dataset.team = String(this.homeTeam)
    if (!this.options.startOnHome || this.portraitTeam === this.homeTeam) return
    this.portraitTeam = this.homeTeam
    const portrait = el('home-portrait') as HTMLImageElement
    const art = portrait.parentElement!
    const base = new URL(import.meta.env.BASE_URL, document.baseURI)
    this.home.style.setProperty(
      '--qasr-poster-image',
      `url("${new URL('qasr-poster.webp', base).href}")`,
    )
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
  private openBuy() {
    if (!this.matchState?.buyAvailable || this.paused) return
    this.shop.showModal()
    this.syncPause()
  }
  update(state: QasrHudState) {
    this.matchState = state
    this.syncPause()
    if (state.mode !== 'match' || !this.home.hidden) return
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
    text(el('round-number'), 'Раунд ' + state.round)
    text(el('match-phase'), phaseNames[state.phase])
    text(
      el('objective-label'),
      state.objective ? '• ' + state.objective.site.toUpperCase() : '',
    )
    text(el('qasr-message'), state.message)
    text(el('match-money'), '$' + state.money)
    text(el('buy-money'), '$' + state.money)
    this.buyButton.disabled = !state.buyAvailable
    for (const key of Object.keys(costs) as QasrBuy[]) {
      ;(el('buy-' + key) as HTMLButtonElement).disabled =
        !state.buyAvailable ||
        state.money < costs[key] ||
        (key === 'rifle' && state.ownedRifle) ||
        (key === 'armor' && state.ownedArmor === true) ||
        (key === 'ammo' && state.boughtAmmo === true)
    }
    if (this.shop.open && !state.buyAvailable) this.shop.close()
    hide(this.actionButton, !state.canInteract)
    if (!state.canInteract) this.clearAction()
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
