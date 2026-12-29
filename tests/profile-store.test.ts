import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CATALOG,
  CRATES,
  ProfileStore,
  matchReward,
  levelProgress,
  type MatchResult,
  type CrateKind,
} from '../src/profile-store'

class MemoryStorage {
  data = new Map<string, string>()
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.data.set(key, value)
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
}
const pass = 'qa-local-demo-password'
const credential = () => {
  const local = new MemoryStorage(),
    session = new MemoryStorage()
  return { local, session, store: new ProfileStore(local, session) }
}
const game: MatchResult = {
  matchId: 'm-test-1',
  mode: 'tdm',
  result: 'win',
  kills: 12,
  deaths: 5,
  seconds: 123.45,
}

test('local registration validates normalized unique names; passwords are salted and sessions require login', async () => {
  const { local, session, store } = credential()
  assert.equal(store.current(), null)
  assert.equal(store.recordMatch(game), null)
  await assert.rejects(() => store.register('no', pass), /Логин/)
  await assert.rejects(() => store.register('Игрок', 'short'), /пароль/)
  await assert.rejects(() => store.register('<img>', pass), /Логин/)
  const [a, b] = await Promise.allSettled([
    store.register('Альфа', pass),
    store.register('АЛЬФА', pass),
  ])
  assert.equal([a, b].filter((r) => r.status === 'fulfilled').length, 1)
  await assert.rejects(() => store.register(' альфа ', pass), /занят/)
  assert.equal(store.current()!.credits, 100)
  store.logout()
  assert.equal(store.current(), null)
  await assert.rejects(
    () => store.login('Альфа', 'incorrect-password'),
    /логин или пароль/,
  )
  assert.equal(store.current(), null)
  const one = await store.login(' альфа ', pass)
  assert.deepEqual(new ProfileStore(local, session).current(), one)
  assert.equal(new ProfileStore(local, new MemoryStorage()).current(), null)
  await store.register('Beta_2', pass)
  const records = [...local.data.values()]
  assert.ok(!records.join('').includes(pass))
  const accounts = JSON.parse(records[0]).accounts
  assert.notEqual(accounts[0].salt, accounts[1].salt)
  assert.notEqual(accounts[0].verifier, accounts[1].verifier)
  assert.ok(
    accounts.every((a: { verifier: string }) =>
      /^[a-f0-9]{64}$/.test(a.verifier),
    ),
  )
  assert.ok(!('verifier' in one) && !('salt' in one))
})

test('friend requests are directed, require another local profile and update both sides', async () => {
  const { local, store: a } = credential()
  const b = new ProfileStore(local, new MemoryStorage())
  await a.register('Альфа', pass)
  await b.register('Bravo', pass)
  assert.throws(() => a.requestFriend('альфа'), /свой/)
  assert.throws(() => a.requestFriend('Из_сети'), /нет профиля/)
  assert.deepEqual(a.requestFriend('BRAVO').outgoing, ['Bravo'])
  assert.deepEqual(b.current()!.incoming, ['Альфа'])
  assert.throws(() => b.friendCard('Альфа'), /после принятия/)
  assert.throws(() => a.acceptFriend('Bravo'), /не найдена/)
  assert.throws(() => b.requestFriend('альфа'), /входящая/)
  assert.throws(() => a.requestFriend('BRAVO'), /уже/)
  b.declineFriend('Альфа')
  assert.deepEqual(a.current()!.outgoing, [])
  b.requestFriend('Альфа')
  b.cancelRequest('Альфа')
  assert.deepEqual(a.current()!.incoming, [])
  a.requestFriend('bravo')
  assert.deepEqual(b.acceptFriend('альфа').friends, ['Альфа'])
  assert.deepEqual(a.current()!.friends, ['Bravo'])
  const friend = a.friendCard('bravo')
  assert.deepEqual(Object.keys(friend).sort(), [
    'avatar',
    'displayName',
    'equipped',
    'stats',
    'username',
  ])
  assert.deepEqual(friend.stats, b.current()!.stats)
  assert.deepEqual(a.current()!.outgoing, [])
  assert.throws(() => b.requestFriend('Альфа'), /уже друзья/)
  a.removeFriend('BRAVO')
  assert.deepEqual(b.current()!.friends, [])
  assert.throws(() => b.friendCard('Альфа'), /после принятия/)
  a.logout()
  assert.throws(() => a.requestFriend('Bravo'), /войдите/)
})

