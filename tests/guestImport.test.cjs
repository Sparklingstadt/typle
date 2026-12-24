require('./register.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { importGuest, importCounts, importAnswer, saveImportAnswer } = require('../src/lib/guestImport.ts')
const { validateWorkspaceRequest } = require('../src/lib/workspaceRequest.ts')
const { officialPacks, followOfficialPack } = require('../src/lib/packs/catalog.ts')
const { MAX_RECORDS } = require('../src/lib/records.ts')
const { MAX_DEVICES } = require('../src/lib/devices.ts')
const { storage, words } = require('./helpers.cjs')

const createdAt = '2026-12-01T00:00:00.000Z'
const run = (id, day, more = {}) => ({ ...(id ? { id } : {}), time: 5, date: `2026-12-${day}T00:00:00.000Z`, mistakes: 0, accuracy: 100, wordCount: 1, ...more })
const pack = (id, name, more = {}) => ({ id, name, createdAt, ...more })
const list = (id, packId, name, records = [], more = {}) => ({ id, packId, name, words: words('A'), records, createdAt, ...more })
const workspace = (more = {}) => ({ packs: [], lists: [], devices: [], interests: [], revision: 0, ...more })
/** The account after it saved the change, which must be one a save accepts. */
function apply(account, guest) {
  const change = importGuest(account, guest)
  validateWorkspaceRequest(JSON.parse(JSON.stringify({ ...change, revision: account.revision })))
  return { ...account, ...change, revision: account.revision + 1 }
}

test('an account without data gets everything, with the interests', () => {
  const guest = workspace({ revision: 3, packs: [pack('p', 'Mine')], lists: [list('l', 'p', 'List', [run('r', '02')])], devices: [{ id: 'd', name: 'Mac', layout: 'JIS' }], interests: ['language'] })
  const saved = apply(workspace({ interests: ['programming'] }), guest)
  assert.deepEqual([saved.packs, saved.lists, saved.devices, saved.interests], [guest.packs, guest.lists, guest.devices, ['language']])
  assert.deepEqual(importCounts(guest), { packs: 1, records: 1, devices: 1 })
})

test('the account keeps its data, interests and versions, and a name already taken is numbered', () => {
  const account = workspace({ revision: 2, packs: [pack('a', 'Same')], lists: [list('al', 'a', 'List')], interests: ['programming'] })
  const guest = workspace({ revision: 1, packs: [pack('g', 'Same')], lists: [list('gl', 'g', 'List')], interests: ['language'] })
  const saved = apply(account, guest)
  assert.deepEqual(saved.packs.map(item => [item.id, item.name]), [['a', 'Same'], ['g', 'Same（2）']])
  assert.deepEqual(saved.lists.map(item => item.id), ['al', 'gl'])
  assert.deepEqual(saved.interests, ['programming'])
})

test('importing again adds only the new runs, and keeps what the account changed since', () => {
  const guest = workspace({ revision: 1, packs: [pack('p', 'Mine')], lists: [list('l', 'p', 'List', [run('r1', '02'), run(undefined, '03')])] })
  const first = apply(workspace(), guest)
  // The server gives a run saved without an id one of its own.
  first.lists[0] = { ...first.lists[0], name: 'Renamed', records: first.lists[0].records.map(record => record.id ? record : { ...record, id: 'legacy-1' }) }
  const again = apply(first, guest)
  assert.deepEqual(again.lists, first.lists)
  const later = apply(again, { ...guest, lists: [{ ...guest.lists[0], records: [run('r0', '01'), ...guest.lists[0].records] }] })
  assert.equal(later.lists[0].name, 'Renamed')
  assert.deepEqual(later.lists[0].records.map(record => record.id), ['r0', 'r1', 'legacy-1'])
})

test('an official pack both follow stays one pack with the runs of both', () => {
  const [entry] = officialPacks()
  const followed = (id, records) => {
    const library = followOfficialPack({ packs: [], lists: [] }, entry.catalogId, { pack: id, lists: entry.lists.map((_, n) => `${id}-${n}`) })
    return workspace({ revision: 1, ...library, lists: library.lists.map((item, n) => n === 0 ? { ...item, records } : item) })
  }
  const saved = apply(followed('a', [run('ra', '02')]), followed('g', [run('rg', '01')]))
  assert.deepEqual(saved.packs.map(item => item.id), ['a'])
  assert.equal(saved.lists.length, entry.lists.length)
  assert.deepEqual(saved.lists[0].records.map(record => record.id), ['rg', 'ra'])
})

test('a device the account has by name becomes that device, in the runs too', () => {
  const guest = workspace({ packs: [pack('p', 'Mine')], lists: [list('l', 'p', 'List', [run('r', '02', { device: { id: 'g', name: 'mac', layout: '' } })])], devices: [{ id: 'g', name: 'mac', layout: '' }, { id: 'n', name: 'iPad', layout: '' }] })
  const saved = apply(workspace({ revision: 1, devices: [{ id: 'a', name: 'Mac', layout: 'JIS' }] }), guest)
  assert.deepEqual(saved.devices.map(device => device.id), ['a', 'n'])
  assert.deepEqual(saved.lists[0].records[0].device, { id: 'a', name: 'Mac', layout: 'JIS' })
})

test('the newer review of the weak words is kept', () => {
  const at = day => ({ date: `2026-12-${day}T00:00:00.000Z` })
  const one = day => workspace({ revision: 1, packs: [pack('p', 'Mine')], lists: [list('l', 'p', 'List', [], { weakReview: at(day) })] })
  assert.deepEqual(apply(one('02'), one('05')).lists[0].weakReview, at('05'))
  assert.deepEqual(apply(one('05'), one('02')).lists[0].weakReview, at('05'))
})

test('more runs or devices than an account holds are refused', () => {
  const full = Array.from({ length: MAX_RECORDS }, (_, n) => ({ ...run(`a${n}`, '02'), time: n + 1 }))
  const of = records => workspace({ revision: 1, packs: [pack('p', 'Mine')], lists: [list('l', 'p', 'List', records)] })
  assert.throws(() => importGuest(of(full), of([run('r', '03')])), { key: 'recordLimit' })
  const devices = prefix => Array.from({ length: MAX_DEVICES }, (_, n) => ({ id: `${prefix}${n}`, name: `${prefix}${n}`, layout: '' }))
  assert.throws(() => importGuest(workspace({ devices: devices('a') }), workspace({ devices: devices('g') })), { key: 'deviceLimit' })
})

test('the answer to the offer is kept for each account until the browser data changes', () => {
  const store = storage()
  saveImportAnswer('github:1', { revision: 2 }, 'later', store)
  saveImportAnswer('github:2', { revision: 2 }, 'imported', store)
  assert.equal(importAnswer('github:1', { revision: 2 }, store), 'later')
  assert.equal(importAnswer('github:2', { revision: 2 }, store), 'imported')
  assert.equal(importAnswer('github:1', { revision: 3 }, store), null)
  assert.equal(importAnswer('github:3', { revision: 2 }, store), null)
  store.setItem('typle-r:guest-import:v1', '{broken')
  assert.equal(importAnswer('github:1', { revision: 2 }, store), null)
})
