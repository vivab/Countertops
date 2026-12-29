import { QASR_ZONES, qasrFloorAt } from '../src/qasr-layout'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { QasrMatch, chooseSpectator, QASR_RULES, type QasrParticipant, type QasrZone, type QasrInteraction } from '../src/qasr-match'
const zones: QasrZone[] = [
  { id: 'ct', label: 'CT', x: 0, z: -23, radius: 5 },
  { id: 't', label: 'T', x: 0, z: 23, radius: 5 },
  { id: 'a', label: 'A', x: 21, z: -16, radius: 4 },
  { id: 'b', label: 'B', x: -21, z: -16, radius: 4 },
]
const ct: QasrParticipant = { id: 'ct-bot', team: 0, x: 0, z: -23, alive: true, interact: false }
const t: QasrParticipant = { id: 'player', team: 1, x: 0, z: 23, alive: true, interact: false }
const atA = { ...t, x: 21, z: -16, interact: true }
const advance = (m: QasrMatch) => m.tick(QASR_RULES.buySeconds, [ct, t])

test('QASR team shop validates zone, alive, phase, ownership and credits', () => {
  for (const team of [0, 1] as const) {
    const m = new QasrMatch(team, zones)
    const p = team === 0 ? ct : t
    assert.ok(m.canBuy(p))
    assert.ok(!m.purchase('rifle', { ...p, alive: false }).ok)
    assert.ok(!m.purchase('rifle', { ...p, z: -p.z }).ok)
    assert.ok(!m.purchase('unknown', p).ok)
    assert.ok(m.purchase('rifle', p).ok)
    assert.equal(m.money, 200)
    assert.ok(m.ownedRifle)
    assert.ok(!m.purchase('rifle', p).ok)
    assert.ok(!m.purchase('armor', p).ok)
    assert.ok(m.purchase('ammo', p).ok)
    assert.equal(m.money, 0)
    advance(m)
    assert.ok(!m.canBuy(p))
  }
})
test('QASR activation cancels on release, zone change, death and ownership change', () => {
  const m = new QasrMatch(1, zones)
  advance(m)
  assert.ok(!m.canInteract(ct))
  assert.ok(!m.canInteract(t))
  assert.ok(m.canInteract(atA))
  m.tick(1, [ct, atA])
  assert.equal(m.interaction?.kind, 'plant')
  assert.ok(m.interaction!.progress > 0)
  m.tick(0.1, [ct, { ...atA, interact: false }])
  assert.equal(m.interaction, null)
  m.tick(1, [ct, atA])
  m.tick(0.1, [ct, { ...atA, x: 0 }])
  assert.equal(m.interaction, null)
  m.tick(1, [ct, atA])
  const bot = { ...atA, id: 'other' }
  m.tick(0.1, [ct, { ...atA, alive: false }, bot])
  // The earlier null assertion narrows this property even across tick().
  const current = m.interaction as QasrInteraction | null
  assert.equal(current?.owner, 'other')
  assert.ok(current!.progress < 0.1)
  m.tick(QASR_RULES.plantSeconds, [ct, bot])
  assert.equal(m.phase, 'planted')
  assert.equal(m.objective?.site, 'a')
})
test('QASR active device can be stopped after originating team is out; next round respawns', () => {
  const m = new QasrMatch(0, zones)
  assert.ok(m.purchase('armor', ct).ok)
  advance(m)
  m.tick(QASR_RULES.plantSeconds, [ct, atA])
  assert.equal(m.phase, 'planted')
  const near = { ...ct, x: 21, z: -16, interact: true }
  assert.ok(m.canInteract(near))
  assert.ok(!m.canInteract(atA))
  const gone = { ...atA, alive: false }
  m.tick(1, [near, gone])
  assert.equal(m.phase, 'planted')
  m.tick(0.1, [{ ...near, interact: false }, gone])
  assert.equal(m.interaction, null)
  m.tick(QASR_RULES.defuseSeconds, [near, gone])
  assert.equal(m.phase, 'round-end')
  assert.deepEqual(m.scores, [1, 0])
  assert.equal(m.objective, null)
  assert.ok(m.tick(QASR_RULES.roundEndSeconds, [near, gone]))
  assert.equal(m.phase, 'buy')
  assert.equal(m.round, 2)
  assert.deepEqual(m.alive, [5, 5])
  assert.equal(m.ownedArmor, false)
  assert.ok(m.money > 800)
})
test('QASR timeouts and elimination score once; match boundary/reset are deterministic', () => {
  const m = new QasrMatch(1, zones)
  advance(m)
  m.tick(QASR_RULES.liveSeconds, [ct, t])
  assert.deepEqual(m.scores, [1, 0])
  assert.ok(m.tick(QASR_RULES.roundEndSeconds, [ct, t]))
  advance(m)
  m.tick(QASR_RULES.plantSeconds, [ct, atA])
  m.tick(QASR_RULES.objectiveSeconds, [ct, atA])
  assert.deepEqual(m.scores, [1, 1])
  for (let i = 1; i < QASR_RULES.winScore; i++) {
    m.tick(QASR_RULES.roundEndSeconds, [ct, atA])
    advance(m)
    m.tick(1, [{ ...ct, alive: false }, t])
    assert.equal(m.scores[1], i + 1)
  }
  assert.equal(m.phase, 'match-end')
  assert.equal(m.winner, 1)
  assert.equal(m.tick(100, [ct, t]), false)
  assert.deepEqual(m.scores, [1, QASR_RULES.winScore])
  m.reset()
  assert.equal(m.phase, 'buy')
  assert.equal(m.round, 1)
  assert.deepEqual(m.scores, [0, 0])
  assert.equal(m.money, QASR_RULES.startMoney)
})

