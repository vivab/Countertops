import test from 'node:test'
import assert from 'node:assert/strict'
import { WeaponArtQueue } from '../src/weapon-art-queue'

const settle = () => new Promise<void>(resolve => setImmediate(resolve))

test('selected visual recovers automatically from a temporary delivery error', async () => {
  let now = 0, calls = 0
  const queue = new WeaponArtQueue(
    async (id, attempt) => {
      calls++
      if (attempt === 1) throw Error('temporary HTTP failure')
      return id + ':real'
    },
    () => {}, () => now,
  )
  assert.equal(queue.get('awp'), undefined)
  assert.equal(queue.status('awp'), 'loading')
  await settle()
  assert.equal(queue.status('awp'), 'fallback')
  assert.equal(queue.get('awp'), undefined)
  assert.equal(calls, 1)
  now = 600
  queue.get('awp')
  await settle()
  assert.equal(queue.get('awp'), 'awp:real')
  assert.equal(queue.status('awp'), 'downloaded')
  assert.equal(calls, 2)
})

test('warm delays no more than two assets, prioritizes equipped selection, retires old imports', async () => {
  const started: string[] = [], retired: string[] = []
  const resolves = new Map<string, () => void>()
  const queue = new WeaponArtQueue<string>(
    id => new Promise(resolve => {
      started.push(id)
      resolves.set(id, () => resolve(id))
    }),
    () => {}, Date.now, 2, value => retired.push(value),
  )
  queue.warm(['ak47','usp','knife-t'], 'ak47')
  await settle()
  assert.deepEqual(started, ['ak47','usp'])
  queue.warm(['awp','usp','knife-t'], 'awp')
  resolves.get('ak47')!()
  await settle()
  assert.ok(retired.includes('ak47'), 'obsolete inflight art retired on completion')
  assert.deepEqual(started, ['ak47','usp','awp'])
  resolves.get('usp')!()
  await settle()
  assert.deepEqual(started, ['ak47','usp','awp','knife-t'])
  resolves.get('awp')!(); resolves.get('knife-t')!()
  await settle()
  assert.equal(queue.status('awp'), 'downloaded')
  queue.warm(['m4','usp','knife-t'], 'm4')
  await settle()
  assert.ok(retired.includes('awp'), 'unused ready model removed')
  assert.equal(queue.get('usp'), 'usp', 'equipped sidearm remains cached')
  resolves.get('m4')!()
  await settle()
})
