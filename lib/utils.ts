import { cn } from "cn"

export { cn }

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"

export const radioStyle = cn(
  "grid size-5 shrink-0 appearance-none place-items-center rounded-full border border-input before:size-2.5 before:rounded-full checked:border-primary checked:before:bg-primary",
  focusRing
)