test('completed match awards persist exactly once; market inventory is per-profile, equip and resale are consistent', async () => {
  const { local, session, store } = credential()
  const before = await store.register('Rookie', pass)
  const cheap = CATALOG.find((x) => x.price <= before.credits)!
  const rare = CATALOG.find((x) => x.price > before.credits)!
  assert.throws(() => store.buy(rare.id), /Не хватает/)
  assert.throws(() => store.equip(cheap.id), /Сначала/)
  assert.throws(() => store.buy('missing'), /не найден/)
  assert.equal(store.buy(cheap.id).credits, before.credits - cheap.price)
  assert.throws(() => store.buy(cheap.id), /уже/)
  assert.equal(store.equip(cheap.id).equipped, cheap.id)
  assert.equal(store.equip(null).equipped, null)
  store.equip(cheap.id)
  const earned = store.recordMatch(game)!
  assert.equal(earned.stats.matches, 1)
  assert.equal(earned.stats.wins, 1)
  assert.equal(earned.stats.kills, 12)
  assert.equal(earned.stats.deaths, 5)
  assert.equal(earned.stats.seconds, 123)
  assert.ok(
    earned.stats.xp > 0 && earned.credits > before.credits - cheap.price,
  )
  assert.deepEqual(new ProfileStore(local, session).recordMatch(game), earned)
  assert.throws(
    () => store.recordMatch({ ...game, matchId: 'bad', kills: -1 }),
    /Неверные данные/,
  )
  assert.deepEqual(store.current(), earned)
  const after = store.sell(cheap.id)
  assert.equal(after.equipped, null)
  assert.deepEqual(after.inventory, [])
  assert.equal(after.credits, earned.credits + cheap.sellPrice)
  assert.throws(() => store.sell(cheap.id), /нет/)
  assert.deepEqual(store.current(), after)
  const other = await store.register('Other', pass)
  assert.equal(other.stats.matches, 0)
  assert.equal(other.credits, before.credits)
  assert.deepEqual((await store.login('Rookie', pass)).stats, after.stats)
})

test('blocked storage stays guest and a corrupted database is not overwritten', async () => {
  const broken = {
    getItem() {
      throw Error('blocked')
    },
    setItem() {
      throw Error('blocked')
    },
    removeItem() {
      throw Error('blocked')
    },
  }
  const store = new ProfileStore(broken, broken)
  assert.equal(store.current(), null)
  await assert.rejects(() => store.register('Test', pass), /Хранилище/)
  const c = credential()
  await c.store.register('Test', pass)
  const key = [...c.local.data.keys()][0]
  c.local.setItem(key, '{"version":99}')
  assert.equal(c.store.current(), null)
  await assert.rejects(() => c.store.register('Next', pass), /повреждены/)
  assert.equal(c.local.getItem(key), '{"version":99}')
})

test('failed registration writes preserve the existing profile and current session', async () => {
  class CanFail extends MemoryStorage {
    fail = false
    override setItem(key: string, value: string) {
      if (this.fail)
        throw new DOMException('storage full', 'QuotaExceededError')
      super.setItem(key, value)
    }
  }
  const local = new CanFail(),
    tab = new CanFail(),
    store = new ProfileStore(local, tab)
  const first = await store.register('Original', pass)
  const saved = [...local.data.values()]
  tab.fail = true
  await assert.rejects(() => store.register('NewName', pass), /Хранилище/)
  assert.deepEqual([...local.data.values()], saved)
  tab.fail = false
  local.fail = true
  await assert.rejects(() => store.register('NewName', pass), /Хранилище/)
  assert.deepEqual(store.current(), first)
  assert.deepEqual([...local.data.values()], saved)
  local.fail = false
  assert.equal((await store.register('NewName', pass)).username, 'NewName')
})

