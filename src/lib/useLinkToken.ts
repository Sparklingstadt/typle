"use client"
import { useEffect, useEffectEvent, useRef } from 'react'

/**
 * The value of a mailed link, <page>#token=…. It is in the fragment, which no server receives, and leaves the address bar
 * once it is read, so that it stays in neither the history nor a shared screen. onLink is called for each link read.
 */
export function useLinkToken(onLink: () => void) {
  const token = useRef('')
  const read = useEffectEvent(onLink)
  useEffect(() => {
    // Another link opened in the same tab changes only the fragment, so the page is not loaded again.
    const take = () => {
      const found = new URLSearchParams(location.hash.slice(1)).get('token')
      if (!found) return
      token.current = found
      read()
      history.replaceState(history.state, '', location.pathname + location.search)
    }
    take()
    window.addEventListener('hashchange', take)
    return () => window.removeEventListener('hashchange', take)
  }, [])
  return token
}
