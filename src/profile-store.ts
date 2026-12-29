// Device-local demo profiles. This module never sends credentials or gameplay
// records over the network. A person with access to the browser's storage can
// change it: these records are NOT suitable as server authorization or rankings.
export type MatchResult = {
  matchId: string
  mode: 'match' | 'tdm'
  result: 'win' | 'loss' | 'draw'
  kills: number
  deaths: number
  seconds: number
}

export type PlayerStats = {
  matches: number
  wins: number
  draws: number
  kills: number
  deaths: number
  seconds: number
  xp: number
  level: number
  levelXp: number
  nextLevelXp: number
}

export type PlayerProfile = {
  username: string
  displayName: string
  avatar: string
  stats: PlayerStats
  silver: number
  gold: number
  crates: Record<CrateKind, number>
  /** Compatibility only. Equal to silver; never a separate stored balance. */
  credits: number
  inventory: string[]
  equipped: string | null
  friends: string[]
  incoming: string[]
  outgoing: string[]
}

export type CatalogItem = {
  id: string
  name: string
  description: string
  price: number
  sellPrice: number
  color: string
  icon: string
}

// Fixed-price, cosmetic-only collection. No real money, loot rolls or gameplay bonuses.
export const CATALOG: readonly Readonly<CatalogItem>[] = Object.freeze(
  [
    {
      id: 'sirocco',
      name: 'Сирокко',
      description: 'Песочная эмблема профиля',
      price: 80,
      sellPrice: 40,
      color: '#ffc16f',
      icon: '◇',
    },
    {
      id: 'oasis',
      name: 'Оазис',
      description: 'Бирюзовая эмблема профиля',
      price: 120,
      sellPrice: 60,
      color: '#57dcbe',
      icon: '❖',
    },
    {
      id: 'nightwatch',
      name: 'Ночная смена',
      description: 'Холодное свечение над городом',
      price: 180,
      sellPrice: 90,
      color: '#86a9ff',
      icon: '☾',
    },
    {
      id: 'ember',
      name: 'Уголь',
      description: 'Тлеющий знак коллекции QASR',
      price: 260,
      sellPrice: 130,
      color: '#ff795c',
      icon: '✦',
    },
    {
      id: 'mirage',
      name: 'Мираж',
      description: 'Фиолетовая эмблема коллекции',
      price: 360,
      sellPrice: 180,
      color: '#c397ff',
      icon: '◈',
    },
    {
      id: 'zenith',
      name: 'Зенит',
      description: 'Золотой знак горизонта',
      price: 500,
      sellPrice: 250,
      color: '#ffdf74',
      icon: '✺',
    },
  ].map((item) => Object.freeze(item)),
)

export type CrateKind = 'regular' | 'premium'
type CrateDefinition = Readonly<{
  name: string
  cost: number
  currency: 'silver' | 'gold'
  items: readonly string[]
}>
// Show the full pool before purchase: the opener chooses ONE known reward.
export const CRATES: Readonly<Record<CrateKind, CrateDefinition>> =
  Object.freeze({
    regular: Object.freeze({
      name: 'Обычный ящик',
      cost: 100,
      currency: 'silver',
      items: Object.freeze(['sirocco', 'oasis', 'nightwatch']),
    }),
    premium: Object.freeze({
      name: 'Премиум-ящик',
      cost: 100,
      currency: 'gold',
      items: Object.freeze(['ember', 'mirage', 'zenith']),
    }),
  })
