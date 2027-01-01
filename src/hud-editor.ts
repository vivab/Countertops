import './hud-editor.css'

const labels = {
  fire: 'Огонь',
  jump: 'Прыжок',
  duck: 'Приседание',
  slow: 'Шаг',
  stick: 'Джойстик',
  reload: 'Осмотр / перезарядка',
  alt: 'Доп. действие',
  'weapon-select': 'Оружие',
  'utility-select': 'Гранаты',
  'utility-throw': 'Бросок',
}
type Id = keyof typeof labels
const ids = Object.keys(labels) as Id[]
type Place = { x: number; y: number; scale: number; alpha: number }
type Layout = Partial<Record<Id, Place>>
const key = 'ct.hud.layout.v1'
const bound = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n))
const el = (id: string) => document.getElementById(id)!
function read(): Layout {
  const valid: Layout = {}
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}')
    for (const id of ids) {
      const p = data?.[id]
      if (p && [p.x, p.y, p.scale, p.alpha].every(Number.isFinite))
        valid[id] = {
          x: bound(p.x, 0, 1),
          y: bound(p.y, 0, 1),
          scale: bound(p.scale, 0.7, 1.55),
          alpha: bound(p.alpha, 0.25, 1),
        }
    }
  } catch {
    /* Local play also works in storage-restricted WebViews. */
  }
  return valid
}

// Overlay handles use the real controls as the preview. Neither their event
// listeners nor the simulation are active underneath the modal settings.
export function mountHudEditor() {
  let saved = read(),
    draft: Layout = {},
    selected: Id = 'fire'
  const dialog = el('hud-editor') as HTMLDialogElement
  const size = el('hud-scale') as HTMLInputElement
  const opacity = el('hud-alpha') as HTMLInputElement
  const panel = el('hud-tools')
  const rects = new Map<Id, DOMRect>()
  const handles = new Map<Id, HTMLButtonElement>()
  const safe = el('hud-safe')
  let area: DOMRect
  let drag: { id: number; dx: number; dy: number } | null = null
  const defaults = (id: Id) => {
    const r = rects.get(id)!
    return {
      x: (r.x + r.width / 2) / innerWidth,
      y: (r.y + r.height / 2) / innerHeight,
      scale: 1,
      alpha: 1,
    }
  }
  function place(id: Id) {
    const r = rects.get(id)!,
      control = el(id)
    const p = (dialog.open ? draft : saved)[id]
    const { x, y, scale, alpha } = p ?? defaults(id)
    const w = r.width * scale,
      h = r.height * scale
    const cx = bound(x * innerWidth, area.left + w / 2, area.right - w / 2)
    const cy = bound(y * innerHeight, area.top + h / 2, area.bottom - h / 2)
    if (p) {
      control.style.translate =
        cx - r.left - r.width / 2 + 'px ' + (cy - r.top - r.height / 2) + 'px'
      control.style.scale = String(scale)
      control.style.opacity = String(alpha)
    }
    if (dialog.open) {
      const b = handles.get(id)!
      b.style.left = cx - w / 2 + 'px'
      b.style.top = cy - h / 2 + 'px'
      b.style.width = w + 'px'
      b.style.height = h + 'px'
      b.classList.toggle('picked', id === selected)
    }
  }
  function measure() {
    // Some actions only appear for particular loadouts or in a live round.
    // Measure the normal CSS positions in one layout pass, even when hidden.
    document.body.classList.add('hud-measure')
    for (const id of ids) {
      const s = el(id).style
      s.translate = s.scale = s.opacity = ''
    }
    area = safe.getBoundingClientRect()
    for (const id of ids) rects.set(id, el(id).getBoundingClientRect())
    for (const id of ids) place(id)
    document.body.classList.remove('hud-measure')
  }
  function select(id: Id) {
    handles.get(selected)?.classList.remove('picked')
    selected = id
    const p = draft[id] ?? defaults(id)
    el('hud-active').textContent = labels[id]
    size.value = String(Math.round(p.scale * 100))
    opacity.value = String(Math.round(p.alpha * 100))
    el('hud-scale-value').textContent = size.value + '%'
    el('hud-alpha-value').textContent = opacity.value + '%'
    place(id)
  }
  for (const id of ids) {
    const b = document.createElement('button')
    b.className = 'hud-handle'
    b.dataset.control = id
    b.ariaLabel = labels[id]
    b.onpointerdown = (e) => {
      if (drag || e.button !== 0) return
      e.preventDefault()
      select(id)
      const r = b.getBoundingClientRect()
      drag = {
        id: e.pointerId,
        dx: r.x + r.width / 2 - e.clientX,
        dy: r.y + r.height / 2 - e.clientY,
      }
      b.setPointerCapture(e.pointerId)
    }
    b.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId) return
      const x = e.clientX + drag.dx,
        y = e.clientY + drag.dy
      draft[id] = {
        ...(draft[id] ?? defaults(id)),
        x: bound(x / innerWidth, 0, 1),
        y: bound(y / innerHeight, 0, 1),
      }
      place(id)
      if (Math.abs(x - innerWidth / 2) < panel.offsetWidth / 2 + 65) {
        if (y < panel.offsetHeight + 55) panel.classList.add('below')
        if (y > innerHeight - panel.offsetHeight - 55)
          panel.classList.remove('below')
      }
    }
    b.onlostpointercapture = () => {
      drag = null
    }
    b.onclick = () => select(id)
    handles.set(id, b)
    dialog.append(b)
  }
  size.oninput = opacity.oninput = () => {
    draft[selected] = {
      ...(draft[selected] ?? defaults(selected)),
      scale: +size.value / 100,
      alpha: +opacity.value / 100,
    }
    select(selected)
  }
  el('edit-hud').onclick = () => {
    document.body.classList.add('editing-hud')
    draft = { ...saved }
    dialog.showModal()
    measure()
    select('fire')
  }
  el('hud-reset').onclick = () => {
    draft = {}
    measure()
    select(selected)
  }
  el('hud-cancel').onclick = () => dialog.close()
  el('hud-save').onclick = () => {
    saved = draft
    try {
      localStorage.setItem(key, JSON.stringify(saved))
    } catch {
      /* Session only */
    }
    dialog.close()
  }
  dialog.onclose = () => {
    drag = null
    document.body.classList.remove('editing-hud')
    measure()
  }
  el('hud-edge').onclick = () => panel.classList.toggle('below')
  window.addEventListener('resize', measure)
  el('size').addEventListener('input', measure)
  el('touch').addEventListener('input', measure)
  // Controls are created just before QasrUI adds the match layout class.
  // Read its final button anchors after both constructors have returned.
  queueMicrotask(measure)
}
