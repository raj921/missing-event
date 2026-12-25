"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { House, List, Server } from "lucide-react"

import { RandomLetterSwap } from "@/components/ui/random-letter-swap"
import { cn } from "@/lib/utils"

const links = [
  { href: "/", label: "Home", icon: House },
  { href: "/events", label: "Events", icon: List },
  { href: "/apps", label: "Apps", icon: Server },
]

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"

export function Navbar() {
  const pathname = usePathname()

  return (
    <header className="mx-auto grid h-16 max-w-280 grid-cols-[1fr_auto] items-center px-4 font-medium tracking-[0.015em] md:grid-cols-[1fr_auto_1fr]">
      <Link
        href="/"
        className={cn(
          "flex h-11 items-center justify-self-start rounded-full",
          focusRing
        )}
      >
        Missing Events
      </Link>

      {/* Tabs at the bottom on phones, centered in the bar from md up. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 border-t bg-background pb-[env(safe-area-inset-bottom)] md:static md:flex md:gap-2 md:border-0 md:pb-0"
      >
        {links.map(({ href, label, icon: Icon }) => {
          const active = pathname === href
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-16 flex-col items-center justify-center gap-1 rounded-full text-xs md:h-10 md:px-5 md:text-base md:font-medium",
                active ? "md:bg-muted" : "font-normal md:hover:bg-muted",
                focusRing
              )}
            >
              <Icon
                aria-hidden
                className="size-5 md:hidden"
                strokeWidth={1.5}
              />
              {/* -mb-2 cancels the swap's own bottom padding, so words stay level with the bar. */}
              <RandomLetterSwap label={label} className="-mb-2" />
            </Link>
          )
        })}
      </nav>

      <Link
        href="/simulator"
        className={cn(
          "flex h-11 items-center justify-self-end rounded-full text-sm md:text-base",
          focusRing
        )}
      >
        Send test events
      </Link>
    </header>
  )
}