export const REGULAR_CRATE_INTERVAL = 5
export const LEVEL_CRATE_INTERVAL = 5
export const LEGEND_LEVEL = 300
// Countertops' own progressively rising XP curve. There is no practical cap.
// The XP to finish n levels is 50*n*(n+4), avoiding a loop over high levels.
export function levelProgress(xp: number) {
  xp = Number.isFinite(xp)
    ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(xp)))
    : 0
  const required = (finished: number) => 50 * finished * (finished + 4)
  let finished = Math.floor(Math.sqrt(xp / 50 + 4) - 2)
  // Correct floating-point rounding exactly at a level boundary.
  if (required(finished) > xp) finished--
  if (required(finished + 1) <= xp) finished++
  return {
    level: finished + 1,
    levelXp: xp - required(finished),
    nextLevelXp: 250 + 100 * finished,
  }
}
const milestoneCrates = (level: number) =>
  Math.floor(Math.min(LEGEND_LEVEL, level) / LEVEL_CRATE_INTERVAL) +
  3 * Math.max(0, level - LEGEND_LEVEL)
export function matchReward(
  match: Pick<MatchResult, 'result' | 'kills'>,
  completedMatches: number,
  previousXP = 0,
) {
  const bases = { win: 50, draw: 35, loss: 25 }
  const xpBase = { win: 110, draw: 85, loss: 60 }
  const kills = Math.min(20, match.kills)
  const xp = Math.min(
    Number.MAX_SAFE_INTEGER - previousXP,
    xpBase[match.result] + kills * 5,
  )
  const before = levelProgress(previousXP).level
  const after = levelProgress(previousXP + xp).level
  return {
    silver: bases[match.result] + kills * 2,
    gold: 0,
    xp,
    regularCrates:
      Number(
        completedMatches > 0 && completedMatches % REGULAR_CRATE_INTERVAL === 0,
      ) +
      milestoneCrates(after) -
      milestoneCrates(before),
  }
}