test('legacy credits migrate one-for-one without losing matches, collection, equipment, friends or login', async () => {
  const { local, session, store } = credential()
  await store.register('Legacy', pass)
  for (let i = 0; i < 4; i++)
    store.recordMatch({ ...game, matchId: 'old-' + i })
  store.buy('oasis')
  store.equip('oasis')
  const other = new ProfileStore(local, new MemoryStorage())
  await other.register('LegacyTwo', pass)
  store.requestFriend('LegacyTwo')
  other.acceptFriend('Legacy')
  const key = [...local.data.keys()][0]
  const db = JSON.parse(local.getItem(key)!)
  // Shape actually written by 0.5.0, not a v2 record missing fields.
  db.version = 1
  for (const [i, a] of db.accounts.entries()) {
    a.credits = i === 0 ? 307 : 0
    delete a.silver
    delete a.gold
    delete a.crates
    delete a.displayName
    delete a.avatar
  }
  const legacyRaw = JSON.stringify(db)
  local.setItem(key, legacyRaw)
  const reopened = new ProfileStore(local, session)
  const migrated = reopened.current()!
  assert.equal(migrated.credits, 307)
  assert.equal(migrated.silver, 307)
  assert.equal(migrated.gold, 0)
  assert.equal(migrated.displayName, 'Legacy')
  assert.equal(migrated.avatar, 'default')
  assert.deepEqual(migrated.crates, { regular: 0, premium: 0 })
  assert.deepEqual(migrated.friends, ['LegacyTwo'])
  assert.deepEqual(migrated.inventory, ['oasis'])
  assert.equal(migrated.equipped, 'oasis')
  assert.equal(migrated.stats.matches, 4)
  assert.deepEqual(
    reopened.recordMatch({ ...game, matchId: 'old-0' }),
    migrated,
  )
  assert.equal(
    local.getItem(key),
    legacyRaw,
    'reading or replaying does not rewrite a legacy save',
  )
  assert.equal(other.current()!.silver, 0)
  assert.equal(other.current()!.gold, 0)
  assert.throws(() => reopened.buyCrate('premium'), /золота/)
  const purchased = reopened.buyCrate('regular')
  assert.equal(purchased.gold, 0)
  assert.equal(purchased.silver, 207)
  assert.equal(
    new ProfileStore(local, session).current()!.gold,
    0,
    'gold stays zero',
  )
  assert.equal(JSON.parse(local.getItem(key)!).version, 3)
  assert.deepEqual(await reopened.login('Legacy', pass), purchased)
  const next = reopened.recordMatch({ ...game, matchId: 'new-5' })!
  assert.equal(next.stats.matches, 5)
  assert.equal(next.crates.regular, 2)
  assert.deepEqual(other.current()!.crates, { regular: 0, premium: 0 })
})

test('tier price, guaranteed choice, currency separation and inventory survive reloads', async () => {
  const { local, session, store } = credential()
  const welcome = await store.register('Locker', pass)
  assert.deepEqual(
    [welcome.silver, welcome.gold, welcome.credits],
    [100, 0, 100],
  )
  assert.equal(CRATES.regular.cost, 100)
  assert.equal(CRATES.premium.cost, 100)
  for (const box of Object.values(CRATES))
    assert.ok(box.items.every((id) => CATALOG.some((item) => item.id === id)))
  // The actual new account has no paid currency. Only a test fixture
  // populated with an existing positive v3 balance exercises the future
  // premium checkout path; there is no production mint/top-up operation.
  assert.throws(() => store.buyCrate('premium'), /золота/)
  const key = [...local.data.keys()][0]
  const db = JSON.parse(local.getItem(key)!)
  db.accounts[0].gold = 100
  local.setItem(key, JSON.stringify(db))
  const bought = store.buyCrate('premium')
  assert.deepEqual(
    [bought.gold, bought.silver, bought.crates.premium],
    [0, 100, 1],
  )
  assert.throws(() => store.buyCrate('premium'), /золота/)
  assert.throws(
    () => store.openCrate('premium', 'oasis'),
    /нет такого предмета/,
  )
  assert.throws(() => store.openCrate('regular', 'oasis'), /нет такого ящика/)
  assert.throws(() => store.buyCrate('toString' as CrateKind), /не найден/)
  assert.deepEqual(store.current(), bought)
  const opened = new ProfileStore(local, session).openCrate('premium', 'zenith')
  assert.deepEqual(opened.inventory, ['zenith'])
  assert.deepEqual(opened.crates, { regular: 0, premium: 0 })
  assert.deepEqual([opened.gold, opened.silver], [0, 100])
  assert.throws(() => store.openCrate('premium', 'ember'), /нет такого ящика/)
  store.buyCrate('regular')
  assert.throws(() => store.buyCrate('regular'), /серебра/)
  store.recordMatch(game)
  store.recordMatch({ ...game, matchId: 'second' })
  const two = store.buyCrate('regular')
  assert.deepEqual([two.silver, two.gold, two.crates.regular], [48, 0, 2])
  assert.throws(() => store.buyCrate('regular'), /серебра/)
  const got = store.openCrate('regular', 'sirocco')
  assert.throws(() => store.openCrate('regular', 'sirocco'), /уже/)
  assert.deepEqual(
    store.current(),
    got,
    'a duplicate choice cannot consume the spare box',
  )
  const more = store.openCrate('regular', 'oasis')
  assert.equal(more.crates.regular, 0)
  assert.deepEqual(more.inventory, ['zenith', 'sirocco', 'oasis'])
  assert.equal(store.equip('sirocco').equipped, 'sirocco')
  const sale = store.sell('sirocco')
  assert.equal(sale.equipped, null)
  assert.deepEqual([sale.credits, sale.silver, sale.gold], [88, 88, 0])
  assert.deepEqual(new ProfileStore(local, session).current(), sale)
})

