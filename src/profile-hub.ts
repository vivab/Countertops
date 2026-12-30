import {
  CATALOG,
  CRATES,
  REGULAR_CRATE_INTERVAL,
  profiles,
  type CrateKind,
  type PlayerProfile,
} from './profile-store'
import './profile-hub.css'

type Tab = 'profile' | 'market' | 'crates' | 'friends'
type Auth = 'login' | 'register'
const tabs: Record<Tab, string> = {
  profile: 'Профиль',
  market: 'Рынок',
  crates: 'Ящики',
  friends: 'Друзья',
}
const num = new Intl.NumberFormat('ru-RU')
const n = (value: number) => num.format(value)
function timePlayed(seconds: number) {
  const hours = Math.floor(seconds / 3600),
    mins = Math.floor(seconds / 60) % 60
  return hours
    ? `${n(hours)} ч ${mins} мин`
    : mins
      ? `${mins} мин`
      : `${n(Math.floor(seconds))} с`
}
function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}
// Six original line emblems use the same etched frame as the player card.
const emblems: Record<string, string[]> = {
  sirocco: [
    'M11 33Q20 21 29 28T52 25M11 41Q26 26 38 32Q46 36 53 31',
    'M23 21L31 15L37 19',
  ],
  oasis: [
    'M32 13C28 23 19 29 20 36A12 12 0 0 0 44 36C44 30 35 21 32 13Z',
    'M25 35Q25 41 31 42M16 45Q32 51 48 45',
  ],
  nightwatch: [
    'M40 14A16 16 0 1 0 48 37A16 16 0 0 1 40 14Z',
    'M20 20L20 26M17 23H23M45 20V24M43 22H47',
  ],
  ember: [
    'M34 12C35 24 48 25 45 38Q42 48 31 47Q19 45 19 35Q19 29 26 23Q25 31 30 30Q36 24 34 12Z',
    'M29 43Q26 39 30 34L34 29Q33 34 36 37Q37 42 32 43',
  ],
  mirage: [
    'M13 38L25 20L37 38L25 46Z',
    'M26 34L39 16L51 34L39 42ZM19 37L26 27',
  ],
  zenith: [
    'M13 38H51M18 42H46M21 36A11 11 0 0 1 43 36',
    'M32 13V20M16 20L21 25M48 20L43 25M11 30L16 32M53 30L48 32',
  ],
  basic: ['M19 32L32 18L45 32L32 46ZM25 32L32 25L39 32L32 39Z'],
}
function badgeArt(id?: string) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 64 64')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  const path = (d: string, width: string, opacity: string) => {
    const node = document.createElementNS(ns, 'path')
    for (const [k, v] of Object.entries({
      d,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': width,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity,
    }))
      node.setAttribute(k, v)
    svg.append(node)
  }
  path('M32 3L57 16V44L32 59L7 44V16Z', '1.4', '.72')
  path('M32 7L53 18M12 41L32 53L52 41', '1', '.32')
  for (const d of emblems[id ?? 'basic'] ?? emblems.basic) path(d, '2.6', '1')
  return svg
}
// Two original silhouettes: the banded field trunk and an enamel presentation case.
function crateArt(kind: CrateKind) {
  const premium = kind === 'premium'
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 160 94')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  const path = (d: string, fill: string, stroke = 'none', width = '1.5') => {
    const node = document.createElementNS(ns, 'path')
    for (const [k, v] of Object.entries({
      d,
      fill,
      stroke,
      'stroke-width': width,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }))
      node.setAttribute(k, v)
    svg.append(node)
  }
  path('M17 76l74 10 54-13-73-9z', '#071720')
  if (premium) {
    path('M24 37l12-13 68-7 32 13-8 9-63 13z', '#947343', '#e7bf77')
    path('M24 37l43 12 1 32-37-12-7-7z', '#674f39', '#d2a56a')
    path('M67 49l68-17-1 30-7 7-59 12z', '#29343a', '#d0a768')
    path('M27 45l39 12 68-17m-3 15-3 8-54 12', 'none', '#dcac6a')
    path('M39 27l30 8 44-9-13-5z', '#384246', '#dcad6d')
    path('M76 39l30-6m-68 3 12 4', 'none', '#e6c793')
    path('M89 48l9-4 9 2-1 13-8 7-9-4z', '#70553a', '#e7bb72')
    path('M98 48l4 4-5 8-3-4z', '#f3d599')
    path('M32 58l16 5m-15-1 9 3', 'none', '#b48f63')
  } else {
    path('M20 33l69-15 49 15-69 18z', '#7b9294', '#bdd0c9')
    path('M20 33l49 15v31L21 63z', '#455e63', '#b7c8c0')
    path('M69 48l69-15-1 31-68 15z', '#31474e', '#a8c1bd')
    path('M21 42l49 16 67-16m-64 29 59-13m-105-5 36 11', 'none', '#91a5a1')
    path(
      'M32 31l6-2 48 15-1 31-7 2V46zM72 22l6-1 49 14-1 31-6 2 1-32z',
      '#405259',
      '#9cb2ac',
    )
    path('M93 48l15-3v11l-15 4z', '#c4cdb9', '#1d333c')
    path('M97 51l7-1m-6 4 5-1', 'none', '#41565a', '2')
    path('M26 48l8 3m-8 1 5 2', 'none', '#c2d0c2')
  }
  return svg
}
const avatarPresets = [
  { id: 'default', name: 'Стандарт', color: '#b3c9c8' },
  ...CATALOG.map(({ id, name, color }) => ({ id, name, color })),
]
function portraitArt(id: string) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 64 64')
  svg.setAttribute('aria-hidden', 'true')
  const path = (d: string, fill: string, stroke = 'none', opacity = '1') => {
    const node = document.createElementNS(ns, 'path')
    for (const [k, v] of Object.entries({
      d,
      fill,
      stroke,
      opacity,
      'stroke-width': '1.4',
      'stroke-linejoin': 'round',
    }))
      node.setAttribute(k, v)
    svg.append(node)
  }
  path('M7 56L10 44 21 38H43L54 44 57 56Z', 'currentColor', 'none', '.55')
  path('M25 35H39V44L32 51 25 44Z', '#789297')
  path('M19 18Q19 9 32 9T45 18V29L39 37H25L19 29Z', 'currentColor', '#11232b')
  path('M22 24L27 26 30 25M42 24L37 26 34 25M28 34H36', 'none', '#20333c')
  if (id === 'sirocco')
    path(
      'M14 24L18 11 31 5 44 11 50 24 44 22 42 17H22L20 24ZM14 27L21 23 43 23 50 27 46 41 36 39 32 34 28 39 18 42Z',
      '#81654b',
      '#f2ca8b',
    )
  if (id === 'oasis')
    path('M17 20H47V27L40 30 32 27 24 30 17 27Z', '#20333b', 'currentColor')
  if (id === 'nightwatch')
    path(
      'M13 25L16 11 32 4 48 13 51 25 43 21H21ZM19 30L25 28H39L45 30 39 39H25Z',
      '#293845',
      'currentColor',
    )
  if (id === 'ember')
    path(
      'M15 22L17 11 29 5 41 7 47 15 50 22H41L37 17H26L22 22ZM21 34L29 37H35L43 34 39 40H25Z',
      '#593c39',
      'currentColor',
    )
  if (id === 'mirage')
    path('M16 19L22 9 42 9 48 19 46 28 32 32 18 28Z', '#263345', 'currentColor')
  if (id === 'zenith')
    path(
      'M13 20L16 12 32 5 48 12 51 20 39 22 32 18 25 22Z',
      '#67583e',
      'currentColor',
    )
  path('M18 45L21 56M46 45L43 56M28 49L32 54 36 49', 'none', '#10242b')
  return svg
}
/** Original preset portraits or locally re-encoded image, never a remote URL. */
function avatarArt(id: string) {
  const box = element('div', 'ct-avatar-art')
  const preset = avatarPresets.find((x) => x.id === id)
  box.style.setProperty('--avatar-color', preset?.color ?? '#bcd0cc')
  if (
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(id) &&
    id.length < 88_000
  ) {
    const img = element('img')
    img.alt = 'Аватар'
    img.src = id
    box.append(img)
  } else {
    box.append(portraitArt(preset?.id ?? 'default'))
    box.setAttribute('aria-hidden', 'true')
  }
  return box
}
async function encodeAvatar(file: File) {
  if (file.size < 12 || file.size > 5 * 1024 * 1024)
    throw Error('Выбери изображение JPEG, PNG или WebP размером до 5 МБ.')
  // Reject renamed SVG and other formats before decoding.
  const sig = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => sig[i] === v)
  const jpeg = sig[0] === 255 && sig[1] === 216 && sig[2] === 255
  const webp =
    [82, 73, 70, 70].every((v, i) => sig[i] === v) &&
    [87, 69, 66, 80].every((v, i) => sig[i + 8] === v)
  if (!png && !jpeg && !webp)
    throw Error('Нужен файл JPEG, PNG или WebP (не SVG).')
  const blob = new Blob([file], {
    type: png ? 'image/png' : jpeg ? 'image/jpeg' : 'image/webp',
  })
  const url = URL.createObjectURL(blob)
  try {
    const img = element('img')
    img.src = url
    await img.decode()
    if (
      !img.naturalWidth ||
      !img.naturalHeight ||
      img.naturalWidth * img.naturalHeight > 30_000_000
    )
      throw Error('Изображение слишком большое. Попробуй другое фото.')
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const canvas = element('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('Браузер не смог обработать фотографию.')
    ctx.fillStyle = '#21343d'
    ctx.fillRect(0, 0, 128, 128)
    ctx.drawImage(
      img,
      (img.naturalWidth - side) / 2,
      (img.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      128,
      128,
    )
    const jpg = canvas.toDataURL('image/jpeg', 0.88)
    if (!jpg.startsWith('data:image/jpeg;base64,') || jpg.length > 87_000)
      throw Error('Не удалось уменьшить фото до размера аватара.')
    return jpg
  } catch (error) {
    if (error instanceof DOMException)
      throw Error('Не удалось прочитать фото. Попробуй другой файл.')
    throw error
  } finally {
    URL.revokeObjectURL(url)
  }
}
function balances(p: PlayerProfile | null, home = false) {
  const prefix = home ? 'home' : 'hub'
  const group = element('div', 'ct-coins' + (home ? ' ct-home-wallet' : ''))
  group.setAttribute(
    'aria-label',
    p ? 'Игровой кошелёк' : 'Гостевой режим: кошелёк не подключён',
  )
  group.setAttribute('role', 'group')
  for (const [key, name, suffix] of [
    ['silver', 'Серебро', 'S'],
    ['gold', 'Золото', 'G'],
  ] as const) {
    const value = p ? n(p[key]) : '—'
    const coin = element(
      'span',
      'ct-coin ct-coin-' +
        key +
        (!home && key === 'silver' ? ' ct-hub-wallet' : ''),
      value + ' ' + suffix,
    )
    coin.id = prefix + '-' + key
    coin.setAttribute(
      'aria-label',
      name + ': ' + (p ? value : 'войдите в профиль'),
    )
    coin.title = coin.getAttribute('aria-label')!
    group.append(coin)
  }
  return group
}
function button(label: string, handler: () => void, id = '', kind = 'minor') {
  const node = element('button', 'ct-hub-btn ' + kind, label)
  node.type = 'button'
  if (id) node.id = id
  node.onclick = handler
  return node
}
function field(
  name: string,
  caption: string,
  type = 'text',
  completion = 'off',
) {
  const wrap = element('label', 'ct-hub-field')
  wrap.append(element('span', '', caption))
  const input = element('input')
  input.name = name
  input.type = type
  input.id = 'hub-' + name
  input.required = true
  input.spellcheck = false
  input.setAttribute('autocapitalize', 'none')
  input.setAttribute('autocomplete', completion)
  if (type !== 'password') input.maxLength = 20
  else input.maxLength = 72
  wrap.append(input)
  return { wrap, input }
}

/** Adds a local-account drawer to the existing home screen; no remote requests. */
export function mountProfileHub() {
  const home = document.querySelector<HTMLElement>('#qasr-home')
  const nav = home?.querySelector<HTMLElement>('.qasr-nav')
  if (!home || !nav || document.getElementById('profile-hub')) return

  let tab: Tab = 'profile'
  let auth: Auth = 'login'
  let filter: 'all' | 'owned' = 'all'
  let note = '',
    failed = false,
    busy = false
  let editingIdentity = false
  let editorOwner = '',
    draftName = '',
    draftAvatar = 'default'
  let avatarRead = 0,
    avatarLoading = false
  const clearIdentityDraft = () => {
    editingIdentity = false
    editorOwner = ''
    draftName = ''
    draftAvatar = 'default'
    avatarRead++
    avatarLoading = false
  }
  let crateSelection: Partial<Record<CrateKind, string>> = {}
  let lastReward: { kind: CrateKind; id: string; owner: string } | null = null
  let confirmSale = '',
    viewedFriend = ''
  const dialog = element('dialog', 'ct-hub')
  dialog.id = 'profile-hub'
  dialog.setAttribute('aria-labelledby', 'hub-title')
  const navTitle = element('span', 'ct-home-name')
  const navAvatar = element('span', 'ct-home-avatar')
  navTitle.textContent = 'Профиль'
  const profileNav = button('Профиль', () => open('profile'), 'home-profile')
  profileNav.replaceChildren(navAvatar, navTitle)
  const marketNav = button('Рынок', () => open('market'), 'home-market')
  const friendsNav = button('Друзья', () => open('friends'), 'home-friends')
  const icon = (path: string) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.classList.add('classic-icon')
    svg.setAttribute('aria-hidden', 'true')
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    p.setAttribute('d', path)
    svg.append(p)
    return svg
  }
  marketNav.prepend(icon('M4 5h16l-2 10H6L4 5zM8 19h.5M16 19h.5M2 3h2'))
  friendsNav.prepend(
    icon(
      'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21v-2a8 8 0 0116 0v2M3 5a3 3 0 010 6M2 14a5 5 0 00-1 5',
    ),
  )
  for (const b of [profileNav, marketNav, friendsNav]) {
    b.className = 'ct-hub-launch'
    b.setAttribute('aria-haspopup', 'dialog')
    b.setAttribute('aria-controls', dialog.id)
    if (b === profileNav) home.querySelector('.lobby-header')!.append(b)
    else nav.insertBefore(b, document.getElementById('home-options'))
  }
  const lobbyWalletSlot = element('div', 'ct-lobby-wallet-slot')
  home.querySelector('#home-wallet-anchor')?.append(lobbyWalletSlot)
  document.body.append(dialog)
  for (const event of ['keydown', 'keyup'])
    dialog.addEventListener(event, (e) => e.stopPropagation())

  function setNote(text: string, error = false) {
    note = text
    failed = error
  }
  function safeMessage(error: unknown) {
    return error instanceof Error
      ? error.message
      : 'Не получилось выполнить действие. Повтори попытку.'
  }
  function current() {
    try {
      return profiles.current()
    } catch (error) {
      setNote(safeMessage(error), true)
      return null
    }
  }
  function refreshNav() {
    const p = current()
    navTitle.textContent = p?.displayName ?? 'Профиль'
    navAvatar.replaceChildren(avatarArt(p?.avatar ?? 'default'))
    profileNav.title = p ? 'Профиль: ' + p.displayName : 'Профиль игрока'
    profileNav.classList.toggle('elite', !!p && p.stats.level >= 300)
    profileNav.setAttribute('aria-label', profileNav.title)
    profileNav.classList.toggle('has-profile', !!p)
    lobbyWalletSlot.hidden = !p
    lobbyWalletSlot.replaceChildren(balances(p, true))
  }
  function open(next: Tab) {
    clearIdentityDraft()
    tab = next
    viewedFriend = ''
    auth = 'login'
    filter = 'all'
    confirmSale = ''
    lastReward = null
    crateSelection = {}
    setNote('')
    render()
    if (!dialog.open) dialog.showModal()
  }
  function changeTab(next: Tab) {
    if (busy) return
    clearIdentityDraft()
    tab = next
    viewedFriend = ''
    confirmSale = ''
    lastReward = null
    crateSelection = {}
    setNote('')
    render()
  }
  function run(action: () => unknown, ok: string) {
    if (busy) return
    try {
      action()
      setNote(ok)
    } catch (error) {
      setNote(safeMessage(error), true)
    }
    render()
  }
  function info(text: string) {
    return element('p', 'ct-hub-info', text)
  }
  function section(title: string, kicker?: string) {
    const node = element('section', 'ct-hub-section')
    if (kicker) node.append(element('div', 'ct-hub-eyebrow', kicker))
    node.append(element('h3', '', title))
    return node
  }
  function authCard() {
    const registering = auth === 'register'
    const panel = section(
      registering ? 'Новый профиль' : 'Вход в профиль',
      'ЛОКАЛЬНЫЙ АККАУНТ',
    )
    const modes = element('div', 'ct-hub-segments')
    for (const [mode, title] of [
      ['login', 'Войти'],
      ['register', 'Создать'],
    ] as const) {
      const b = button(
        title,
        () => {
          if (!busy) {
            auth = mode
            setNote('')
            render()
          }
        },
        'hub-auth-' + mode,
      )
      b.setAttribute('aria-pressed', String(auth === mode))
      modes.append(b)
    }
    const form = element('form', 'ct-hub-form')
    form.id = 'hub-auth-form'
    const user = field('username', 'Логин', 'text', 'username')
    const pass = field(
      'password',
      registering ? 'Игровой пароль · от 8 символов' : 'Игровой пароль',
      'password',
      registering ? 'new-password' : 'current-password',
    )
    user.input.placeholder = 'Например, QasrFox'
    const go = element(
      'button',
      'ct-hub-btn primary',
      registering ? 'Создать профиль' : 'Войти',
    )
    go.id = 'hub-auth-submit'
    go.type = 'submit'
    form.append(user.wrap, pass.wrap, go)
    form.onsubmit = async (e) => {
      e.preventDefault()
      if (busy) return
      busy = true
      const username = user.input.value.trim(),
        password = pass.input.value
      pass.input.value = ''
      for (const b of dialog.querySelectorAll<HTMLButtonElement>(
        'button:not(#hub-close)',
      ))
        b.disabled = true
      go.textContent = 'Подождите…'
      try {
        if (registering) await profiles.register(username, password)
        else await profiles.login(username, password)
        setNote(
          registering
            ? 'Профиль создан. В кошельке 100 серебра.'
            : 'Вход выполнен.',
        )
      } catch (error) {
        setNote(safeMessage(error), true)
      } finally {
        busy = false
        render()
      }
    }
    panel.append(
      modes,
      form,
      info(
        'Придумай отдельный игровой пароль, не используй пароль от почты или другого сервиса. Вход и прогресс работают только в этом браузере. Без аккаунта тоже можно играть.',
      ),
    )
    return panel
  }
  function identityEditor(p: PlayerProfile) {
    const panel = section('Изменить профиль', 'ЛИЧНАЯ КАРТОЧКА')
    panel.classList.add('ct-edit-identity')
    const form = element('form', 'ct-identity-form')
    const name = field('display-name', 'Ник в игре · 2–24 символа')
    name.input.maxLength = 48 // native UTF-16 limit; store validates Unicode code points.
    name.input.value = draftName
    name.input.oninput = () => {
      draftName = name.input.value
    }
    const preview = element('div', 'ct-identity-preview')
    const picture = element(
      'div',
      'ct-avatar-frame' + (p.stats.level >= 300 ? ' elite' : ''),
    )
    picture.id = 'hub-avatar-preview'
    picture.append(avatarArt(draftAvatar))
    const previewText = element('div')
    previewText.append(
      element('strong', '', 'Аватар'),
      info('Логин: ' + p.username + '. Он не меняется.'),
    )
    preview.append(picture, previewText)
    const presets = element('div', 'ct-avatar-presets')
    for (const preset of avatarPresets) {
      const pick = button(preset.name, () => {
        avatarRead++
        avatarLoading = false
        draftAvatar = preset.id
        setNote('')
        render()
      })
      pick.dataset.avatar = preset.id
      pick.setAttribute('aria-pressed', String(draftAvatar === preset.id))
      pick.prepend(avatarArt(preset.id))
      presets.append(pick)
    }
    const upload = element('div', 'ct-avatar-upload')
    const fileLabel = element('label', 'ct-hub-field')
    const file = element('input')
    file.type = 'file'
    file.id = 'hub-avatar-file'
    file.accept = 'image/jpeg,image/png,image/webp,.jpeg,.jpg,.png,.webp'
    fileLabel.htmlFor = file.id
    fileLabel.append(
      element('span', '', 'Своя фотография (JPEG, PNG, WebP · до 5 МБ)'),
      file,
    )
    file.onchange = async () => {
      const source = file.files?.[0]
      if (!source) return
      const generation = ++avatarRead
      avatarLoading = true
      setNote('Подготавливаем фото…')
      render()
      try {
        const image = await encodeAvatar(source)
        if (
          !editingIdentity ||
          generation !== avatarRead ||
          editorOwner !== p.username
        )
          return
        draftAvatar = image
        setNote('Фото готово к сохранению.')
      } catch (error) {
        if (generation !== avatarRead) return
        setNote(safeMessage(error), true)
      } finally {
        if (editingIdentity && generation === avatarRead) {
          avatarLoading = false
          render()
        }
      }
    }
    upload.append(
      fileLabel,
      info(
        'Фото уменьшается до 128×128 и хранится здесь, в браузере. В сеть не отправляется.',
      ),
    )
    const actions = element('div', 'ct-hub-actions')
    const save = element('button', 'ct-hub-btn primary', 'Сохранить')
    save.id = 'hub-save-identity'
    save.type = 'submit'
    save.disabled = avatarLoading
    actions.append(
      save,
      button(
        'Отмена',
        () => {
          clearIdentityDraft()
          setNote('')
          render()
        },
        'hub-cancel-identity',
      ),
      button(
        'Сбросить аватар',
        () => {
          avatarRead++
          avatarLoading = false
          draftAvatar = 'default'
          setNote('')
          render()
        },
        'hub-avatar-reset',
      ),
    )
    form.onsubmit = (e) => {
      e.preventDefault()
      if (avatarLoading) return
      if (current()?.username !== editorOwner) {
        clearIdentityDraft()
        setNote(
          'Аккаунт изменился. Войди снова, чтобы редактировать профиль.',
          true,
        )
        render()
        return
      }
      try {
        profiles.updateIdentity({ displayName: draftName, avatar: draftAvatar })
        clearIdentityDraft()
        setNote('Имя и аватар сохранены.')
      } catch (error) {
        setNote(safeMessage(error), true)
      }
      render()
      document.getElementById('hub-edit-identity')?.focus()
    }
    form.append(preview, name.wrap, presets, upload, actions)
    panel.append(form)
    return panel
  }
  function progression(p: PlayerProfile) {
    const card = section('Уровень и опыт', 'БОЕВОЙ ПРОГРЕСС')
    card.classList.add('ct-level-card')
    card.id = 'hub-level-progress'
    const { level, levelXp, nextLevelXp, xp } = p.stats
    const heading = element('div', 'ct-xp-heading')
    const total = element('span', 'ct-xp-total', 'Всего ' + n(xp) + ' XP')
    total.id = 'hub-total-xp'
    heading.append(
      element('strong', '', 'Ур. ' + n(level) + ' → ' + n(level + 1)),
      total,
    )
    const bar = element('progress', 'ct-xp-progress')
    bar.id = 'hub-xp-progress'
    bar.max = nextLevelXp
    bar.value = levelXp
    bar.setAttribute(
      'aria-label',
      'Опыт до следующего уровня: ' + n(levelXp) + ' из ' + n(nextLevelXp),
    )
    const count = element('div', 'ct-xp-numbers')
    count.append(
      element('span', '', '' + n(levelXp) + ' / ' + n(nextLevelXp) + ' XP'),
      element(
        'span',
        '',
        'Осталось ' + n(Math.max(0, nextLevelXp - levelXp)) + ' XP',
      ),
    )
    const milestone = element('div', 'ct-xp-milestone')
    milestone.id = 'hub-next-level-reward'
    const nextTier =
      level < 300 ? Math.min(300, (Math.floor(level / 5) + 1) * 5) : level + 1
    const dot = element(
      'div',
      'ct-xp-milestone-mark',
      level >= 300 ? '03' : '01',
    )
    const desc = element('div')
    desc.append(
      element('strong', '', 'Награда за ' + n(nextTier) + ' уровень'),
      info(
        level >= 300
          ? '3 обычных ящика за каждый следующий уровень.'
          : nextTier === 300
            ? '1 обычный ящик и особая золотая рамка.'
            : '1 обычный ящик. Награда за каждый пятый уровень.',
      ),
    )
    milestone.append(dot, desc)
    const rules = element('details', 'ct-match-rules')
    rules.append(
      element('summary', '', 'Правила развития'),
      info(
        'Уровни не ограничены. За завершённые матчи даётся опыт: 110 XP за победу, 85 за ничью и 60 за поражение, плюс 5 XP за каждое из первых 20 устранений. Для 2-го уровня нужно 250 XP; для каждого следующего на 100 XP больше. С уровня 300 доступна особая рамка; далее — 3 обычных ящика за новый уровень.',
      ),
    )
    card.append(heading, bar, count, milestone, rules)
    return card
  }
  function profileBody(p: PlayerProfile) {
    const fragment = document.createDocumentFragment()
    const badge = CATALOG.find((item) => item.id === p.equipped)
    const hero = element('section', 'ct-hub-identity')
    if (badge) hero.style.setProperty('--badge-color', badge.color)
    const art = element(
      'div',
      'ct-avatar-frame' + (p.stats.level >= 300 ? ' elite' : ''),
    )
    art.id = 'hub-player-avatar'
    art.append(avatarArt(p.avatar))
    const emblem = element('span', 'ct-profile-emblem')
    emblem.append(badgeArt(badge?.id))
    emblem.style.setProperty('--token-color', badge?.color ?? '#bcd0cc')
    art.append(emblem)
    const details = element('div', 'ct-hub-user')
    details.append(
      element('div', 'ct-hub-eyebrow', 'КАРТОЧКА ИГРОКА'),
      element('h3', '', p.displayName),
      element('p', '', badge?.name ?? 'Стандартная эмблема'),
    )
    const login = element('span', 'ct-profile-login', 'Логин: ' + p.username)
    login.id = 'hub-player-login'
    details.append(login)
    const level = element('div', 'ct-hub-level')
    level.append(
      element('strong', '', 'УР. ' + n(p.stats.level)),
      element('span', '', p.stats.level >= 300 ? 'ЭЛИТА' : 'ПРОФИЛЬ'),
    )
    hero.append(art, details, level)
    const card = section('Статистика', 'ЗАВЕРШЁННЫЕ МАТЧИ')
    const stats = element('dl', 'ct-hub-stats')
    for (const [name, value] of [
      ['Матчи', n(p.stats.matches)],
      ['Победы', n(p.stats.wins)],
      ['Ничьи', n(p.stats.draws)],
      ['Устранения', n(p.stats.kills)],
      ['Выбывания', n(p.stats.deaths)],
      [
        'K/D',
        (p.stats.kills / Math.max(1, p.stats.deaths)).toLocaleString('ru-RU', {
          maximumFractionDigits: 2,
        }),
      ],
      ['В игре', timePlayed(p.stats.seconds)],
      ['Ящики', n(p.crates.regular + p.crates.premium)],
    ]) {
      const entry = element('div')
      entry.append(element('dt', '', name), element('dd', '', value))
      stats.append(entry)
    }
    card.append(stats)
    const actions = element('div', 'ct-hub-actions')
    actions.append(
      button(
        'Изменить имя / аватар',
        () => {
          editingIdentity = true
          editorOwner = p.username
          draftName = p.displayName
          draftAvatar = p.avatar
          setNote('')
          render()
          dialog.querySelector('.ct-hub-scroll')?.scrollTo(0, 0)
          document.getElementById('hub-display-name')?.focus()
        },
        'hub-edit-identity',
        'primary',
      ),
      button(
        'Коллекция',
        () => {
          filter = 'owned'
          changeTab('market')
        },
        'hub-collection',
      ),
      button('Мои ящики', () => changeTab('crates'), 'hub-my-crates'),
      button(
        'Выйти из аккаунта',
        () => run(() => profiles.logout(), 'Ты вышел. Можно играть как гость.'),
        'hub-logout',
      ),
    )
    const edit = actions.firstElementChild!
    const identityActions = element('div', 'ct-identity-actions')
    identityActions.append(edit)
    fragment.append(hero, identityActions, progression(p), card, actions)
    return fragment
  }
  function marketBody(p: PlayerProfile | null) {
    const panel = section('Рынок эмблем', 'КОЛЛЕКЦИЯ / ОФОРМЛЕНИЕ')
    panel.append(
      info(
        'Эмблемы для карточки игрока продаются за серебро (S), которое дают за завершённые матчи. Золото (G) — премиум-валюта; пополнение пока недоступно. Торговли между игроками нет.',
      ),
    )
    const top = element('div', 'ct-hub-actions')
    const all = button(
      'Витрина',
      () => {
        filter = 'all'
        confirmSale = ''
        render()
      },
      'hub-market-all',
    )
    all.setAttribute('aria-pressed', String(filter === 'all'))
    const owned = button(
      'Мои предметы',
      () => {
        filter = 'owned'
        confirmSale = ''
        render()
      },
      'hub-market-owned',
    )
    owned.setAttribute('aria-pressed', String(filter === 'owned'))
    top.append(all, owned)
    top.append(
      button('К ящикам →', () => changeTab('crates'), 'hub-market-crates'),
    )
    if (!p)
      top.append(
        button(
          'Войти для покупки',
          () => changeTab('profile'),
          'hub-market-login',
          'primary',
        ),
      )
    panel.append(top)
    const grid = element('div', 'ct-hub-products')
    for (const item of CATALOG) {
      const has = !!p?.inventory.includes(item.id),
        equipped = p?.equipped === item.id
      if (filter === 'owned' && !has) continue
      const card = element('article', 'ct-hub-product')
      card.dataset.item = item.id
      card.style.setProperty('--badge-color', item.color)
      const glyph = element('div', 'ct-hub-sample')
      glyph.append(badgeArt(item.id))
      glyph.setAttribute('aria-hidden', 'true')
      const body = element('div', 'ct-hub-product-body')
      body.append(
        element('h4', '', item.name),
        element('p', '', item.description),
      )
      const actions = element('div', 'ct-hub-actions')
      if (has) {
        const equip = button(
          equipped ? 'Снять' : 'Надеть',
          () =>
            run(
              () => profiles.equip(equipped ? null : item.id),
              equipped ? 'Эмблема снята.' : 'Эмблема установлена.',
            ),
          '',
          'primary',
        )
        equip.dataset.action = 'equip'
        const sell = button(
          confirmSale === item.id
            ? 'Подтвердить · ' + n(item.sellPrice) + ' S'
            : 'Продать · ' + n(item.sellPrice) + ' S',
          () => {
            if (confirmSale !== item.id) {
              confirmSale = item.id
              render()
              return
            }
            confirmSale = ''
            run(() => profiles.sell(item.id), 'Эмблема продана.')
          },
        )
        sell.dataset.action = 'sell'
        actions.append(equip, sell)
        if (confirmSale === item.id)
          actions.append(
            button('Отмена', () => {
              confirmSale = ''
              render()
            }),
          )
      } else {
        const canBuy = !!p && p.silver >= item.price
        const buy = button(
          (p ? 'Купить · ' : '') + n(item.price) + ' S',
          () =>
            run(() => profiles.buy(item.id), 'Предмет добавлен в коллекцию.'),
          '',
          'primary',
        )
        buy.dataset.action = 'buy'
        buy.disabled = !canBuy
        if (p && !canBuy) buy.title = 'Недостаточно серебра'
        actions.append(buy)
      }
      body.append(actions)
      if (equipped) body.prepend(element('span', 'ct-hub-tag', 'НАДЕТО'))
      card.append(glyph, body)
      grid.append(card)
    }
    panel.append(
      grid.childElementCount
        ? grid
        : info('Коллекция пока пуста. Предметы можно выбрать на витрине.'),
    )
    return panel
  }
  function cratesBody(p: PlayerProfile | null) {
    const panel = section('Склад ящиков', 'СНАБЖЕНИЕ / QASR PASS')
    panel.classList.add('ct-depot')
    panel.append(
      info(
        'В каждом ящике одна эмблема на выбор. Посмотри содержимое и выбери, что забрать. Случайных наград нет. Пополнение премиум-валюты пока недоступно.',
      ),
    )
    if (!p) {
      const guest = element('div', 'ct-depot-guest')
      guest.append(
        info(
          'Ты играешь как гость. Войди, чтобы сохранять валюту и ящики на этом устройстве.',
        ),
        button(
          'Войти',
          () => changeTab('profile'),
          'hub-crates-login',
          'primary',
        ),
      )
      panel.append(guest)
    }
    const grid = element('div', 'ct-crate-grid')
    for (const kind of ['regular', 'premium'] as const) {
      const box = CRATES[kind],
        qty = p?.crates[kind] ?? 0
      const pool = box.items.map((id) =>
        CATALOG.find((item) => item.id === id)!,
      )
      const available = pool.filter((item) => !p?.inventory.includes(item.id))
      const spec = kind === 'regular' ? 'ПОЛЕВАЯ СЕРИЯ' : 'ЗОЛОТАЯ СЕРИЯ'
      const unit = box.currency === 'silver' ? 'S' : 'G'
      const unitName = box.currency === 'silver' ? 'серебра' : 'золота'
      const card = element('article', 'ct-crate ct-crate-' + kind)
      card.dataset.crate = kind
      const image = element('div', 'ct-crate-image')
      const serial = element(
        'span',
        'ct-crate-serial',
        kind === 'regular' ? 'QP • 01' : 'QP • 02',
      )
      const price = element('span', 'ct-crate-price', n(box.cost) + ' ' + unit)
      price.setAttribute('aria-label', 'Цена: ' + n(box.cost) + ' ' + unitName)
      image.append(serial, crateArt(kind), price)
      const content = element('div', 'ct-crate-content')
      const title = element('div', 'ct-crate-title')
      title.append(
        element('div', 'ct-hub-eyebrow', spec),
        element('h4', '', box.name),
      )
      const count = element('span', 'ct-crate-count', 'На складе: ' + n(qty))
      count.id = 'hub-count-' + kind
      const shownPool = element('div', 'ct-crate-pool')
      shownPool.setAttribute('aria-label', 'Содержимое')
      for (const item of pool) {
        const token = element('div', 'ct-crate-glyph')
        token.style.setProperty('--token-color', item.color)
        token.append(badgeArt(item.id), element('span', '', item.name))
        if (p?.inventory.includes(item.id)) {
          token.classList.add('owned')
          token.title = 'В коллекции: ' + item.name
        }
        shownPool.append(token)
      }
      const buy = button(
        'Купить · ' + n(box.cost) + ' ' + unit,
        () => {
          run(() => {
            profiles.buyCrate(kind)
            lastReward = null
          }, box.name + ' на складе. Выбери эмблему и открой ящик.')
        },
        'hub-buy-' + kind,
      )
      const enoughCrates = qty >= available.length
      buy.disabled =
        !p ||
        available.length === 0 ||
        enoughCrates ||
        p[box.currency] < box.cost
      const reason = !p
        ? ''
        : !available.length
          ? 'Все три эмблемы уже в коллекции.'
          : enoughCrates
            ? 'Твоих ящиков хватит на все оставшиеся эмблемы.'
            : p[box.currency] < box.cost
              ? (kind === 'premium'
                  ? 'Платная валюта. Пополнение пока недоступно. Для покупки не хватает '
                  : 'Для покупки не хватает ') +
                n(box.cost - p[box.currency]) +
                ' ' +
                unitName +
                '.'
              : ''
      if (buy.disabled) buy.title = reason || 'Сначала войди в профиль.'
      content.append(title, shownPool, count, buy)
      if (reason) content.append(element('p', 'ct-crate-hint', reason))
      const claim = element('div', 'ct-crate-claim')
      const label = element('label', '', 'Твоя эмблема')
      const choice = element('select')
      choice.id = label.htmlFor = 'hub-choice-' + kind
      for (const item of pool) {
        const owned = !!p?.inventory.includes(item.id)
        const option = element(
          'option',
          '',
          item.name + (owned ? ' · уже есть' : ''),
        )
        option.value = item.id
        option.disabled = owned
        choice.append(option)
      }
      const chosen =
        available.find((item) => item.id === crateSelection[kind]) ??
        available[0]
      if (chosen) choice.value = chosen.id
      choice.disabled = !p || !available.length
      choice.onchange = () => {
        crateSelection[kind] = choice.value
      }
      const openCrate = button(
        'Открыть ящик',
        () => {
          const item = available.find((i) => i.id === choice.value)
          if (!p || !item) return
          run(
            () => {
              profiles.openCrate(kind, item.id)
              lastReward = { kind, id: item.id, owner: p.username }
            },
            'В коллекции новая эмблема: ' + item.name + '.',
          )
          document.getElementById('hub-equip-reward')?.focus()
        },
        'hub-open-' + kind,
        'primary',
      )
      openCrate.disabled = !p || qty === 0 || !available.length
      if (openCrate.disabled)
        openCrate.title = !p
          ? 'Сначала войди в профиль.'
          : !available.length
            ? 'Все эмблемы уже есть.'
            : 'Сначала купи или заработай ящик.'
      claim.append(label, choice, openCrate)
      content.append(claim)
      const rewardItem =
        p &&
        lastReward?.owner === p.username &&
        lastReward.kind === kind &&
        p.inventory.includes(lastReward.id)
          ? pool.find((item) => item.id === lastReward!.id)
          : null
      if (p && rewardItem) {
        const reward = element('div', 'ct-crate-reward')
        reward.id = 'hub-crate-reward'
        reward.style.setProperty('--token-color', rewardItem.color)
        const description = element('div')
        description.append(
          element('span', 'ct-hub-eyebrow', 'В ТВОЕЙ КОЛЛЕКЦИИ'),
          element('strong', '', rewardItem.name),
        )
        const equipped = p.equipped === rewardItem.id
        const equip = button(
          equipped ? 'Надето' : 'Надеть',
          () =>
            run(() => profiles.equip(rewardItem.id), 'Эмблема установлена.'),
          'hub-equip-reward',
        )
        equip.disabled = equipped
        reward.append(badgeArt(rewardItem.id), description, equip)
        content.append(reward)
      }
      card.append(image, content)
      grid.append(card)
    }
    const goldNote = info(
      'G — премиум-валюта. Пополнение пока недоступно; матчи приносят только серебро и опыт.',
    )
    goldNote.id = 'hub-gold-note'
    panel.append(goldNote, grid)
    const supply = element('div', 'ct-supply')
    const done = (p?.stats.matches ?? 0) % REGULAR_CRATE_INTERVAL
    supply.append(
      element('div', 'ct-hub-eyebrow', 'БОЕВОЕ СНАБЖЕНИЕ'),
      element(
        'h4',
        '',
        'Бесплатный ящик за каждые ' + REGULAR_CRATE_INTERVAL + ' матчей',
      ),
    )
    const tracker = element('div', 'ct-supply-progress')
    tracker.setAttribute('aria-hidden', 'true')
    for (let i = 0; i < REGULAR_CRATE_INTERVAL; i++)
      tracker.append(element('i', i < done ? 'done' : ''))
    const caption = element(
      'p',
      'ct-hub-info',
      p
        ? 'Прогресс до следующего обычного ящика: ' +
            n(done) +
            ' из ' +
            REGULAR_CRATE_INTERVAL +
            '.'
        : 'Войди в профиль перед началом матча, чтобы получать награды.',
    )
    const rules = element('details', 'ct-match-rules')
    rules.append(
      element('summary', '', 'Как заработать серебро?'),
      info(
        'Доиграй матч на QASR PASS или в командном бою. За победу: 50 S; за ничью: 35 S; за поражение: 25 S. За каждое из первых 20 устранений добавляется ещё 2 S. Тренировка и досрочный выход не засчитываются. Новый профиль начинает со 100 S и 0 G. Золото — платная валюта; пополнение пока недоступно и в матчах не начисляется.',
      ),
    )
    supply.append(tracker, caption, rules)
    panel.append(supply)
    return panel
  }
  function friendsBody(p: PlayerProfile | null) {
    const panel = section('Друзья', 'ЛОКАЛЬНЫЙ СПИСОК')
    panel.append(
      info(
        'Заявки отправляются по неизменному логину (не по нику) и доступны только между аккаунтами в этом браузере. Профили с другого телефона пока не видны.',
      ),
    )
    if (!p) {
      panel.append(
        button(
          'Войти или создать аккаунт',
          () => changeTab('profile'),
          'hub-friends-login',
          'primary',
        ),
      )
      return panel
    }
    const form = element('form', 'ct-hub-friend-form')
    const u = field('friend-name', 'Логин друга')
    u.input.placeholder = 'Точный логин игрока'
    const send = element('button', 'ct-hub-btn primary', 'Отправить заявку')
    send.type = 'submit'
    send.id = 'hub-friend-submit'
    form.append(u.wrap, send)
    form.onsubmit = (e) => {
      e.preventDefault()
      run(
        () => profiles.requestFriend(u.input.value.trim()),
        'Заявка отправлена.',
      )
    }
    panel.append(form)
    function roster(
      label: string,
      list: string[],
      kind: 'in' | 'out' | 'friend',
    ) {
      const group = element('section', 'ct-hub-roster')
      group.dataset.group = kind
      group.append(element('h4', '', label + ' · ' + list.length))
      if (!list.length) group.append(info('Пока пусто'))
      for (const name of list) {
        const row = element('div', 'ct-hub-friend')
        let identity: ReturnType<typeof profiles.friendCard> | undefined
        if (kind === 'friend') {
          try {
            identity = profiles.friendCard(name)
          } catch {
            /* stale link will refresh */
          }
        }
        if (identity) {
          const mini = element('div', 'ct-friend-avatar-mini')
          mini.append(avatarArt(identity.avatar))
          row.append(mini)
        }
        const friendName = element('strong', '', identity?.displayName ?? name)
        if (identity && identity.displayName !== name)
          friendName.append(element('small', 'ct-friend-login', name))
        row.append(friendName)
        const action = (label: string, f: () => unknown, ok: string) =>
          button(label, () => run(f, ok))
        if (kind === 'in')
          row.append(
            action(
              'Принять',
              () => profiles.acceptFriend(name),
              'Заявка принята.',
            ),
            action(
              'Отклонить',
              () => profiles.declineFriend(name),
              'Заявка отклонена.',
            ),
          )
        if (kind === 'out')
          row.append(
            action(
              'Отменить',
              () => profiles.cancelRequest(name),
              'Заявка отменена.',
            ),
          )
        if (kind === 'friend') {
          const preview = button(
            viewedFriend === name ? 'Свернуть' : 'Карточка',
            () => {
              viewedFriend = viewedFriend === name ? '' : name
              render()
            },
          )
          preview.dataset.action = 'friend-card'
          preview.setAttribute('aria-expanded', String(viewedFriend === name))
          row.append(
            preview,
            action(
              'Убрать',
              () => profiles.removeFriend(name),
              'Игрок убран из друзей.',
            ),
          )
        }
        group.append(row)
        if (kind === 'friend' && viewedFriend === name) {
          try {
            const card = identity ?? profiles.friendCard(name)
            const item = CATALOG.find((x) => x.id === card.equipped)
            const panel = element('div', 'ct-hub-friend-card')
            const icon = element(
              'div',
              'ct-avatar-frame' + (card.stats.level >= 300 ? ' elite' : ''),
            )
            icon.append(avatarArt(card.avatar))
            const meta = element('div')
            meta.append(
              element('strong', 'ct-friend-display-name', card.displayName),
              info(
                'Логин: ' + card.username + ' · Уровень ' + n(card.stats.level),
              ),
              info(item?.name ?? 'Стандартная эмблема'),
              info(
                'Матчи: ' +
                  n(card.stats.matches) +
                  ' · Победы: ' +
                  n(card.stats.wins) +
                  ' · K/D: ' +
                  (
                    card.stats.kills / Math.max(1, card.stats.deaths)
                  ).toLocaleString('ru-RU', { maximumFractionDigits: 2 }),
              ),
            )
            panel.append(icon, meta)
            group.append(panel)
          } catch (error) {
            group.append(info(safeMessage(error)))
          }
        }
      }
      panel.append(group)
    }
    roster('Входящие', p.incoming, 'in')
    roster('Мои друзья', p.friends, 'friend')
    if (p.outgoing.length) roster('Исходящие', p.outgoing, 'out')
    return panel
  }
  function render() {
    const previousFocus = dialog.contains(document.activeElement)
      ? document.activeElement?.id
      : ''
    const oldScroll = dialog.querySelector('.ct-hub-scroll')?.scrollTop ?? 0
    const oldTab = dialog.dataset.tab
    const p = current()
    if (editingIdentity && p?.username !== editorOwner) clearIdentityDraft()
    dialog.dataset.tab = tab
    const top = element('header', 'ct-hub-head')
    const id = element('div', 'ct-hub-head-id')
    id.append(
      element('span', 'ct-hub-eyebrow', 'COUNTERTOPS / НА УСТРОЙСТВЕ'),
      element('h2', '', 'Центр игрока'),
    )
    id.lastElementChild!.id = 'hub-title'
    top.append(
      id,
      balances(p),
      button('×', () => dialog.close(), 'hub-close'),
    )
    top.lastElementChild!.setAttribute('aria-label', 'Закрыть центр игрока')
    const bar = element('nav', 'ct-hub-tabs')
    bar.setAttribute('aria-label', 'Разделы центра игрока')
    for (const key of Object.keys(tabs) as Tab[]) {
      const b = button(tabs[key], () => changeTab(key), 'hub-tab-' + key)
      b.setAttribute('aria-pressed', String(tab === key))
      bar.append(b)
    }
    const scroll = element('div', 'ct-hub-scroll')
    const status = element('div', 'ct-hub-status', note)
    status.setAttribute('role', failed ? 'alert' : 'status')
    status.hidden = !note
    status.classList.toggle('error', failed)
    scroll.append(status)
    if (tab === 'profile')
      scroll.append(
        p ? (editingIdentity ? identityEditor(p) : profileBody(p)) : authCard(),
      )
    else if (tab === 'market') scroll.append(marketBody(p))
    else if (tab === 'crates') scroll.append(cratesBody(p))
    else scroll.append(friendsBody(p))
    dialog.replaceChildren(top, bar, scroll)
    scroll.scrollTop = oldTab === tab ? oldScroll : 0
    refreshNav()
    if (
      dialog.open &&
      previousFocus &&
      !previousFocus.startsWith('hub-password')
    ) {
      const focus = document.getElementById(previousFocus)
      if (focus && dialog.contains(focus)) focus.focus({ preventScroll: true })
    }
  }
  // If another tab updates this browser's profiles, refresh the visible hub
  // without interrupting an active password/friend-name field.
  window.addEventListener('pageshow', refreshNav)
  window.addEventListener('storage', () => {
    refreshNav()
    if (
      dialog.open &&
      !busy &&
      !editingIdentity &&
      !(document.activeElement instanceof HTMLInputElement)
    )
      render()
  })
  dialog.addEventListener('close', () => {
    clearIdentityDraft()
    dialog.replaceChildren()
    setNote('')
    confirmSale = ''
  })
  refreshNav()
}