type SavedStats = Omit<PlayerStats, 'level' | 'levelXp' | 'nextLevelXp'>
type Account = {
  id: string
  username: string
  displayName: string
  avatar: string
  salt: string
  verifier: string
  silver: number
  gold: number
  crates: Record<CrateKind, number>
  stats: SavedStats
  inventory: string[]
  equipped: string | null
  matches: string[]
}
type Connection = { from: string; to: string; accepted: boolean }
type Database = { version: 3; accounts: Account[]; links: Connection[] }
type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const dbKey = 'countertops.profiles.v1'
const sessionKey = 'countertops.profile-session.v1'
const max = Number.MAX_SAFE_INTEGER
const startingSilver = 100
const startingGold = 0
const walletLimit = 1_000_000_000
const statKeys = [
  'matches',
  'wins',
  'draws',
  'kills',
  'deaths',
  'seconds',
  'xp',
] as const
const freshStats = (): SavedStats => ({
  matches: 0,
  wins: 0,
  draws: 0,
  kills: 0,
  deaths: 0,
  seconds: 0,
  xp: 0,
})
const text = (value: string) => value.normalize('NFKC').trim()
const folded = (value: string) => text(value).toLowerCase()
const namePattern = /^[\p{L}\p{M}\p{N} _.'’\-]{2,24}$/u
const userPattern = /^[\p{L}\p{N}_]{3,20}$/u
const isInteger = (v: unknown, limit = max): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= limit
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const fromHex = (value: string) =>
  Uint8Array.from(value.match(/../g)!, (pair) => parseInt(pair, 16))
const unique = (values: string[]) => new Set(values).size === values.length
const storageError = () =>
  Error(
    'Хранилище браузера недоступно. Разрешите локальное сохранение или играйте как гость.',
  )
const signedOut = () => Error('Сначала войдите в локальный профиль.')
const wrongLogin = () => Error('Неверный логин или пароль.')
const badDB = () =>
  Error(
    'Локальные данные профилей повреждены или несовместимы. Игра доступна без входа; данные не изменены.',
  )
const catalogItem = (id: string) => CATALOG.find((item) => item.id === id)

// Images remain device-local, never remote URLs or executable formats. Validate
// MIME, alphabet, byte count and basic image headers/dimensions; browser UI
// additionally decodes and re-encodes before saving.
export const AVATAR_PRESETS = Object.freeze([
  'default',
  ...CATALOG.map((item) => item.id),
])
export const MAX_AVATAR_BYTES = 64 * 1024
export const MAX_AVATAR_SIDE = 512
function validAvatar(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (AVATAR_PRESETS.includes(value)) return true
  if (value.length > 32 + Math.ceil(MAX_AVATAR_BYTES / 3) * 4) return false
  const match =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2].length % 4 !== 0) return false
  try {
    const bytes = Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0))
    if (bytes.length > MAX_AVATAR_BYTES) return false
    const view = new DataView(bytes.buffer)
    const str = (offset: number, length: number) =>
      String.fromCharCode(...bytes.slice(offset, offset + length))
    const dimensionsOK = (w: number, h: number) =>
      w > 0 && h > 0 && w <= MAX_AVATAR_SIDE && h <= MAX_AVATAR_SIDE
    if (match[1] === 'png') {
      return (
        bytes.length >= 45 &&
        view.getUint32(0) === 0x89504e47 &&
        view.getUint32(4) === 0x0d0a1a0a &&
        view.getUint32(8) === 13 &&
        str(12, 4) === 'IHDR' &&
        str(bytes.length - 8, 4) === 'IEND' &&
        dimensionsOK(view.getUint32(16), view.getUint32(20))
      )
    }
    if (match[1] === 'jpeg') {
      if (
        view.getUint16(0) !== 0xffd8 ||
        view.getUint16(bytes.length - 2) !== 0xffd9
      )
        return false
      let off = 2
      while (off + 4 <= bytes.length && bytes[off] === 255) {
        while (bytes[off] === 255) off++
        const marker = bytes[off++]
        if (marker === 0xda || marker === 0xd9) return false
        const length = view.getUint16(off)
        if (length < 2 || off + length > bytes.length) return false
        if ([0xc0, 0xc1, 0xc2].includes(marker)) {
          return (
            length >= 8 &&
            dimensionsOK(view.getUint16(off + 5), view.getUint16(off + 3))
          )
        }
        off += length
      }
      return false
    }
    if (
      bytes.length < 25 ||
      str(0, 4) !== 'RIFF' ||
      view.getUint32(4, true) !== bytes.length - 8 ||
      str(8, 4) !== 'WEBP'
    )
      return false
    const chunkLength = view.getUint32(16, true)
    if (20 + chunkLength > bytes.length) return false
    const chunk = str(12, 4)
    if (chunk === 'VP8X') {
      if (chunkLength !== 10 || bytes[20] & 2) return false // no animation
      const u24 = (off: number) =>
        bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16)
      return dimensionsOK(1 + u24(24), 1 + u24(27))
    }
    if (chunk === 'VP8L') {
      if (chunkLength < 5 || bytes[20] !== 0x2f) return false
      const bits = view.getUint32(21, true)
      return dimensionsOK(1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff))
    }
    if (chunk === 'VP8 ') {
      return (
        chunkLength >= 10 &&
        bytes[23] === 0x9d &&
        bytes[24] === 0x01 &&
        bytes[25] === 0x2a &&
        dimensionsOK(
          view.getUint16(26, true) & 0x3fff,
          view.getUint16(28, true) & 0x3fff,
        )
      )
    }
  } catch {
    // Includes invalid base64 and truncated image headers.
  }
  return false
}

