import type { Page } from '@playwright/test'
import type { SavedWordList } from '../../src/lib/wordLists'
import { convertLibrary } from '../../src/lib/wordPacks'

/**
 * A guest workspace as the app saves it (typle-r:guest-workspace:v1), from lists written as the tests write them:
 * without packs, a group making one pack of its lists and its category and tags the pack's (convertLibrary, as for the
 * catalog). The app no longer reads guest data without packs (v2.0.0).
 */
export function guestWorkspace(lists: unknown[], fields: Record<string, unknown> = {}) {
  return JSON.stringify({ version: 1, accountId: 'guest:local', revision: 1, devices: [], ...convertLibrary(lists as SavedWordList[]), ...fields })
}

/** Makes the next save to this browser fail once, as when its storage is full. */
export function failNextSave(page: Page) {
  return page.evaluate(key => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (name, value) {
      if (name === key) { Storage.prototype.setItem = original; throw new DOMException('Full', 'QuotaExceededError') }
      return original.call(this, name, value)
    }
  }, 'typle-r:guest-workspace:v1')
}
