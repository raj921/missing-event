import type { App } from "@/lib/data/apps"
import { cn } from "@/lib/utils"
import { appStatus } from "@/lib/words"

const tones = {
  good: "text-delivered-text",
  bad: "text-failed-text",
  quiet: "text-muted-foreground",
}

export function AppStatus({
  app,
  when,
  className,
}: {
  app: App
  when: (at: number) => string
  className?: string
}) {
  const { text, tone } = appStatus(app, when)
  return (
    <>
      <p className={cn("tracking-[0.015em]", tones[tone])}>{text}</p>
      {app.lastTry && (
        <p
          className={cn(
            "text-sm text-muted-foreground tabular-nums",
            className
          )}
        >
          {app.lastTry.ok ? "Last answer in" : "Last try failed after"}{" "}
          {app.lastTry.ms.toLocaleString("en-US")} ms
        </p>
      )}
    </>
  )
}
