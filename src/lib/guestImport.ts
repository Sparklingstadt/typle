import { AppError } from './appError'
import { MAX_DEVICES, type PracticeDevice } from './devices'
import { MAX_RECORDS } from './records'
import type { SavedWordList } from './wordLists'
import { repairLibrary } from './wordPacks'
import type { WorkspaceChange, WorkspaceDocument } from './workspaceDocument'
import type { WorkspaceState } from './workspaceStore'

/** What there is to import, for the offer. Interests alone are not worth one. */
export function importCounts(guest: Pick<WorkspaceDocument, 'packs' | 'lists' | 'devices'>) {
  return { packs: guest.packs.length, records: guest.lists.reduce((total, list) => total + list.records.length, 0), devices: guest.devices.length }
}

type StoredRecord = SavedWordList['records'][number]

// A run saved without an id gets one from the server, so it is also known by when it finished and how long it took.
const runKey = (record: StoredRecord) => `${Date.parse(record.date)}|${record.time}`

function mergeRecords(mine: StoredRecord[], added: StoredRecord[]): StoredRecord[] {
  const ids = new Set(mine.flatMap(record => record.id ?? []))
  const runs = new Set(mine.map(runKey))
  const fresh = added.filter(record => !(record.id && ids.has(record.id)) && !runs.has(runKey(record)))
  if (!fresh.length) return mine
  if (mine.length + fresh.length > MAX_RECORDS) throw new AppError('recordLimit')
  return [...mine, ...fresh].sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
}

const laterReview = (a: SavedWordList['weakReview'], b: SavedWordList['weakReview']) =>
  !a ? b : !b ? a : Date.parse(b.date) > Date.parse(a.date) ? b : a

/**
 * The change that adds this browser's data (`guest`) to the account's. Nothing of the account's is replaced or removed:
 * - A pack or list the account already has (the same id, from an earlier import, or the same official pack followed)
 *   keeps the account's version and only gains the runs it does not have, so importing again adds nothing twice.
 * - Other packs are added with their ids; a name already taken gets （2）, （3）… (repairLibrary).
 * - A device whose name the account has becomes that device, and its runs with it.
 * - The interests are taken only by an account that has saved nothing yet.
 */
export function importGuest(account: WorkspaceDocument & { revision: number }, guest: WorkspaceDocument): WorkspaceChange {
  const nameKey = (device: PracticeDevice) => device.name.trim().toLocaleLowerCase()
  const devices = [...account.devices]
  const deviceOf = new Map<string, PracticeDevice>()
  for (const device of guest.devices) {
    const same = devices.find(item => item.id === device.id) ?? devices.find(item => nameKey(item) === nameKey(device))
    if (same) deviceOf.set(device.id, same)
    else devices.push(device)
  }
  if (devices.length > MAX_DEVICES && devices.length > account.devices.length) throw new AppError('deviceLimit', { max: MAX_DEVICES })
  const recordsOf = (list: SavedWordList) => list.records.map(record => {
    const device = record.device && deviceOf.get(record.device.id)
    return device && device.id !== record.device!.id ? { ...record, device: { ...device } } : record
  })

  const packs = [...account.packs]
  const packOf = new Map<string, string>()
  for (const pack of guest.packs) {
    const same = packs.find(item => item.id === pack.id) ??
      (pack.origin ? packs.find(item => item.origin?.catalogId === pack.origin!.catalogId) : undefined)
    if (!same) packs.push(pack)
    packOf.set(pack.id, same?.id ?? pack.id)
  }

  const lists = [...account.lists]
  for (const list of guest.lists) {
    const packId = packOf.get(list.packId!)
    const at = lists.findIndex(item => item.id === list.id || (!!list.origin && item.packId === packId && item.origin?.listId === list.origin.listId))
    if (at < 0) {
      lists.push({ ...list, packId, records: recordsOf(list) })
      continue
    }
    const mine = lists[at]
    const weakReview = laterReview(mine.weakReview, list.weakReview)
    lists[at] = { ...mine, records: mergeRecords(mine.records, recordsOf(list)), ...(weakReview ? { weakReview } : {}) }
  }
  return { ...repairLibrary({ packs, lists }), devices, ...(account.revision === 0 ? { interests: guest.interests } : {}) }
}

export const GUEST_IMPORT_KEY = 'typle-r:guest-import:v1'
/** What the reader answered to the offer, for the browser data as it was at `revision`: newer data is offered again. */
type Answer = { revision: number; answer: 'imported' | 'later' }

function answers(storage: Pick<Storage, 'getItem'>): Record<string, Answer> {
  try {
    const value: unknown = JSON.parse(storage.getItem(GUEST_IMPORT_KEY) ?? '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, Answer> : {}
  } catch { return {} }
}

export function importAnswer(accountId: string, guest: Pick<WorkspaceState, 'revision'>, storage: Pick<Storage, 'getItem'> = localStorage): Answer['answer'] | null {
  const saved = answers(storage)[accountId]
  return saved?.revision === guest.revision ? saved.answer : null
}

/** Kept when the browser can: without it the offer only comes back. */
export function saveImportAnswer(accountId: string, guest: Pick<WorkspaceState, 'revision'>, answer: Answer['answer'], storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  try { storage.setItem(GUEST_IMPORT_KEY, JSON.stringify({ ...answers(storage), [accountId]: { revision: guest.revision, answer } })) } catch { /* asked again */ }
}
