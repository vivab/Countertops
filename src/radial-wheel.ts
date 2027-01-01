/** A radial selector owns one pointer, never the player's other contacts.
 *  Mouse/keyboard accessibility uses a latched open-and-tap mode; the mobile
 *  hold-and-drag path commits only after release in a valid sector. */
export type WheelItem = Readonly<{
  id: string
  name: string
  detail: string
  icon: string
  image?: string
  available: boolean
}>

const TAU = Math.PI * 2
const SVG_NS = 'http://www.w3.org/2000/svg'
export const WHEEL_HOLD_MS = 180
export const WHEEL_DRAG_PX = 8
const WHEEL_INNER = 0.165
const WHEEL_OUTER = 0.482
const WHEEL_LABEL = 0.335

/** Screen angle zero is at the top. Return null for the central dead zone,
 *  a release outside the displayed wheel, or an empty item set. */
export function wheelSectorAt(
  dx: number,
  dy: number,
  size: number,
  count: number,
): number | null {
  if (
    !Number.isFinite(dx + dy + size) ||
    size <= 0 ||
    !Number.isInteger(count) ||
    count <= 0
  )
    return null
  const radius = Math.hypot(dx, dy)
  if (radius < size * WHEEL_INNER || radius > size * (WHEEL_OUTER + 0.05))
    return null
  const angle = (Math.atan2(dy, dx) + Math.PI / 2 + TAU) % TAU
  return Math.floor((angle + Math.PI / count) / (TAU / count)) % count
}

const point = (angle: number, radius: number) => [
  120 + Math.sin(angle) * radius,
  120 - Math.cos(angle) * radius,
]
function wedge(index: number, count: number) {
  const outer = 240 * WHEEL_OUTER,
    inner = 240 * WHEEL_INNER
  if (count === 1) {
    return `M120,${120 - outer}a${outer},${outer} 0 1 1 0,${2 * outer}a${outer},${outer} 0 1 1 0,${-2 * outer}M120,${120 - inner}a${inner},${inner} 0 1 0 0,${2 * inner}a${inner},${inner} 0 1 0 0,${-2 * inner}Z`
  }
  const span = TAU / count,
    middle = index * span
  const a = middle - span / 2 + 0.018,
    b = middle + span / 2 - 0.018
  const [x0, y0] = point(a, outer),
    [x1, y1] = point(b, outer)
  const [x2, y2] = point(b, inner),
    [x3, y3] = point(a, inner)
  const large = b - a > Math.PI ? 1 : 0
  return `M${x0},${y0} A${outer},${outer} 0 ${large},1 ${x1},${y1} L${x2},${y2} A${inner},${inner} 0 ${large},0 ${x3},${y3} Z`
}
function svgIcon(path: string) {
  const s = document.createElementNS(SVG_NS, 'svg')
  s.classList.add('wheel-icon')
  s.setAttribute('viewBox', '0 0 40 28')
  s.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS(SVG_NS, 'path')
  p.setAttribute('d', path)
  s.append(p)
  return s
}
const mini = (tag: 'span' | 'small', cls: string, value: string) => {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = value
  return e
}

type WheelMode = 'held' | 'latched'
export class RadialWheel {
  private items: readonly WheelItem[] = []
  private selected = ''
  private enabled = false
  private mode: WheelMode | null = null
  private pointer: number | null = null
  private startX = 0
  private startY = 0
  private moved = false
  private timer: number | null = null
  private started = 0
  private centerX = 0
  private centerY = 0
  private size = 0
  private hovered: string | null = null
  // WebKit can synthesize a click against the new element under a finger
  // after pointerup opens this wheel. That click must not select a sector.
  private latchedContact: number | null = null
  private structural = ''
  private segments: SVGPathElement[] = []
  private labels: HTMLButtonElement[] = []
  private centerLabel: HTMLElement

