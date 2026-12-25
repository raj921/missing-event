"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { House, List, Server } from "lucide-react"

import { cn, focusRing } from "@/lib/utils"

const links = [
  { href: "/", label: "Home", icon: House },
  { href: "/events", label: "Events", icon: List },
  { href: "/apps", label: "Apps", icon: Server },
]

// Event details cover the top bar on phones, so its links must not take focus there.
const underDetails = "max-md:in-[body:has(#event-details)]:invisible"

export function Navbar() {
  const pathname = usePathname()

  return (
    <header className="mx-auto grid h-16 max-w-280 grid-cols-[1fr_auto] items-center bg-background px-4 font-medium tracking-[0.015em] md:sticky md:top-0 md:z-10 md:grid-cols-[1fr_auto_1fr]">
      <Link
        href="/"
        className={cn(
          "flex h-11 items-center justify-self-start rounded-full",
          underDetails,
          focusRing
        )}
      >
        Missing Events
      </Link>

      {/* Tabs at the bottom on phones, centered in the bar from md up. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 border-t bg-background pb-[env(safe-area-inset-bottom)] md:relative md:isolate md:flex md:gap-2 md:border-0 md:pb-0"
      >
        {links.map(({ href, label, icon: Icon }) => {
          const active = pathname === href
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-16 flex-col items-center justify-center gap-1 rounded-full text-xs transition-colors duration-150 ease-out md:h-10 md:px-5 md:text-base md:font-medium",
                active ? "nav-active" : "font-normal md:hover:bg-muted",
                focusRing
              )}
            >
              <Icon
                aria-hidden
                className="size-5 md:hidden"
                strokeWidth={1.5}
              />
              {label}
            </Link>
          )
        })}
        {links.some(({ href }) => href === pathname) && (
          <span aria-hidden className="nav-pill hidden md:block" />
        )}
      </nav>

      <Link
        href="/simulator"
        aria-current={pathname === "/simulator" ? "page" : undefined}
        className={cn(
          "flex h-11 items-center justify-self-end rounded-full text-sm md:h-10 md:text-base md:aria-[current=page]:bg-muted md:aria-[current=page]:px-5",
          underDetails,
          focusRing
        )}
      >
        Send test events
      </Link>
    </header>
  )
}