function decode(raw: string | null): Database {
  if (raw === null) return { version: 3, accounts: [], links: [] }
  let db: unknown
  try {
    db = JSON.parse(raw)
  } catch {
    throw badDB()
  }
  if (
    !object(db) ||
    (db.version !== 1 && db.version !== 2 && db.version !== 3) ||
    !Array.isArray(db.accounts) ||
    !Array.isArray(db.links)
  )
    throw badDB()
  const ids = new Set<string>(),
    names = new Set<string>()
  for (const a of db.accounts) {
    if (
      !object(a) ||
      typeof a.id !== 'string' ||
      !/^[0-9a-f]{32}$/.test(a.id) ||
      typeof a.username !== 'string' ||
      !userPattern.test(a.username) ||
      (db.version === 3 &&
        (typeof a.displayName !== 'string' ||
          !namePattern.test(a.displayName) ||
          !validAvatar(a.avatar))) ||
      typeof a.salt !== 'string' ||
      !/^[0-9a-f]{32}$/.test(a.salt) ||
      typeof a.verifier !== 'string' ||
      !/^[0-9a-f]{64}$/.test(a.verifier) ||
      !object(a.stats) ||
      !statKeys.every((k) =>
        isInteger((a.stats as Record<string, unknown>)[k]),
      ) ||
      (db.version === 1
        ? !isInteger(a.credits, walletLimit)
        : !isInteger(a.silver, walletLimit) ||
          !isInteger(a.gold, walletLimit) ||
          !object(a.crates) ||
          !isInteger(a.crates.regular, walletLimit) ||
          !isInteger(a.crates.premium, walletLimit)) ||
      !Array.isArray(a.inventory) ||
      !a.inventory.every((id) => typeof id === 'string' && !!catalogItem(id)) ||
      !unique(a.inventory) ||
      (a.equipped !== null && !a.inventory.includes(a.equipped)) ||
      !Array.isArray(a.matches) ||
      !a.matches.every((m) => typeof m === 'string') ||
      ids.has(a.id) ||
      names.has(folded(a.username))
    )
      throw badDB()
    ids.add(a.id)
    names.add(folded(a.username))
  }
  for (const link of db.links) {
    if (
      !object(link) ||
      typeof link.from !== 'string' ||
      typeof link.to !== 'string' ||
      typeof link.accepted !== 'boolean' ||
      !ids.has(link.from) ||
      !ids.has(link.to) ||
      link.from === link.to
    )
      throw badDB()
  }
  // Migrate only the parsed copy, AFTER validating every profile and link.
  // The next successful write atomically commits the new schema (same storage
  // key). v2 was a demo granting gold; no legitimate purchased balance exists
  // yet. Preserve items and boxes already owned, but retire demo gold.
  if (db.version !== 3) {
    for (const a of db.accounts) {
      if (db.version === 1) {
        a.silver = a.credits
        a.crates = { regular: 0, premium: 0 }
        delete a.credits
      }
      a.gold = startingGold
      a.displayName = a.username
      a.avatar = 'default'
    }
    db.version = 3
  }
  return db as Database
}

function derive(password: string, salt: string, crypto: Crypto) {
  // Standard Web Crypto API, a fresh 128-bit salt per profile. No custom cipher.
  return crypto.subtle
    .importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
      'deriveBits',
    ])
    .then((key) =>
      crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          hash: 'SHA-256',
          salt: fromHex(salt),
          iterations: 600_000,
        },
        key,
        256,
      ),
    )
    .then((bits) => hex(new Uint8Array(bits)))
}

function snapshot(db: Database, a: Account): PlayerProfile {
  const usernames = new Map(db.accounts.map((u) => [u.id, u.username]))
  const friends: string[] = [],
    incoming: string[] = [],
    outgoing: string[] = []
  for (const link of db.links) {
    if (link.from !== a.id && link.to !== a.id) continue
    const sent = link.from === a.id,
      name = usernames.get(sent ? link.to : link.from)!
    ;(link.accepted ? friends : sent ? outgoing : incoming).push(name)
  }
  const sortNames = (names: string[]) =>
    names.sort((x, y) => x.localeCompare(y, 'ru'))
  return {
    username: a.username,
    displayName: a.displayName,
    avatar: a.avatar,
    stats: { ...a.stats, ...levelProgress(a.stats.xp) },
    silver: a.silver,
    gold: a.gold,
    crates: { ...a.crates },
    credits: a.silver,
    equipped: a.equipped,
    inventory: [...a.inventory],
    friends: sortNames(friends),
    incoming: sortNames(incoming),
    outgoing: sortNames(outgoing),
  }
}

export class ProfileStore {
  // Injected storage/crypto are for tests; production accesses browser storage
  // lazily so restricted storage never prevents the base game from launching.
  constructor(
    private local?: StorageLike,
    private tab?: StorageLike,
    private provider?: Crypto,
  ) {}

