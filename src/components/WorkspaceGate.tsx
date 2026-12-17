"use client"
import { Fragment } from 'react'
import { useWordLists } from '@/hooks/useWordLists'

// Remounts the page for another account, so no screen keeps drafts or selections from the previous one. Until it is
// known who is signed in, the workspace is not `ready`, so the page shows its own skeleton, as it does while its data loads.
export default function WorkspaceGate({ children }: { children: React.ReactNode }) {
  const { accountId } = useWordLists()
  return <Fragment key={accountId ?? 'unknown'}>{children}</Fragment>
}
