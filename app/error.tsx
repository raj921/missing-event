"use client"

import { Button } from "@/components/ui/button"

export default function LoadError({ retry }: { retry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-headline-phone font-light md:text-headline">
          This page didn’t load.
        </h1>
        <p className="tracking-[0.015em] text-muted-foreground">
          Something went wrong on our side. Events already saved are safe.
        </p>
      </div>
      <Button
        onClick={() => retry()}
        className="h-12 bg-clip-border px-7 text-base"
      >
        Try again
      </Button>
    </div>
  )
}