  private getStorage(session = false): StorageLike {
    try {
      const storage = session
        ? (this.tab ?? globalThis.sessionStorage)
        : (this.local ?? globalThis.localStorage)
      if (storage) return storage
    } catch {
      /* Optional APIs can throw SecurityError even on property access. */
    }
    throw storageError()
  }
  private read(key: string, session = false) {
    try {
      return this.getStorage(session).getItem(key)
    } catch {
      throw storageError()
    }
  }
  private write(key: string, value: string | null, session = false) {
    try {
      const store = this.getStorage(session)
      if (value === null) store.removeItem(key)
      else store.setItem(key, value)
    } catch {
      throw storageError()
    }
  }
  private crypto() {
    const crypto = this.provider ?? globalThis.crypto
    if (!crypto?.subtle)
      throw Error(
        'Для локального входа нужен браузер с Web Crypto на HTTPS или localhost.',
      )
    return crypto
  }
  private readDB() {
    return decode(this.read(dbKey))
  }
  private save(db: Database) {
    this.write(dbKey, JSON.stringify(db))
  }
  private active(db: Database) {
    const id = this.read(sessionKey, true)
    return db.accounts.find((a) => a.id === id)
  }
  current(): PlayerProfile | null {
    // A guest or unavailable storage must not make menus and matches unusable.
    try {
      const db = this.readDB(),
        a = this.active(db)
      return a ? snapshot(db, a) : null
    } catch {
      return null
    }
  }
  async register(username: string, password: string): Promise<PlayerProfile> {
    username = text(username)
    if (!userPattern.test(username))
      throw Error('Логин: от 3 до 20 букв, цифр или знаков _.')
    if (
      typeof password !== 'string' ||
      password.length < 8 ||
      password.length > 72
    )
      throw Error('Придумайте отдельный игровой пароль: от 8 до 72 символов.')
    const name = folded(username)
    const exists = (db: Database) =>
      db.accounts.some((a) => folded(a.username) === name)
    const taken = () => Error('Этот локальный логин уже занят.')
    if (exists(this.readDB())) throw taken()
    const crypto = this.crypto(),
      salt = hex(crypto.getRandomValues(new Uint8Array(16)))
    const verifier = await derive(password, salt, crypto)
    // Registration may have been submitted twice during the async verification.
    const db = this.readDB()
    if (exists(db)) throw taken()
    const a: Account = {
      id: hex(crypto.getRandomValues(new Uint8Array(16))),
      username,
      displayName: username,
      avatar: 'default',
      salt,
      verifier,
      silver: startingSilver,
      gold: startingGold,
      crates: { regular: 0, premium: 0 },
      stats: freshStats(),
      matches: [],
      inventory: [],
      equipped: null,
    }
    db.accounts.push(a)
    // Set the tab marker first: limited session storage must not produce an
    // account whose registration was reported as failed. If the persistent
    // write fails, put the previous session back; the old DB is unchanged.
    const previous = this.read(sessionKey, true)
    this.write(sessionKey, a.id, true)
    try {
      this.save(db)
    } catch (error) {
      this.write(sessionKey, previous, true)
      throw error
    }
    return snapshot(db, a)
  }
  async login(username: string, password: string): Promise<PlayerProfile> {
    if (
      typeof password !== 'string' ||
      password.length < 8 ||
      password.length > 72
    )
      throw wrongLogin()
    const db = this.readDB(),
      a = db.accounts.find((u) => folded(u.username) === folded(username))
    if (!a || (await derive(password, a.salt, this.crypto())) !== a.verifier)
      throw wrongLogin()
    // Retrieve current profile, not a stale pre-derivation snapshot.
    const fresh = this.readDB(),
      current = fresh.accounts.find((u) => u.id === a.id)
    if (!current || current.verifier !== a.verifier) throw wrongLogin()
    this.write(sessionKey, current.id, true)
    return snapshot(fresh, current)
  }
  logout(): void {
    this.write(sessionKey, null, true)
  }