test('matches grant correct currencies and one regular crate on each fifth distinct match, including after reload', async () => {
  const { local, session, store } = credential()
  assert.equal(store.recordMatch(game), null)
  await store.register('Marathon', pass)
  assert.deepEqual(matchReward({ result: 'loss', kills: 0 }, 1), {
    silver: 25,
    gold: 0,
    xp: 60,
    regularCrates: 0,
  })
  assert.deepEqual(matchReward({ result: 'draw', kills: 4 }, 4), {
    silver: 43,
    gold: 0,
    xp: 105,
    regularCrates: 0,
  })
  assert.deepEqual(matchReward({ result: 'win', kills: 999 }, 5), {
    silver: 90,
    gold: 0,
    xp: 210,
    regularCrates: 1,
  })
  assert.throws(
    () =>
      store.recordMatch({ ...game, mode: 'training' as MatchResult['mode'] }),
    /Неверные данные/,
  )
  let silver = 100,
    xp = 0
  for (let n = 1; n <= 10; n++) {
    const s = new ProfileStore(local, session)
    const result = (['loss', 'draw', 'win'] as const)[(n - 1) % 3]
    const match: MatchResult = {
      ...game,
      mode: n % 2 ? 'tdm' : 'match',
      result,
      kills: 40,
      matchId: 'full-' + n,
    }
    silver += { loss: 25, draw: 35, win: 50 }[result] + 40
    xp += { loss: 160, draw: 185, win: 210 }[result]
    const won = s.recordMatch(match)!
    assert.deepEqual(
      [won.silver, won.credits, won.gold, won.stats.matches],
      [silver, silver, 0, n],
    )
    assert.equal(won.stats.xp, xp)
    assert.deepEqual(won.crates, {
      regular: Math.floor(n / 5) + Number(xp >= 1600),
      premium: 0,
    })
    assert.deepEqual(s.recordMatch(match), won)
  }
  const after = store.current()
  store.logout()
  assert.throws(() => store.buyCrate('regular'), /войдите/)
  assert.throws(() => store.openCrate('regular', 'oasis'), /войдите/)
  assert.equal(store.recordMatch({ ...game, matchId: 'guest' }), null)
  assert.deepEqual(await store.login('Marathon', pass), after)
})

test('all-owned tier cannot be purchased or opened; milestone boxes remain available for later', async () => {
  const { store } = credential()
  await store.register('Collector', pass)
  for (let i = 1; i <= 6; i++) store.recordMatch({ ...game, matchId: 'm' + i })
  for (const id of CRATES.regular.items.slice(0, -1)) store.buy(id)
  const before = store.current()!
  assert.ok(before.silver >= 100)
  assert.equal(before.crates.regular, 1)
  assert.throws(() => store.buyCrate('regular'), /достаточно/)
  assert.deepEqual(store.current(), before)
  store.buy(CRATES.regular.items.at(-1)!)
  const owned = store.current()!
  assert.equal(owned.crates.regular, 1)
  assert.ok(owned.silver >= 100)
  assert.throws(() => store.buyCrate('regular'), /уже/)
  assert.throws(() => store.openCrate('regular', 'oasis'), /уже/)
  assert.deepEqual(store.current(), owned)
  store.sell('oasis')
  assert.equal(store.openCrate('regular', 'oasis').crates.regular, 0)
})

