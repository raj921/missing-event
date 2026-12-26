import { useEffect, useRef, useState } from "react"
import { CircleAlert, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { callApi } from "@/lib/call-api"
import { checkAddress } from "@/lib/check-address"
import type { App } from "@/lib/data/apps"
import { cn, focusRing, radioStyle } from "@/lib/utils"

const retryOptions = [
  {
    value: "standard",
    label: "Retry for about 1 hour",
    detail: "12 tries, further apart each time",
  },
  {
    value: "demo",
    label: "Demo: retry for about 1 minute",
    detail: "5 tries, so you can watch it happen",
  },
] as const

const inputStyle = cn(
  "h-12 w-full rounded-md border border-input bg-transparent px-4 aria-invalid:border-failed",
  focusRing
)

export function AppForm({
  app,
  onSaved,
  onCancel,
}: {
  app?: App
  onSaved: () => void
  onCancel: () => void
}) {
  const [addressError, setAddressError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const addressRef = useRef<HTMLInputElement>(null)

  // The form replaces the list, so start reading from its top.
  useEffect(() => {
    window.scrollTo(0, 0)
    headingRef.current?.focus({ preventScroll: true })
  }, [])

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const address = String(data.get("address")).trim()
    // A built-in demo app keeps its own address, which only this site can reach.
    const error = app?.mode ? undefined : checkAddress(address)
    setAddressError(error)
    setFormError(undefined)
    if (error) {
      addressRef.current?.focus()
      return
    }
    setSaving(true)
    const saved = await callApi(
      app ? "PATCH" : "POST",
      app ? `/apps/${app.id}` : "/apps",
      {
        name: String(data.get("name")).trim(),
        url: address,
        timeout_ms: Number(data.get("seconds")) * 1000,
        max_concurrency: Number(data.get("atOnce")),
        retry_profile: data.get("retry"),
      }
    )
    setSaving(false)
    if (!saved.error) {
      onSaved()
    } else if (saved.status === 400) {
      // The form checks everything else, so what's left is where the address leads.
      setAddressError(saved.error)
      addressRef.current?.focus()
    } else {
      setFormError(saved.error)
    }
  }

  return (
    <form onSubmit={save} className="mx-auto flex max-w-140 flex-col gap-8">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-headline-phone font-light outline-none md:text-headline"
      >
        {app ? "Edit app" : "Add an app"}
      </h1>

      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium">Name</span>
        <input
          name="name"
          required
          pattern=".*\S.*"
          title="Give the app a name"
          maxLength={60}
          autoComplete="off"
          defaultValue={app?.name}
          className={inputStyle}
        />
      </label>

      <div className="flex flex-col gap-2">
        <label htmlFor="address" className="text-sm font-medium">
          Address
        </label>
        <input
          ref={addressRef}
          id="address"
          name="address"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://"
          defaultValue={app?.address}
          readOnly={Boolean(app?.mode)}
          aria-invalid={addressError ? true : undefined}
          aria-describedby="address-note"
          onChange={() => setAddressError(undefined)}
          className={cn(
            inputStyle,
            "font-mono placeholder:text-muted-foreground md:text-sm"
          )}
        />
        {addressError && (
          <p
            id="address-note"
            role="alert"
            className="flex gap-2 text-sm text-failed-text"
          >
            <CircleAlert
              aria-hidden
              className="mt-0.5 size-4 shrink-0"
              strokeWidth={1.5}
            />
            {addressError}
          </p>
        )}
        {app?.mode && (
          <p id="address-note" className="text-sm text-muted-foreground">
            This demo app is built in, so its address stays the same.
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">Seconds to wait</span>
          <input
            name="seconds"
            type="number"
            required
            min={1}
            max={30}
            defaultValue={app?.seconds ?? 5}
            className={inputStyle}
          />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">Events at once</span>
          <input
            name="atOnce"
            type="number"
            required
            min={1}
            max={20}
            defaultValue={app?.atOnce ?? 5}
            className={inputStyle}
          />
        </label>
      </div>

      <fieldset>
        <legend className="pb-3 text-sm font-medium">If it fails</legend>
        {retryOptions.map(({ value, label, detail }) => (
          <label key={value} className="flex gap-3 border-t py-4 text-sm">
            <input
              type="radio"
              name="retry"
              value={value}
              defaultChecked={value === (app?.retry ?? "standard")}
              className={radioStyle}
            />
            <span>
              <span className="block font-medium">{label}</span>
              <span className="block text-muted-foreground">{detail}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {formError && (
        <p role="alert" className="text-sm text-failed-text">
          {formError}
        </p>
      )}
      <div className="flex flex-col gap-2 md:flex-row">
        <Button
          type="submit"
          disabled={saving}
          className="h-12 gap-2 bg-clip-border px-7 text-base"
        >
          {!app && <Plus aria-hidden strokeWidth={1.5} />}
          {app ? "Save" : "Add app"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          className="h-12 px-7 text-base max-md:border-input"
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
