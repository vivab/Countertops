import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TeamBattle, TEAM_BATTLE_RULES as rules } from '../src/team-battle'
import { QASR_ZONES } from '../src/qasr-layout'
import type { QasrParticipant, QasrTeam } from '../src/qasr-match'

function member(id: string | number, team: QasrTeam): QasrParticipant {
  return { id, team, x: 21, z: -16, alive: true, interact: true }
}
const roster = () => [
  member('player', 0),
  ...Array.from({ length: 4 }, (_, i) => member('ct' + i, 0)),
  ...Array.from({ length: 5 }, (_, i) => member(i, 1)),
]

test('team battle starts a single timed 5v5 with full equipment and no purchases or objective', () => {
  const b = new TeamBattle(0, QASR_ZONES),
    p = roster()
  assert.equal(b.phase, 'live')
  assert.deepEqual(b.scores, [0, 0])
  assert.equal(b.time, rules.duration)
  assert.ok(b.ownedArmor && b.ownedRifle && b.boughtAmmo)
  assert.equal(b.canBuy(p[0]), false)
  assert.equal(b.purchase('rifle', p[0]).ok, false)
  assert.equal(b.canInteract(p[6]), false)
  assert.equal(b.tick(0.25, p), false)
  assert.equal(b.time, rules.duration - 0.25)
  assert.deepEqual(b.alive, [5, 5])
  assert.equal(b.objective, null)
  assert.equal(b.interaction, null)
})

test('two sides score once per eliminated opponent; staggered independent respawns are consumed once', () => {
  const b = new TeamBattle(1, QASR_ZONES),
    p = roster()
  b.tick(0, p)
  p[0].alive = false
  b.tick(0.01, p)
  assert.deepEqual(b.scores, [0, 1])
  assert.equal(b.respawnIn('player'), rules.respawnSeconds)
  b.tick(1, p)
  assert.deepEqual(b.scores, [0, 1])
  assert.deepEqual(b.takeRespawns(), [])
  p[5].alive = false
  b.tick(0.01, p)
  assert.deepEqual(b.alive, [4, 4])
  assert.deepEqual(b.scores, [1, 1])
  b.tick(2, p)
  assert.deepEqual(b.takeRespawns(), ['player'])
  assert.deepEqual(b.takeRespawns(), [])
  assert.equal(b.respawnIn('player'), 0)
  assert.ok(b.respawnIn(0)! > 0)
  b.tick(10, p)
  assert.deepEqual(b.takeRespawns(), [0])
  b.tick(5, p)
  assert.deepEqual(b.takeRespawns(), [])
  p[0].alive = p[5].alive = true
  b.tick(0.01, p)
  assert.deepEqual(b.alive, [5, 5])
  assert.equal(b.respawnIn('player'), null)
  p[0].alive = false
  b.tick(0.01, p)
  assert.deepEqual(b.scores, [1, 2])
})

test('first observed dead participant can respawn but is not a phantom score; early restoration cancels return', () => {
  const b = new TeamBattle(0, QASR_ZONES),
    p = roster()
  p[1].alive = false
  b.tick(0, p)
  assert.deepEqual(b.scores, [0, 0])
  b.tick(rules.respawnSeconds, p)
  p[1].alive = true
  b.tick(0.01, p)
  assert.deepEqual(b.takeRespawns(), [])
  assert.equal(b.respawnIn('ct0'), null)
})

test('score limit ends immediately, cannot deliver a pending respawn, and reset clears all state', () => {
  const b = new TeamBattle(0, QASR_ZONES),
    p = roster()
  b.tick(0, p)
  for (let n = 0; n < rules.scoreLimit; n++) {
    p[6].alive = false
    b.tick(0.01, p)
    if (n + 1 < rules.scoreLimit) {
      b.tick(rules.respawnSeconds, p)
      assert.deepEqual(b.takeRespawns(), [1])
      p[6].alive = true
      b.tick(0.01, p)
    }
  }
  assert.equal(b.phase, 'match-end')
  assert.equal(b.winner, 0)
  assert.deepEqual(b.scores, [rules.scoreLimit, 0])
  assert.equal(b.respawnIn(1), null)
  b.tick(60, p)
  assert.deepEqual(b.takeRespawns(), [])
  assert.deepEqual(b.scores, [rules.scoreLimit, 0])
  b.reset()
  assert.equal(b.phase, 'live')
  assert.equal(b.winner, null)
  assert.equal(b.time, rules.duration)
  assert.deepEqual(b.alive, [5, 5])
  assert.deepEqual(b.scores, [0, 0])
  assert.equal(b.respawnIn(1), null)
})

test('timeout preserves a draw or the leading team; invalid elapsed values do not advance time', () => {
  for (const tied of [true, false]) {
    const b = new TeamBattle(0, QASR_ZONES),
      p = roster()
    b.tick(0, p)
    b.tick(NaN, p)
    b.tick(-5, p)
    b.tick(Infinity, p)
    assert.equal(b.time, rules.duration)
    p[0].alive = false
    p[5].alive = !tied
    b.tick(rules.duration + 1, p)
    assert.equal(b.phase, 'match-end')
    assert.equal(b.time, 0)
    assert.equal(b.winner, tied ? null : 1)
    assert.deepEqual(b.takeRespawns(), [])
    assert.equal(b.tick(2, p), false)
  }
})

test('simultaneous eliminations at tied score limit resolve identically in either roster order', () => {
  for (const reverse of [false, true]) {
    const b = new TeamBattle(0, QASR_ZONES)
    const p = roster()
    const sample = reverse ? [...p].reverse() : p
    b.tick(0, sample)
    for (let n = 0; n < rules.scoreLimit; n++) {
      p[0].alive = p[5].alive = false
      b.tick(0.01, sample)
      if (n + 1 < rules.scoreLimit) {
        b.tick(rules.respawnSeconds, sample)
        assert.deepEqual(new Set(b.takeRespawns()), new Set(['player', 0]))
        p[0].alive = p[5].alive = true
        b.tick(0.01, sample)
      }
    }
    assert.deepEqual(b.scores, [rules.scoreLimit, rules.scoreLimit])
    assert.equal(b.phase, 'match-end')
    assert.equal(b.winner, null)
    assert.match(b.message, /Ничья/)
  }
})