test('write failure cannot partially charge currency, consume a box or lose a match award; malformed v3 is never re-seeded', async () => {
  const { local, store } = credential()
  const start = await store.register('Atomic', pass)
  const set = local.setItem.bind(local)
  const blockWrite = () => {
    local.setItem = () => {
      throw Error('quota')
    }
  }
  blockWrite()
  assert.throws(() => store.buyCrate('regular'), /Хранилище/)
  assert.deepEqual(store.current(), start)
  local.setItem = set
  const bought = store.buyCrate('regular')
  blockWrite()
  assert.throws(() => store.openCrate('regular', 'oasis'), /Хранилище/)
  assert.throws(() => store.recordMatch(game), /Хранилище/)
  assert.deepEqual(store.current(), bought)
  local.setItem = set
  assert.deepEqual(store.openCrate('regular', 'oasis').inventory, ['oasis'])
  assert.equal(store.recordMatch(game)!.stats.matches, 1)
  const key = [...local.data.keys()][0]
  const db = JSON.parse(local.getItem(key)!)
  delete db.accounts[0].gold
  const bad = JSON.stringify(db)
  local.setItem(key, bad)
  assert.equal(store.current(), null)
  assert.throws(() => store.buyCrate('regular'), /повреждены/)
  assert.equal(local.getItem(key), bad)
})

test('v2 demo gold is retired without removing already owned premium items or boxes or awarding past milestones', async () => {
  const { local, session, store } = credential()
  await store.register('LegacyPaidDemo', pass)
  const key = [...local.data.keys()][0]
  const db = JSON.parse(local.getItem(key)!)
  db.version = 2
  const a = db.accounts[0]
  delete a.displayName
  delete a.avatar
  a.silver = 876
  a.gold = 451 // Prior unlaunched demo balance, NOT a paid balance.
  a.crates = { regular: 2, premium: 1 }
  a.inventory = ['ember']
  a.equipped = 'ember'
  a.stats.xp = 50 * 12 * 16 // level 13
  a.stats.matches = 12
  const old = JSON.stringify(db)
  local.setItem(key, old)
  const current = store.current()!
  assert.equal(current.gold, 0)
  assert.equal(current.stats.level, 13)
  assert.equal(current.stats.levelXp, 0)
  assert.equal(current.silver, 876)
  assert.deepEqual(current.crates, { regular: 2, premium: 1 })
  assert.deepEqual(current.inventory, ['ember'])
  assert.equal(current.equipped, 'ember')
  assert.equal(local.getItem(key), old)
  assert.throws(() => store.buyCrate('premium'), /золота/)
  const opened = store.openCrate('premium', 'mirage')
  assert.deepEqual(opened.inventory, ['ember', 'mirage'])
  assert.equal(opened.gold, 0)
  assert.deepEqual(opened.crates, { regular: 2, premium: 0 })
  assert.equal(JSON.parse(local.getItem(key)!).version, 3)
  assert.deepEqual(new ProfileStore(local, session).current(), opened)
})

test('identity update keeps the immutable login, existing links and independent profiles', async () => {
  const { local, session, store } = credential()
  const start = await store.register('Original', pass)
  assert.equal(start.displayName, 'Original')
  assert.equal(start.avatar, 'default')
  const b = new ProfileStore(local, new MemoryStorage())
  await b.register('Other_One', pass)
  b.requestFriend('Original')
  const updated = store.updateIdentity({
    displayName: '  Новое имя  ',
    avatar: 'oasis',
  })
  assert.equal(updated.username, start.username)
  assert.equal(updated.displayName, 'Новое имя')
  assert.equal(updated.avatar, 'oasis')
  store.acceptFriend('Other_One')
  assert.deepEqual(b.current()!.friends, ['Original'])
  const card = b.friendCard('Original')
  assert.deepEqual([card.displayName, card.avatar], ['Новое имя', 'oasis'])
  assert.deepEqual(new ProfileStore(local, session).current(), store.current())
  for (const name of [
    'x',
    'x'.repeat(25),
    '<script>',
    'x\u202eabc',
    'Hi\nbye',
    'x🧪',
  ]) {
    const before = store.current()
    assert.throws(
      () => store.updateIdentity({ displayName: name, avatar: 'default' }),
      /Имя/,
    )
    assert.deepEqual(store.current(), before)
  }
  store.logout()
  assert.throws(
    () => store.updateIdentity({ displayName: 'Fine', avatar: 'default' }),
    /войдите/,
  )
  await assert.rejects(() => store.login('Новое имя', pass), /Неверный/)
  assert.equal((await store.login('Original', pass)).displayName, 'Новое имя')
  assert.equal(b.current()!.displayName, 'Other_One')
})

