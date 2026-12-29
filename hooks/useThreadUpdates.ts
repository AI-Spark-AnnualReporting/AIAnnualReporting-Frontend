"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"

const CHECK_EVERY_MS = 10_000
// Closer to the end than this counts as being at the newest message.
const NEAR_END_PX = 60

/** While a thread is open and the tab is in view, fetch it every 10 seconds and
 *  hand the answer to `show`. The next wait starts when a fetch ends, so slow
 *  answers never pile up. A failed fetch changes nothing. */
export function useThreadUpdates<T>(threadId: string, active: boolean, fetchThread: () => Promise<T>, show: (latest: T) => void) {
  // The newest functions, so the timer below never works with old state.
  const calls = useRef({ fetchThread, show })
  useEffect(() => {
    calls.current = { fetchThread, show }
  })

  useEffect(() => {
    if (!active) return
    let stopped = false
    let checking = false
    let timer: ReturnType<typeof setTimeout>

    const check = async () => {
      clearTimeout(timer)
      // A hidden tab stops here; coming back to it starts the checks again.
      if (checking || document.hidden) return
      checking = true
      try {
        const latest = await calls.current.fetchThread()
        if (!stopped) calls.current.show(latest)
      } catch {
        // Keep what is shown; the next check tries again.
      }
      checking = false
      if (!stopped) timer = setTimeout(check, CHECK_EVERY_MS)
    }

    timer = setTimeout(check, CHECK_EVERY_MS)
    document.addEventListener("visibilitychange", check)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", check)
    }
  }, [threadId, active])
}

/** Keeps the thread's scroll box at the newest message, unless the person has
 *  scrolled up to read. Then `hasNew` says something arrived below. */
export function useThreadScroll(ready: boolean, messages: unknown[], startAtNewest: boolean) {
  const boxRef = useRef<HTMLDivElement>(null)
  const follow = useRef(startAtNewest)
  const [hasNew, setHasNew] = useState(false)

  const atNewest = () => {
    const box = boxRef.current
    return !box || box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_END_PX
  }

  const goToNewest = () => {
    if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight
    setHasNew(false)
  }

  /** Call just before showing a newer copy of the thread, while the old
   *  position can still be read. `fromOthers`: it has someone else's messages. */
  const beforeUpdate = (fromOthers: boolean) => {
    follow.current = atNewest()
    if (fromOthers && !follow.current) setHasNew(true)
  }

  /** Call before adding the person's own message: they always see it. */
  const followOwnMessage = () => {
    follow.current = true
  }

  const onScroll = () => {
    if (hasNew && atNewest()) setHasNew(false)
  }

  // Before the browser paints, so the window never shows the old position.
  useLayoutEffect(() => {
    if (!ready) follow.current = startAtNewest
    else if (follow.current && boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, messages])

  return { boxRef, hasNew, goToNewest, beforeUpdate, followOwnMessage, onScroll }
}
