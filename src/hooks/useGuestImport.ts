"use client"
import { useEffect, useState } from 'react'
import { useWordLists } from '@/hooks/useWordLists'
import { DEMO_ACCOUNT_ID } from '@/lib/demoAccount'
import { importAnswer, importCounts, saveImportAnswer } from '@/lib/guestImport'
import { workspaceStore } from '@/lib/storage'
import { GUEST_ACCOUNT_ID } from '@/lib/storage/guestAccount'
import type { WorkspaceState } from '@/lib/workspaceStore'

type Offer = { accountId: string; guest: WorkspaceState; answer: 'imported' | 'later' | null }

/**
 * The data this browser saved before the login, to add to the account when the reader asks for it: never by itself, as
 * the browser may be someone else's. Null when there is none, and for the demo account, which every visitor sees.
 */
export function useGuestImport() {
  const { accountId, ready, revision, storage, saving, importGuest } = useWordLists()
  const [offer, setOffer] = useState<Offer | null>(null)
  // A failed load leaves the revision null: there is nothing to add to yet.
  const account = ready && revision !== null && storage === 'account' && accountId !== DEMO_ACCOUNT_ID ? accountId : undefined
  useEffect(() => {
    if (!account) return
    let active = true
    // Browser data that cannot be read is left alone, and not offered.
    workspaceStore(GUEST_ACCOUNT_ID).read().then(guest => {
      const counts = importCounts(guest)
      if (active && counts.packs + counts.devices > 0) setOffer({ accountId: account, guest, answer: importAnswer(account, guest) })
    }).catch(() => {})
    return () => { active = false }
  }, [account])

  if (!account || offer?.accountId !== account) return null
  const { guest, answer } = offer
  const settle = (next: 'imported' | 'later') => {
    saveImportAnswer(account, guest, next)
    setOffer({ ...offer, answer: next })
  }
  return {
    counts: importCounts(guest), answer, saving,
    later: () => settle('later'),
    /** Resolves false when nothing was saved; the workspace's `error` says why. */
    async run() {
      const saved = await importGuest(guest)
      if (saved) settle('imported')
      return saved
    },
  }
}
