"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

/** Keeps the page current while someone looks at it, faster while events are moving. */
export function Refresh({ busy }: { busy: boolean }) {
  const router = useRouter()

  useEffect(() => {
    const timer = setInterval(
      () => {
        // Offline, a refresh would replace this page with the browser's error page.
        if (document.visibilityState === "visible" && navigator.onLine)
          router.refresh()
      },
      busy ? 3_000 : 15_000
    )
    return () => clearInterval(timer)
  }, [router, busy])

  return null
}