  constructor(
    private readonly trigger: HTMLButtonElement,
    private readonly root: HTMLElement,
    private readonly title: string,
    private readonly itemData: 'slot' | 'utility',
    private readonly onChoose: (id: string) => void,
    private readonly externallyAllowed: () => boolean = () => true,
  ) {
    root.classList.add('radial-wheel')
    root.hidden = true
    root.setAttribute('role', 'group')
    root.setAttribute('aria-label', title)
    trigger.setAttribute('aria-controls', root.id)
    trigger.setAttribute('aria-expanded', 'false')
    const center = document.createElement('button')
    center.type = 'button'
    center.className = 'wheel-center'
    center.setAttribute('aria-label', 'Отмена выбора')
    center.append(
      mini('small', 'wheel-center-title', title),
      mini('span', 'wheel-center-copy', 'Отмена'),
    )
    center.onclick = (e) => {
      e.stopPropagation()
      this.cancel()
    }
    this.centerLabel = center.lastElementChild as HTMLElement
    root.append(center)

    trigger.addEventListener('pointerdown', this.down)
    trigger.addEventListener('pointermove', this.move)
    trigger.addEventListener('pointerup', this.up)
    trigger.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.pointer) {
        e.stopPropagation()
        this.cancel()
      }
    })
    trigger.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId === this.pointer) this.cancel()
    })
    // Keyboard activation (Enter/Space) is a detail=0 click. Pointer
    // activation has already been handled; never open a second wheel.
    trigger.addEventListener('click', (e) => {
      if (e.detail !== 0 || !this.allowed()) return
      e.preventDefault()
      e.stopPropagation()
      if (this.mode) this.cancel()
      else this.open('latched')
    })
    root.addEventListener(
      'click',
      (e) => {
        if (this.mode !== 'latched') return
        const fresh = this.latchedContact !== null
        this.latchedContact = null
        // A real second tap has a fresh pointerdown inside the wheel;
        // detail=0 is keyboard/assistive activation and needs no contact.
        if (e.detail !== 0 && !fresh) {
          e.preventDefault()
          e.stopImmediatePropagation()
        }
      },
      true,
    )
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (this.mode !== 'latched') return
        this.latchedContact = this.root.contains(e.target as Node)
          ? e.pointerId
          : null
        if (
          this.latchedContact === null &&
          !this.trigger.contains(e.target as Node)
        )
          this.cancel()
      },
      true,
    )
    // If the browser retargets a contact after capture is lost, some engines
    // do not deliver lostpointercapture to the button. Never leave a held
    // radial control orphaned, and do not commit a retargeted gesture.
    const outsideContact = (e: PointerEvent) => {
      if (
        e.pointerId === this.pointer &&
        !this.trigger.contains(e.target as Node)
      )
        this.cancel()
    }
    document.addEventListener('pointermove', outsideContact, true)
    document.addEventListener('pointerup', outsideContact, true)
    document.addEventListener(
      'pointercancel',
      (e) => {
        if (e.pointerId === this.latchedContact) this.latchedContact = null
        if (e.pointerId === this.pointer) this.cancel()
      },
      true,
    )
    document.addEventListener('qasr-wheel-opening', (e) => {
      if ((e as CustomEvent).detail !== this.root.id) this.cancel()
    })
    for (const event of ['blur', 'resize', 'orientationchange', 'pagehide'])
      window.addEventListener(event, () => this.cancel())
    document.addEventListener('qasr-pause', () => this.cancel())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.cancel()
    })
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.mode) this.cancel()
    })
  }
  private allowed() {
    return this.enabled && this.items.length > 0 && this.externallyAllowed()
  }
  private clearTimer() {
    if (this.timer !== null) window.clearTimeout(this.timer)
    this.timer = null
  }
  setItems(items: readonly WheelItem[], selected: string, enabled: boolean) {
    const structure = items
      .map((i) => [i.id, i.name, i.icon, i.image, i.available])
      .join('|')
    const changed = structure !== this.structural
    const selectedChanged = selected !== this.selected
    if (changed) {
      // A purchase, loss of a round item or death cannot retarget an active
      // gesture to whatever happens to be in its former sector.
      this.cancel()
      this.structural = structure
      this.items = items
      this.build()
    } else {
      this.items = items
      for (let i = 0; i < items.length; i++) {
        const val = this.labels[i]?.querySelector('.wheel-item-detail')
        if (val && val.textContent !== items[i].detail)
          val.textContent = items[i].detail
      }
    }
    this.selected = selected
    this.enabled = enabled
    const disabled = !enabled || !items.some((i) => i.available)
    if (this.trigger.disabled !== disabled) this.trigger.disabled = disabled
    if (!this.allowed()) this.cancel()
    if (changed || selectedChanged) this.paint()
  }
  private build() {
    this.root.querySelector('.wheel-slices')?.remove()
    this.labels.forEach((b) => b.remove())
    this.segments = []
    this.labels = []
    const s = document.createElementNS(SVG_NS, 'svg')
    s.classList.add('wheel-slices')
    s.setAttribute('viewBox', '0 0 240 240')
    s.setAttribute('aria-hidden', 'true')
    this.items.forEach((item, index) => {
      const p = document.createElementNS(SVG_NS, 'path')
      p.setAttribute('d', wedge(index, this.items.length))
      p.setAttribute('fill-rule', 'evenodd')
      p.dataset.item = item.id
      p.classList.toggle('unavailable', !item.available)
      p.addEventListener('click', (e) => {
        if (this.mode !== 'latched') return
        e.stopPropagation()
        this.choose(item.id)
      })
      s.append(p)
      this.segments.push(p)
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'wheel-item'
      b.dataset.item = item.id
      b.dataset[this.itemData] = item.id
      b.disabled = !item.available
      const angle = (index * TAU) / this.items.length
      b.style.left = `${50 + Math.sin(angle) * WHEEL_LABEL * 100}%`
      b.style.top = `${50 - Math.cos(angle) * WHEEL_LABEL * 100}%`
      const fallback = svgIcon(item.icon)
      if (item.image) {
        const image = document.createElement('img')
        image.className = 'wheel-preview'
        image.alt = ''
        image.decoding = 'async'
        image.draggable = false
        image.src = item.image
        fallback.setAttribute('hidden', '')
        image.onerror = () => {
          image.hidden = true
          fallback.removeAttribute('hidden')
        }
        b.append(image)
      }
      b.append(
        fallback,
        mini('span', 'wheel-item-name', item.name),
        mini('small', 'wheel-item-detail', item.detail),
      )
      b.addEventListener('click', (e) => {
        e.stopPropagation()
        if (this.mode === 'latched') this.choose(item.id)
      })
      this.root.append(b)
      this.labels.push(b)
    })
    this.root.prepend(s)
    this.root.dataset.count = String(this.items.length)
  }
  private paint() {
    this.items.forEach((item, i) => {
      const chosen = item.id === this.selected,
        hover = item.id === this.hovered
      const b = this.labels[i],
        p = this.segments[i]
      b?.classList.toggle('current', chosen)
      p?.classList.toggle('current', chosen)
      b?.classList.toggle('hovered', hover)
      p?.classList.toggle('hovered', hover)
      if (b && b.getAttribute('aria-pressed') !== String(chosen))
        b.setAttribute('aria-pressed', String(chosen))
    })
    const label = this.hovered
      ? this.items.find((i) => i.id === this.hovered)?.name
      : this.mode === 'held'
        ? 'Проведи'
        : 'Отмена'
    if (this.centerLabel.textContent !== label)
      this.centerLabel.textContent = label ?? ''
  }
  private position() {
    const safe = document.getElementById('hud-safe')?.getBoundingClientRect()
    const left = Math.max(10, safe?.left ?? 0),
      top = Math.max(10, safe?.top ?? 0)
    const right = Math.min(innerWidth - 10, safe?.right ?? innerWidth)
    const bottom = Math.min(innerHeight - 10, safe?.bottom ?? innerHeight)
    this.size = Math.min(300, right - left, bottom - top)
    const r = this.trigger.getBoundingClientRect()
    // In tap mode the original button must remain a reachable cancel
    // target. A bottom-mounted trigger otherwise sits under the last
    // sector, especially with just two grenades. For a held gesture keep
    // the wheel as close as possible to the captured finger.
    let x = r.x + r.width / 2
    let y = r.y + r.height / 2
    if (this.mode === 'latched') {
      const above = r.top - top - 8,
        below = bottom - r.bottom - 8
      const before = r.left - left - 8,
        after = right - r.right - 8
      if (Math.max(above, below) >= Math.min(230, this.size)) {
        this.size = Math.min(this.size, Math.max(above, below))
        y =
          above > below
            ? r.top - 8 - this.size / 2
            : r.bottom + 8 + this.size / 2
      } else if (Math.max(before, after) >= 210) {
        this.size = Math.min(this.size, Math.max(before, after))
        x =
          before > after
            ? r.left - 8 - this.size / 2
            : r.right + 8 + this.size / 2
      }
    }
    const half = this.size / 2
    const limit = (v: number, min: number, max: number) =>
      Math.max(min, Math.min(max, v))
    this.centerX = limit(x, left + half, right - half)
    this.centerY = limit(y, top + half, bottom - half)
    this.root.style.width = this.root.style.height = this.size + 'px'
    this.root.style.left = this.centerX - half + 'px'
    this.root.style.top = this.centerY - half + 'px'
  }
  private open(mode: WheelMode) {
    if (!this.allowed()) {
      this.cancel()
      return
    }
    this.clearTimer()
    document.dispatchEvent(
      new CustomEvent('qasr-wheel-opening', { detail: this.root.id }),
    )
    this.mode = mode
    this.latchedContact = null
    this.position()
    this.root.dataset.state = mode
    this.root.hidden = false
    this.trigger.setAttribute('aria-expanded', 'true')
    this.trigger.classList.add('active')
    this.hovered = null
    this.paint()
  }
  private target(x: number, y: number) {
    const index = wheelSectorAt(
      x - this.centerX,
      y - this.centerY,
      this.size,
      this.items.length,
    )
    if (index === null || !this.items[index]?.available) return null
    // At a sector boundary a few pixels of thumb jitter must not change
    // the highlighted slot on pointerup. Never extend the cancel zones.
    const last = this.items.findIndex(
      (i) => i.id === this.hovered && i.available,
    )
    if (last >= 0 && last !== index) {
      const offset =
        Math.atan2(x - this.centerX, this.centerY - y) -
        (last * TAU) / this.items.length
      if (
        Math.abs(Math.atan2(Math.sin(offset), Math.cos(offset))) <
        Math.PI / this.items.length + 0.066
      )
        return this.items[last].id
    }
    return this.items[index].id
  }
  private hover(x: number, y: number) {
    const next = this.target(x, y)
    if (next === this.hovered) return
    this.hovered = next
    this.paint()
  }
  private choose(id: string) {
    if (
      !this.allowed() ||
      !this.items.some((i) => i.id === id && i.available)
    ) {
      this.cancel()
      return
    }
    this.cancel()
    this.onChoose(id)
  }
  private down = (e: PointerEvent) => {
    if (e.button > 0 || this.pointer !== null || !this.allowed()) return
    e.preventDefault()
    e.stopPropagation()
    if (this.mode === 'latched') {
      this.cancel()
      return
    }
    document.dispatchEvent(
      new CustomEvent('qasr-wheel-opening', { detail: this.root.id }),
    )
    this.pointer = e.pointerId
    this.startX = e.clientX
    this.startY = e.clientY
    this.started = e.timeStamp
    this.moved = false
    try {
      this.trigger.setPointerCapture(e.pointerId)
    } catch {
      this.cancel()
      return
    }
    this.timer = window.setTimeout(() => {
      if (this.pointer === e.pointerId) this.open('held')
    }, WHEEL_HOLD_MS)
  }
  private move = (e: PointerEvent) => {
    if (this.pointer !== e.pointerId) return
    e.preventDefault()
    e.stopPropagation()
    if (!this.allowed()) {
      this.cancel()
      return
    }
    if (
      Math.hypot(e.clientX - this.startX, e.clientY - this.startY) >=
      WHEEL_DRAG_PX
    )
      this.moved = true
    if (this.moved && !this.mode) this.open('held')
    if (this.mode === 'held' && this.moved) this.hover(e.clientX, e.clientY)
  }
  private up = (e: PointerEvent) => {
    if (this.pointer !== e.pointerId) return
    e.preventDefault()
    e.stopPropagation()
    const pointer = this.pointer
    this.pointer = null
    this.clearTimer()
    try {
      if (this.trigger.hasPointerCapture(pointer))
        this.trigger.releasePointerCapture(pointer)
    } catch {}
    if (!this.allowed()) {
      this.cancel()
      return
    }
    if (
      Math.hypot(e.clientX - this.startX, e.clientY - this.startY) >=
      WHEEL_DRAG_PX
    )
      this.moved = true
    if (!this.moved && e.timeStamp - this.started < WHEEL_HOLD_MS) {
      this.open('latched')
      return
    }
    if (!this.mode && this.moved) this.open('held')
    if (this.mode === 'held' && this.moved) {
      const id = this.target(e.clientX, e.clientY)
      if (id !== null) {
        this.choose(id)
        return
      }
    }
    this.cancel()
  }
  cancel() {
    if (
      this.pointer === null &&
      this.mode === null &&
      this.timer === null &&
      this.root.hidden
    )
      return
    this.clearTimer()
    const pointer = this.pointer
    this.pointer = null
    if (pointer !== null) {
      try {
        if (this.trigger.hasPointerCapture(pointer))
          this.trigger.releasePointerCapture(pointer)
      } catch {}
    }
    this.mode = null
    this.latchedContact = null
    this.hovered = null
    this.moved = false
    this.root.hidden = true
    delete this.root.dataset.state
    this.trigger.setAttribute('aria-expanded', 'false')
    this.trigger.classList.remove('active')
    this.paint()
  }
}