test('QASR spectator retains or cycles only living allies, skips eliminated allies, and clears when none remain', () => {
  const roster = [
    { ...ct, id: 'enemy' },
    { ...t, id: 'ally-1' },
    { ...t, id: 'ally-2' },
    { ...t, id: 'ally-3', alive: false },
    { ...t, id: 'ally-4' },
  ]
  assert.equal(chooseSpectator(roster, 1, null)?.id, 'ally-1')
  assert.equal(chooseSpectator(roster, 1, 'ally-2')?.id, 'ally-2')
  assert.equal(chooseSpectator(roster, 1, 'ally-2', true)?.id, 'ally-4')
  assert.equal(chooseSpectator(roster, 1, 'ally-4', true)?.id, 'ally-1')
  roster[2].alive = false
  assert.equal(chooseSpectator(roster, 1, 'ally-2')?.id, 'ally-4')
  assert.equal(chooseSpectator(roster, 1, 'enemy')?.id, 'ally-1')
  for (const p of roster) if (p.team === 1) p.alive = false
  assert.equal(chooseSpectator(roster, 1, 'ally-4'), null)
})

test('QASR objective stays on a clear reachable floor rather than inside scenery', () => {
  const m = new QasrMatch(1, QASR_ZONES)
  advance(m)
  const valid = { ...atA, x: 19, y: qasrFloorAt(19, -16) }
  const crateTop = { ...atA, x: 18, y: qasrFloorAt(18, -16) + 1.1 }
  assert.ok(m.canInteract(valid))
  assert.ok(!m.canInteract(crateTop))
  assert.ok(!m.canInteract({ ...crateTop, y: undefined }))
  assert.ok(!m.canInteract({ ...valid, y: valid.y + 1 }))
  assert.ok(!m.canInteract({ ...valid, y: NaN }))
  m.tick(1, [ct, valid])
  assert.ok(m.interaction && m.interaction.progress > 0)
  m.tick(QASR_RULES.plantSeconds, [ct, crateTop])
  assert.equal(m.phase, 'live')
  assert.equal(m.interaction, null)
  assert.equal(m.objective, null)
  m.tick(QASR_RULES.plantSeconds, [ct, valid])
  assert.equal(m.phase, 'planted')
  assert.deepEqual(m.objective, { site: 'a', x: 19, z: -16 })
})

test('QASR objective cannot be stopped through solid scenery or another floor level', () => {
  const m = new QasrMatch(0, QASR_ZONES)
  advance(m)
  const valid = { ...atA, x: 19, y: qasrFloorAt(19, -16) }
  m.tick(QASR_RULES.plantSeconds, [ct, valid])
  const throughCrate = { ...ct, x: 17, z: -16, y: qasrFloorAt(17, -16), interact: true }
  const near = { ...ct, x: 19.5, z: -16, y: qasrFloorAt(19.5, -16), interact: true }
  assert.ok(!m.canInteract(throughCrate))
  assert.ok(!m.canInteract({ ...near, y: near.y + 1 }))
  assert.ok(m.canInteract(near))
  m.tick(QASR_RULES.defuseSeconds, [throughCrate, valid])
  assert.equal(m.phase, 'planted')
  assert.deepEqual(m.scores, [0, 0])
  assert.equal(m.interaction, null)
  m.tick(QASR_RULES.defuseSeconds, [near, valid])
  assert.equal(m.phase, 'round-end')
  assert.deepEqual(m.scores, [1, 0])
})
