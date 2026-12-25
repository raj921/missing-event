import { cn, focusRing } from "@/lib/utils"

export function PillTab({
  pressed,
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "aria-pressed"> & {
  pressed: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        "flex h-11 items-center gap-2 rounded-full px-4 text-sm transition-colors duration-150 ease-out md:h-10",
        pressed ? "bg-card font-medium" : "hover:bg-card",
        focusRing,
        className
      )}
      {...props}
    />
  )
}
