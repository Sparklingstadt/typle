"use client"
import { Suspense } from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useWordLists } from "@/hooks/useWordLists"
import { useWelcomeRedirect } from "@/hooks/useWelcomeRedirect"
import { setWeakReview } from "@/lib/records"
import PracticeScreen from "@/components/Practice/PracticeScreen"
import PracticeLoading from "@/components/Practice/PracticeLoading"

// Shown only to someone with no pack, and it reads the catalog, so it is loaded when shown.
const StarterPacks = dynamic(() => import("@/components/Practice/StarterPacks"), { loading: () => <PracticeLoading /> })

// `?list=<id>` preselects a list, e.g. from the home dashboard; with `&review=weak` only its weak words are practised.
// Reading it needs a Suspense boundary for prerendering.
export default function Play() {
  return <Suspense fallback={<PracticeLoading />}><PlayWorkspace /></Suspense>
}

function PlayWorkspace() {
  const params = useSearchParams()
  const listId = params.get('list')
  const weak = params.get('review') === 'weak'
  const { lists, packs, devices, accountId, storage, ready, error, addRecord, update } = useWordLists()
  const redirecting = useWelcomeRedirect()
  if (!ready || redirecting) return <PracticeLoading />
  // Following a starter pack mounts the practice afresh, on the pack's first list.
  if (!packs.length) return <StarterPacks error={error} />
  return <PracticeScreen key={`${accountId}:${weak}`} accountId={accountId ?? ""} guest={storage !== 'account'} devices={devices} wordLists={lists} packs={packs} listId={listId} weak={weak} error={error} addRecord={addRecord}
    saveWeakReview={(id, review) => update(current => setWeakReview(current, id, review))} />
}
