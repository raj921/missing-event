import { useEffect, useRef } from "react"

import { Button } from "@/components/ui/button"

export function SendAgain({
  title,
  children,
  onConfirm,
  onClose,
}: {
  title: string
  children: React.ReactNode
  onConfirm: () => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    dialogRef.current?.showModal()
    // Pressing Enter by habit must not send a second order.
    cancelRef.current?.focus()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="send-again"
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-120 rounded-panel border bg-background p-5 text-foreground backdrop:bg-card/90 md:p-8"
    >
      <h2
        id="send-again"
        className="text-xl/7 font-light md:text-2xl md:tracking-[-0.01em]"
      >
        {title}
      </h2>
      <p className="mt-2 wrap-anywhere text-muted-foreground">{children}</p>
      <div className="mt-6 flex flex-col gap-2 md:flex-row">
        <Button
          className="h-12 bg-clip-border px-7 text-base"
          onClick={() => {
            onConfirm()
            dialogRef.current?.close()
          }}
        >
          Send again
        </Button>
        <Button
          ref={cancelRef}
          variant="ghost"
          className="h-12 border-input px-7 text-base"
          onClick={() => dialogRef.current?.close()}
        >
          Cancel
        </Button>
      </div>
    </dialog>
  )
}