  private change(fn: (db: Database, a: Account) => void | false) {
    const db = this.readDB(),
      a = this.active(db)
    if (!a) throw signedOut()
    if (fn(db, a) !== false) this.save(db)
    return snapshot(db, a)
  }
  updateIdentity(identity: {
    displayName: string
    avatar: string
  }): PlayerProfile {
    return this.change((_db, a) => {
      const displayName =
        typeof identity?.displayName === 'string'
          ? text(identity.displayName)
          : ''
      if (!namePattern.test(displayName))
        throw Error("Имя: от 2 до 24 букв, цифр, пробелов или знаков _ . - ' .")
      if (!validAvatar(identity?.avatar))
        throw Error(
          'Аватар: выберите эмблему или небольшое изображение PNG, JPEG, WebP.',
        )
      a.displayName = displayName
      a.avatar = identity.avatar
    })
  }
  private other(db: Database, a: Account, username: string) {
    const target = db.accounts.find(
      (u) => folded(u.username) === folded(username),
    )
    if (!target) throw Error('На этом устройстве нет профиля с таким логином.')
    if (target === a) throw Error('Нельзя выбрать свой профиль.')
    return target
  }
  /** Only accepted friends expose a limited, read-only local comparison card. */
  friendCard(
    username: string,
  ): Pick<
    PlayerProfile,
    'username' | 'displayName' | 'avatar' | 'stats' | 'equipped'
  > {
    const db = this.readDB(),
      a = this.active(db)
    if (!a) throw signedOut()
    const b = this.other(db, a, username)
    const connected = db.links.some(
      (link) =>
        link.accepted &&
        ((link.from === a.id && link.to === b.id) ||
          (link.from === b.id && link.to === a.id)),
    )
    if (!connected)
      throw Error('Карточка доступна только после принятия заявки в друзья.')
    return {
      username: b.username,
      displayName: b.displayName,
      avatar: b.avatar,
      stats: { ...b.stats, ...levelProgress(b.stats.xp) },
      equipped: b.equipped,
    }
  }
  requestFriend(username: string) {
    return this.change((db, a) => {
      const b = this.other(db, a, username)
      const found = db.links.find(
        (l) =>
          (l.from === a.id && l.to === b.id) ||
          (l.from === b.id && l.to === a.id),
      )
      if (found)
        throw Error(
          found.accepted
            ? 'Вы уже друзья.'
            : found.from === a.id
              ? 'Заявка уже отправлена.'
              : 'У вас уже есть входящая заявка. Примите её.',
        )
      db.links.push({ from: a.id, to: b.id, accepted: false })
    })
  }
  private connection(
    username: string,
    action: 'accept' | 'decline' | 'cancel' | 'remove',
  ) {
    return this.change((db, a) => {
      const b = this.other(db, a, username)
      const idx = db.links.findIndex((l) =>
        action === 'remove'
          ? l.accepted &&
            ((l.from === a.id && l.to === b.id) ||
              (l.from === b.id && l.to === a.id))
          : !l.accepted &&
            (action === 'cancel'
              ? l.from === a.id && l.to === b.id
              : l.from === b.id && l.to === a.id),
      )
      if (idx === -1)
        throw Error(
          action === 'remove' ? 'Профиля нет в друзьях.' : 'Заявка не найдена.',
        )
      if (action === 'accept') db.links[idx].accepted = true
      else db.links.splice(idx, 1)
    })
  }
  acceptFriend(name: string) {
    return this.connection(name, 'accept')
  }
  declineFriend(name: string) {
    return this.connection(name, 'decline')
  }
  cancelRequest(name: string) {
    return this.connection(name, 'cancel')
  }
  removeFriend(name: string) {
    return this.connection(name, 'remove')
  }

