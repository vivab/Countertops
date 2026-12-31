import test from 'node:test'
import assert from 'node:assert/strict'
import { WEAPONS, weaponById } from '../src/weapon-catalog'
import { shotKey, shotDuration, fillShot } from '../src/shot-sound'
import { Arsenal, step } from '../src/simulation'

test('all 25 sounds have distinct bounded transients at both mobile sample rates', () => {
  const keys = WEAPONS.filter((g) => g.slot !== 2).map((g) => shotKey(g, false))
  assert.equal(keys.length, 25)
  const quiet = shotKey(weaponById('usp')!, true)
  keys.push(quiet)
  for (const sampleRate of [44100, 48000]) {
    const signature = new Set<string>()
    const levels = new Map<string, number>()
    for (const key of keys) {
      const samples = new Float32Array(shotDuration(key) * sampleRate)
      fillShot(key, samples, sampleRate)
      assert.ok(samples.every((x) => Number.isFinite(x) && Math.abs(x) < 0.9))
      assert.ok(
        Math.abs(samples[0]) < 0.001 && Math.abs(samples.at(-1)!) < 0.001,
      )
      const rms = Math.sqrt(
        samples.reduce((sum, x) => sum + x * x, 0) / samples.length,
      )
      assert.ok(rms > 0.015 && rms < 0.16, key)
      signature.add(samples.slice(35, 51).join(','))
      levels.set(key, rms)
    }
    assert.equal(signature.size, 26)
    assert.ok(levels.get(quiet)! < levels.get('usp')! * 0.6)
  }
})
test('manual cycle cue follows the pump or bolt only once, including a skipped frame', () => {
  for (const id of [
    'ak47',
    'nova',
    'spas',
    'xm1014',
    'sawedoff',
    'revolver',
    'awp',
    'scout',
    'g3sg1',
  ]) {
    const w = new Arsenal()
    const cues: string[] = []
    const tick = (dt: number) => w.tick(dt, (n) => cues.push(n))
    w.equipWeapon(id, id === 'ak47' ? 1 : 0)
    tick(0.5)
    w.fire()
    for (let i = 0; i < 11; i++) tick(step)
    assert.deepEqual(cues, [])
    tick(0.26)
    tick(0.51)
    assert.deepEqual(
      cues,
      ['nova', 'spas', 'awp', 'scout'].includes(id) ? ['cycle'] : [],
    )
    w.fire()
    w.switchTo(1)
    tick(0.65)
    assert.ok(cues.length <= 1)
  }
})
