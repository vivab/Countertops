import { mountHudEditor } from './hud-editor'
import { armoryIconUrl } from './armory-icons'
import { RadialWheel } from './radial-wheel'
import { weaponWheelIcon } from './wheel-icons'
import type { WeaponCategory } from './weapon-catalog'

export const el = (id: string) => document.getElementById(id)!
const field = (id: string) => el(id) as HTMLInputElement & HTMLSelectElement
// Browsers and embedded web views may deny persistent storage. Settings still
// work for the current session when persistence is not available.
function readSetting(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function writeSetting(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Persistence is optional, not part of gameplay.
  }
}
export const menu = el('menu') as HTMLDialogElement
const icons: Record<string, string> = {
  settings:
    'M4 6h6m4 0h6M4 12h11m4 0h1M4 18h2m4 0h10 M10 4h4v4h-4z M15 10h4v4h-4z M6 16h4v4H6z',
  fire: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 1v6m0 10v6M1 12h6m10 0h6M11 12h2',
  jump: 'M5 11l7-7 7 7M12 4v14M5 21h14',
  duck: 'M14 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M13 8l-7 5 9 1-4 7M13 8l2 3h6M6 13l-2 7h4',
  reload: 'M4 12a8 8 0 1 1 2 5M4 5v7h7',
  inspect: 'M2 12Q12 -2 22 12Q12 26 2 12 M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  alt: 'M4 7h16l-4-4M20 17H4l4 4',
  slow: 'M11 4a2 2 0 1 0 4 0a2 2 0 1 0-4 0M6 13l2-4 4-1 3 4h4M12 8l-2 6 5 3 1 5M10 14l-2 5-4 2',
}
type WeaponWheelEntry = {
  id: string
  name: string
  category: WeaponCategory
  ammo: number
  reserve: number
  available: boolean
}
const codes: Record<string, string> = {
  Space: 'jump',
  KeyR: 'reload',
  KeyF: 'inspect',
  KeyC: 'duck',
  ControlLeft: 'duck',
  AltLeft: 'slow',
  ShiftLeft: 'run',
  Digit1: '0',
  Digit2: '1',
  Digit3: '2',
  KeyT: 'reset',
}
export class Controls {
  held = new Set<string>()
  pressed = new Set<string>()
  dx = 0
  dy = 0
  x = 0
  y = 0
  touchDuck = false
  private weaponWheel!: RadialWheel
  private wheelTriggerTag = ''
  get sensitivity() {
    return +field('sens').value * 0.00022
  }
  get team() {
    return field('team').selectedIndex === 1 ? 1 : 0
  }
  get quality() {
    const index = field('quality').selectedIndex
    return index >= 0 && index < 3 ? index : 1
  }
  take = (k: string) => this.pressed.delete(k)
  down = (k: string) => this.held.has(k)
  press(k: string) {
    this.pressed.add(k)
    this.held.add(k)
  }
  clear() {
    this.weaponWheel?.cancel()
    this.held.clear()
    this.pressed.clear()
    this.x = this.y = this.dx = this.dy = 0
    el('stick').firstElementChild!.removeAttribute('style')
  }
  updateWeaponWheel(
    entries: readonly WeaponWheelEntry[],
    selected: number,
    enabled: boolean,
  ) {
    this.weaponWheel.setItems(
      entries.map((w, i) => ({
        id: String(i),
        name: w.available ? w.name : 'Основное',
        icon: weaponWheelIcon[w.category],
        image: w.available ? armoryIconUrl(w.id) : undefined,
        detail: w.available
          ? i === 2
            ? ''
            : w.ammo + ' / ' + w.reserve
          : 'Не куплено',
        available: w.available,
      })),
      String(selected),
      enabled,
    )
    const w = entries[selected]
    if (!w) return
    const key = w.name + '|' + w.category
    if (key !== this.wheelTriggerTag) {
      this.wheelTriggerTag = key
      const trigger = el('weapon-select')
      trigger
        .querySelector('path')
        ?.setAttribute('d', weaponWheelIcon[w.category])
      trigger.setAttribute(
        'aria-label',
        'Выбор оружия. Сейчас: ' + w.name + '. Удерживайте и проведите',
      )
      trigger.title = w.name
    }
  }
  updateReloadButton(reload: boolean, busy: boolean) {
    const button = el('reload')
    const icon = reload ? 'reload' : 'inspect'
    const label = reload ? 'Перезарядка' : 'Осмотр'
    if (button.dataset.icon !== icon) {
      button.dataset.icon = icon
      button.querySelector('path')?.setAttribute('d', icons[icon])
    }
    if (button.getAttribute('aria-label') !== label)
      button.setAttribute('aria-label', label)
    button.classList.toggle('active', busy)
  }
  constructor(canvas: HTMLCanvasElement) {
    const pointers = new Map<number, string>()
    const points = new Map<number, PointerEvent>()
    const keysDown = new Set<string>()
    const keyHeld = (action: string) =>
      Array.from(keysDown).some((code) => (codes[code] ?? code) === action)
    const portrait = matchMedia('(orientation: portrait) and (hover: none)')
    const blocked = () =>
      menu.open ||
      (el('result') as HTMLDialogElement).open ||
      document.hidden ||
      portrait.matches ||
      document.body.classList.contains('qasr-paused')
    const clearPointers = () => {
      this.clear()
      pointers.clear()
      points.clear()
      keysDown.clear()
    }
    document.addEventListener('qasr-pause', clearPointers)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearPointers()
    })
    const save = () => {
      document.body.classList.toggle('touch', field('touch').checked)
      document.body.style.setProperty(
        '--scale',
        String(+field('size').value / 100),
      )
      document.body.style.setProperty(
        '--opacity',
        String(1 - +field('alpha').value / 100),
      )
    }
    field('touch').checked = matchMedia('(pointer:coarse)').matches
    for (const f of menu.querySelectorAll('input,select') as NodeListOf<
      HTMLInputElement | HTMLSelectElement
    >) {
      const check = f instanceof HTMLInputElement && f.type === 'checkbox'
      const key = 'ct.' + f.id
      const value = readSetting(key)
      if (value !== null) {
        if (check) f.checked = value === 'true'
        else if (
          f instanceof HTMLSelectElement &&
          !Array.from(f.options).some((option) => option.value === value)
        ) {
          // Ignore stale settings rather than passing selectedIndex=-1 to WebGL.
          writeSetting(key, null)
        } else f.value = value
      }
      f.oninput = () => {
        writeSetting(key, check ? String(f.checked) : f.value)
        save()
      }
    }
    save()
    const pause = () => {
      clearPointers()
      document.exitPointerLock?.()
      menu.showModal()
    }
    el('options').onclick = pause
    el('reset').onclick = () => this.pressed.add('reset')
    window.addEventListener('blur', clearPointers)
    window.oncontextmenu = (e) => e.preventDefault()
    window.onkeydown = (e) => {
      if (blocked() || e.repeat) return
      if (e.code === 'Escape') {
        pause()
        return
      }
      if (e.code in codes) e.preventDefault()
      keysDown.add(e.code)
      this.press(codes[e.code] ?? e.code)
    }
    window.onkeyup = (e) => {
      keysDown.delete(e.code)
      const action = codes[e.code] ?? e.code
      if (!keyHeld(action) && !Array.from(pointers.values()).includes(action))
        this.held.delete(action)
    }
    this.weaponWheel = new RadialWheel(
      el('weapon-select') as HTMLButtonElement,
      el('weapon-wheel'),
      'ОРУЖИЕ',
      'slot',
      (id) => {
        if (!blocked()) this.pressed.add(id)
      },
      () => !blocked(),
    )
    const mobile = el('mobile')
    for (const [key, x, y, s] of [
      ['fire', 1.42, 2.1, 1.56],
      ['jump', 0, 3.54, 1.14],
      ['duck', 0, 1.96, 1.14],
      ['reload', 0.2, 0.56, 1.14],
      ['alt', 3.24, 1.54, 1],
      ['slow', 0.1, 4.7, 1],
    ] as const) {
      const b = document.createElement('button')
      b.dataset.icon = b.id = key
      b.ariaLabel = key
      const side = key === 'slow' ? 'left' : 'right'
      b.style.cssText =
        side +
        ':calc(var(--' +
        side[0] +
        ') + ' +
        x +
        ' * var(--u));bottom:calc(var(--b) + 1 * var(--s) + ' +
        (y - 0.5) +
        ' * var(--u));width:calc(' +
        s +
        ' * var(--u));height:calc(' +
        s +
        ' * var(--u))'
      mobile.append(b)
    }
    document
      .querySelectorAll<HTMLElement>('[data-icon]')
      .forEach(
        (b) =>
          (b.innerHTML =
            '<svg viewBox="0 0 24 24"><path d="' +
            icons[b.dataset.icon!] +
            '"/></svg>'),
      )
    mountHudEditor()
    const stick = el('stick')
    const axis = (e: PointerEvent) => {
      const r = stick.getBoundingClientRect(),
        x = e.clientX - r.left - r.width / 2,
        y = e.clientY - r.top - r.height / 2
      const radius = r.width * 0.34,
        d = Math.max(radius, Math.hypot(x, y))
      this.x = x / d
      this.y = y / d
      ;(stick.firstChild as HTMLElement).style.transform =
        'translate(' +
        this.x * stick.offsetWidth * 0.34 +
        'px,' +
        this.y * stick.offsetWidth * 0.34 +
        'px)'
    }
    // Cancel only the affected pointer. Implicit capture loss after a normal
    // pointerup is harmless because that contact has already been removed.
    const releaseContact = (event: PointerEvent, cancelled: boolean) => {
      const k = pointers.get(event.pointerId)
      if (!k) return
      pointers.delete(event.pointerId)
      points.delete(event.pointerId)
      if (k === 'stick') {
        this.x = this.y = 0
        ;(stick.firstChild as HTMLElement).style.transform = ''
      }
      if (k === 'duck' && !cancelled && !blocked()) {
        this.touchDuck = !this.touchDuck
        el('duck').classList.toggle('active', this.touchDuck)
      }
      if (!keyHeld(k) && !Array.from(pointers.values()).includes(k)) {
        this.held.delete(k)
        // Unlike a completed tap, cancellation before the next simulation
        // tick must not leave a queued action behind.
        if (cancelled) this.pressed.delete(k)
      }
    }
    for (const b of [canvas, stick, ...mobile.querySelectorAll('button')]) {
      b.onpointerdown = (e) => {
        if (blocked()) return
        const mouse = e.pointerType === 'mouse' && b === canvas
        if (mouse && !document.pointerLockElement)
          canvas.requestPointerLock?.()?.catch(() => {})
        const k = mouse
          ? e.button === 2
            ? 'alt'
            : 'fire'
          : b === canvas
            ? 'look'
            : b.id
        if (k === 'stick' && Array.from(pointers.values()).includes('stick'))
          return
        points.set(e.pointerId, e)
        pointers.set(e.pointerId, k)
        if (!mouse) b.setPointerCapture(e.pointerId)
        if (k === 'stick') axis(e)
        else if (k !== 'duck' && k !== 'look') this.press(k)
      }
      b.onlostpointercapture = (e) => releaseContact(e, true)
    }
    window.onpointermove = (e) => {
      if (blocked()) return
      const k = pointers.get(e.pointerId)
      if (k === 'stick') axis(e)
      else if (document.pointerLockElement || k === 'look' || k === 'fire') {
        const gain = this.sensitivity * (e.pointerType === 'mouse' ? 1 : 1.75)
        const prev = points.get(e.pointerId)
        const delta = e.pointerType !== 'mouse' && prev
        this.dx += (delta ? e.clientX - prev.clientX : e.movementX) * gain
        this.dy += (delta ? e.clientY - prev.clientY : e.movementY) * gain
        if (prev) points.set(e.pointerId, e)
      }
    }
    window.onpointerup = (e) => releaseContact(e, false)
    window.onpointercancel = (e) => releaseContact(e, true)
  }
}
