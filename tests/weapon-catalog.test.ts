import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Arsenal, step } from '../src/simulation'
import { requestWeaponAction } from '../src/weapon-action'
import {
  DEFAULT_LOADOUT,
  WEAPONS,
  WEAPON_CATEGORY_LABELS,
  weaponAllowed,
  weaponById,
  weaponForTeamKnife,
} from '../src/weapon-catalog'
const fresh = () => {
  const a = new Arsenal()
  a.action = ''
  return a
}
test('stable catalog IDs, valid shared UI categories, affordable options and team restrictions', () => {
  const ids =
    'ak47 usp knife-ct knife-t deagle p250 dualies revolver famas m4 m4a1 m16 akr12 galil awp scout g3sg1 sawedoff nova xm1014 spas m249 mp5 mp7 p90 mac10 ump45'.split(
      ' ',
    )
  assert.deepEqual(new Set(WEAPONS.map((x) => x.id)), new Set(ids))
  assert.equal(WEAPONS.length, ids.length)
  assert.deepEqual(
    DEFAULT_LOADOUT.map((x) => x.slot),
    [0, 1, 2],
  )
  for (const g of WEAPONS) {
    assert.equal(weaponById(g.id), g)
    assert.ok(WEAPON_CATEGORY_LABELS[g.category])
    assert.equal(g.id, g.visual)
    assert.ok(Number.isInteger(g.price) && g.price >= 0 && g.price <= 5000)
    assert.ok(g.interval > 0 && g.reach > 0 && g.pellets >= 1)
    assert.equal(g.slot === 2, g.price === 0)
    assert.equal(g.slot === 2, g.mode === 'melee')
    assert.ok(
      g.slot === 2 ||
        (g.capacity > 0 && g.reserve >= g.capacity && g.reload > 0),
    )
    assert.equal(weaponAllowed(g, 0), g.team === 'both' || g.team === 'ct')
    assert.equal(weaponAllowed(g, 1), g.team === 'both' || g.team === 't')
  }
  assert.equal(weaponById('unknown'), undefined)
  const shotguns = WEAPONS.filter((g) => g.category === 'shotguns')
  assert.deepEqual(
    shotguns.map((g) => g.id),
    ['sawedoff', 'nova', 'xm1014', 'spas'],
  )
  for (let i = 1; i < shotguns.length; i++)
    assert.ok(shotguns[i].price > shotguns[i - 1].price)
  assert.ok(weaponById('scout')!.price < weaponById('awp')!.price)
  assert.equal(weaponById('g3sg1')!.mode, 'auto')
  for (const team of [0, 1] as const) {
    assert.ok(
      WEAPONS.some(
        (g) =>
          g.category === 'rifles' && weaponAllowed(g, team) && g.price <= 1200,
      ),
    )
    assert.ok(
      WEAPONS.some(
        (g) =>
          g.category === 'pistols' && weaponAllowed(g, team) && g.price <= 300,
      ),
    )
  }
})
test('every equipment item activates its three-slot position, fires, inspects, and reloads with correct reserve', () => {
  for (const g of WEAPONS) {
    const w = fresh()
    assert.ok(w.equipWeapon(g.id, g.team === 't' ? 1 : 0))
    assert.equal(w.slot, g.slot)
    assert.equal(w.gun, g)
    assert.equal(w.fire(), undefined)
    w.tick(w.duration, () => {})
    const s = w.fire()
    assert.ok(s, g.id)
    assert.equal(s.damage, g.damage)
    assert.equal(s.reach, g.reach)
    assert.equal(s.pellets, g.pellets)
    assert.equal(s.pelletSpread, g.pelletSpread)
    assert.equal(w.mag.ammo, g.capacity - Number(g.slot !== 2))
    w.tick(Math.max(g.interval, w.duration), () => {})
    if (g.slot !== 2) {
      requestWeaponAction(w)
      assert.equal(w.action, 'reload', g.id)
      w.tick(g.reload, () => {})
      assert.equal(w.mag.ammo, g.capacity)
      assert.equal(w.mag.reserve, g.reserve - 1)
    }
    requestWeaponAction(w)
    assert.equal(w.action, 'inspect')
    assert.equal(w.duration, g.inspect)
  }
})
test('loadout rejects invalid team/ID and keeps independent slot ammo / cancelled reload', () => {
  const w = fresh()
  assert.equal(w.equipWeapon('m4', 1), false)
  assert.equal(w.equipWeapon('galil', 0), false)
  assert.equal(w.equipWeapon('nonexistent', 0), false)
  assert.equal(w.action, '')
  assert.ok(w.equipWeapon('famas', 0))
  w.tick(1, () => {})
  assert.ok(w.fire())
  w.reload()
  assert.equal(w.action, 'reload')
  assert.ok(w.equipWeapon('p250', 0))
  w.tick(4, () => {})
  assert.equal(w.mags[0].ammo, weaponById('famas')!.capacity - 1)
  const old = w.gun
  for (const invalid of [-1, 3, 7, NaN, 0.5]) {
    w.switchTo(invalid)
    assert.equal(w.gun, old)
  }
  w.switchTo(0)
  assert.equal(w.gun.id, 'famas')
  w.setTeamKnife(1)
  assert.equal(w.gun.id, 'famas')
  assert.equal(w.loadout[2], weaponForTeamKnife(1))
  w.switchTo(2)
  assert.equal(w.gun.id, 'knife-t')
  w.setTeamKnife(0)
  assert.equal(w.gun.id, 'knife-ct')
  assert.equal(w.mags[0].ammo, weaponById('famas')!.capacity - 1)
})
test('dual pistols alternate hand; shotguns emit bounded scatter but consume one shell; scoped auto repeats', () => {
  const w = fresh()
  w.equipWeapon('dualies', 1)
  w.tick(1, () => {})
  const hands = []
  for (let i = 0; i < 4; i++) {
    assert.ok(w.fire())
    hands.push(w.lastHand)
    w.tick(w.gun.interval, () => {})
  }
  assert.deepEqual(hands, ['right', 'left', 'right', 'left'])
  w.equipWeapon('spas', 0)
  w.tick(1, () => {})
  const prior = w.mag.ammo
  const shot = w.fire()!
  assert.equal(shot.pellets, 7)
  assert.ok(shot.pelletSpread > 0)
  assert.equal(w.mag.ammo, prior - 1)
  w.equipWeapon('g3sg1', 0)
  w.tick(1, () => {})
  assert.equal(w.gun.scoped, true)
  const used = w.mag.ammo
  for (let i = 0; i < 60; i++) {
    w.fire()
    w.tick(step, () => {})
  }
  assert.ok(used - w.mag.ammo >= 3)
  w.equipWeapon('m4', 0)
  w.tick(1, () => {})
  assert.equal(
    w.fire(true)!.damage,
    w.gun.damage,
    'heavy modifier restricted to knives',
  )
})