test('avatar validation rejects external URLs, SVG, oversized data, MIME spoofing and unsafe dimensions atomically', async () => {
  const { local, session, store } = credential()
  await store.register('Avatar', pass)
  // Small valid PNG, JPEG and WebP fixtures generated from a colored pixel tile.
  const image =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGOUDpjGwMDAxMDAwMDAAAALuwEFHTA9mAAAAABJRU5ErkJggg=='
  for (const avatar of [
    'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDh6KKK+nPDP//Z',
    'data:image/webp;base64,UklGRjgAAABXRUJQVlA4ICwAAADQAQCdASoCAAIAAUAmJaACdLoB+AADsAD+9IiH/maMJSR5Af/FnIxHZeAAAA==',
  ]) {
    assert.equal(
      store.updateIdentity({ displayName: 'Picture', avatar }).avatar,
      avatar,
    )
  }
  const updated = store.updateIdentity({
    displayName: 'Picture',
    avatar: image,
  })
  assert.equal(updated.avatar, image)
  assert.equal(new ProfileStore(local, session).current()!.avatar, image)
  const largeDimensions = Buffer.from(image.split(',')[1], 'base64')
  largeDimensions.writeUInt32BE(513, 16)
  for (const avatar of [
    'https://example.test/avatar.jpg',
    'data:image/svg+xml;base64,PHN2Zy8+',
    'data:text/html;base64,PHNjcmlwdD4=',
    'data:image/png;base64,invalid!!!',
    'data:image/png;base64,' + 'A'.repeat(90000),
    image.replace('image/png', 'image/jpeg'),
    'data:image/png;base64,' + largeDimensions.toString('base64'),
    'constructor',
  ]) {
    assert.throws(
      () => store.updateIdentity({ displayName: 'Changed', avatar }),
      /Аватар/,
    )
    assert.deepEqual(store.current(), updated)
  }
  const old = local.setItem
  local.setItem = () => {
    throw Error('quota')
  }
  assert.throws(
    () => store.updateIdentity({ displayName: 'Changed', avatar: 'default' }),
    /Хранилище/,
  )
  assert.deepEqual(store.current(), updated)
  local.setItem = old
  assert.equal(
    store.updateIdentity({ displayName: 'Picture', avatar: 'default' }).avatar,
    'default',
  )
})

test('progression follows increasing requirements and precise 300+ rewards with no huge loops', async () => {
  const req = (level: number) => 50 * (level - 1) * (level + 3)
  assert.deepEqual(levelProgress(0), { level: 1, levelXp: 0, nextLevelXp: 250 })
  assert.deepEqual(levelProgress(249), {
    level: 1,
    levelXp: 249,
    nextLevelXp: 250,
  })
  assert.deepEqual(levelProgress(250), {
    level: 2,
    levelXp: 0,
    nextLevelXp: 350,
  })
  assert.deepEqual(levelProgress(599), {
    level: 2,
    levelXp: 349,
    nextLevelXp: 350,
  })
  assert.deepEqual(levelProgress(600), {
    level: 3,
    levelXp: 0,
    nextLevelXp: 450,
  })
  for (const level of [5, 10, 299, 300, 301, 302, 1000000, 10000000]) {
    const xp = req(level)
    assert.equal(levelProgress(xp).level, level)
    assert.equal(levelProgress(xp - 1).level, level - 1)
    assert.equal(levelProgress(xp).levelXp, 0)
  }
  const max = Number.MAX_SAFE_INTEGER
  const huge = levelProgress(max)
  assert.equal(huge.levelXp, max - req(huge.level))
  assert.ok(huge.levelXp < huge.nextLevelXp)
  assert.equal(matchReward(game, 5, req(5) - 1).regularCrates, 2)
  assert.equal(matchReward(game, 6, req(5)).regularCrates, 0)
  assert.equal(matchReward(game, 1, req(300) - 1).regularCrates, 1)
  assert.equal(matchReward(game, 1, req(301) - 1).regularCrates, 3)
  assert.equal(matchReward(game, 5, req(302) - 1).regularCrates, 4)
  assert.equal(matchReward(game, 1, max - 10).xp, 10)
  const { local, session, store } = credential()
  await store.register('Legend', pass)
  const key = [...local.data.keys()][0]
  const db = JSON.parse(local.getItem(key)!)
  db.accounts[0].stats.xp = req(301) - 1
  local.setItem(key, JSON.stringify(db))
  assert.equal(store.current()!.stats.level, 300)
  assert.equal(store.current()!.crates.regular, 0)
  const won = store.recordMatch(game)!
  assert.equal(won.stats.level, 301)
  assert.equal(won.stats.levelXp, 169)
  assert.equal(won.crates.regular, 3)
  assert.equal(won.gold, 0)
  assert.deepEqual(new ProfileStore(local, session).recordMatch(game), won)
})