  buy(id: string) {
    return this.change((_db, a) => {
      const item = catalogItem(id)
      if (!item) throw Error('Предмет не найден.')
      if (a.inventory.includes(id))
        throw Error('Этот предмет уже есть в коллекции.')
      if (item.price > a.silver) throw Error('Не хватает серебра.')
      a.silver -= item.price
      a.inventory.push(id)
    })
  }
  sell(id: string) {
    return this.change((_db, a) => {
      const item = catalogItem(id),
        idx = a.inventory.indexOf(id)
      if (!item || idx < 0) throw Error('Этого предмета нет в коллекции.')
      a.inventory.splice(idx, 1)
      if (a.equipped === id) a.equipped = null
      a.silver = Math.min(walletLimit, a.silver + item.sellPrice)
    })
  }
  buyCrate(kind: CrateKind): PlayerProfile {
    return this.change((_db, a) => {
      if (kind !== 'regular' && kind !== 'premium')
        throw Error('Ящик не найден.')
      const box = CRATES[kind]
      const remaining = box.items.filter(
        (id) => !a.inventory.includes(id),
      ).length
      if (!remaining)
        throw Error('Все предметы этого ящика уже есть в коллекции.')
      if (a.crates[kind] >= remaining)
        throw Error('Ящиков уже достаточно для всех недостающих предметов.')
      if (box.cost > a[box.currency])
        throw Error(
          box.currency === 'silver'
            ? 'Не хватает серебра.'
            : 'Не хватает золота.',
        )
      if (a.crates[kind] >= walletLimit)
        throw Error('Хранилище ящиков заполнено.')
      a[box.currency] -= box.cost
      a.crates[kind]++
    })
  }
  openCrate(kind: CrateKind, itemId: string): PlayerProfile {
    return this.change((_db, a) => {
      if (kind !== 'regular' && kind !== 'premium')
        throw Error('Ящик не найден.')
      if (a.crates[kind] === 0) throw Error('У вас нет такого ящика.')
      if (!CRATES[kind].items.includes(itemId))
        throw Error('В этом ящике нет такого предмета.')
      if (a.inventory.includes(itemId))
        throw Error('Этот предмет уже есть в коллекции.')
      a.crates[kind]--
      a.inventory.push(itemId)
    })
  }
  equip(id: string | null) {
    return this.change((_db, a) => {
      if (id !== null && !a.inventory.includes(id))
        throw Error('Сначала получите этот предмет.')
      a.equipped = id
    })
  }

  recordMatch(result: MatchResult): PlayerProfile | null {
    if (!this.read(sessionKey, true)) return null
    const { matchId, mode, kills, deaths, seconds } = result
    if (
      typeof matchId !== 'string' ||
      !matchId.trim() ||
      matchId.length > 128 ||
      !['match', 'tdm'].includes(mode) ||
      !['win', 'draw', 'loss'].includes(result.result) ||
      !isInteger(kills, 100000) ||
      !isInteger(deaths, 100000) ||
      !Number.isFinite(seconds) ||
      seconds < 0 ||
      seconds > 86_400
    )
      throw Error('Неверные данные завершённого матча.')
    return this.change((_db, a) => {
      if (a.matches.includes(matchId)) return false
      if (a.stats.matches >= max)
        throw Error('Достигнут предел счётчика матчей.')
      a.matches.push(matchId)
      const win = result.result === 'win',
        draw = result.result === 'draw'
      a.stats.matches++
      const award = matchReward(result, a.stats.matches, a.stats.xp)
      a.stats.wins = Math.min(max, a.stats.wins + Number(win))
      a.stats.draws = Math.min(max, a.stats.draws + Number(draw))
      a.stats.kills = Math.min(max, a.stats.kills + kills)
      a.stats.deaths = Math.min(max, a.stats.deaths + deaths)
      a.stats.seconds = Math.min(max, a.stats.seconds + Math.round(seconds))
      a.stats.xp += award.xp
      a.silver = Math.min(walletLimit, a.silver + award.silver)
      a.crates.regular = Math.min(
        walletLimit,
        a.crates.regular + award.regularCrates,
      )
    })
  }
}
export const profiles = new ProfileStore()
