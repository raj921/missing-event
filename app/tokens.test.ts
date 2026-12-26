import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

type Rgb = [number, number, number]

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8")

/** The hex colors set in the block that `start` matches. */
function tokens(start: RegExp) {
  const block = css.match(new RegExp(`${start.source}([^}]*)}`, "m"))?.[1]
  assert(block, `No block matches ${start}`)
  const found = block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)
  return Object.fromEntries([...found].map(([, name, hex]) => [name, hex]))
}

const light = tokens(/^:root {/)
// Dark inherits whatever it doesn't set, the same as in the browser.
const darkOnly = tokens(/^@media \(prefers-color-scheme: dark\) {\s*:root {/)
const dark = { ...light, ...darkOnly }

/** A token, or one laid over another: "primary/80 on background". */
function color(theme: Record<string, string>, name: string): Rgb {
  const [top, under] = name.split(" on ")
  const [token, opacity = "100"] = top.split("/")
  const hex = theme[token]
  assert(hex, `No hex color for --${token}`)
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
  if (!under) return rgb
  const below = color(theme, under)
  const alpha = Number(opacity) / 100
  return rgb.map((c, i) => c * alpha + below[i] * (1 - alpha)) as Rgb
}

// WCAG 2 relative luminance.
function luminance(rgb: Rgb) {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: Rgb, b: Rgb) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

const surfaces = ["background", "card", "muted"]
const on = (names: string[]) =>
  names.flatMap((name) => surfaces.map((surface) => [name, surface]))

const text = [
  ...on(["foreground", "muted-foreground", "delivered-text", "failed-text"]),
  ["primary-foreground", "primary"],
  ["primary-foreground", "primary/80 on background"],
  ["primary-foreground", "primary/80 on card"],
  ["foreground", "input/30 on card"],
  ["foreground", "input/50 on card"],
]
const marks = on(["input", "primary", "delivered", "failed"])

test("light and dark are read from different blocks", () => {
  assert(luminance(color(light, "background")) > 0.5)
  assert(luminance(color(dark, "background")) < 0.5)
})

test("the contrast formula matches known values", () => {
  assert.equal(contrast([0, 0, 0], [255, 255, 255]), 21)
  // The well-known lightest gray that passes 4.5:1 on white.
  const gray = contrast([118, 118, 118], [255, 255, 255])
  assert.equal(gray.toFixed(2), "4.54")
})

for (const [name, theme] of Object.entries({ light, dark })) {
  test(`${name}: text is at least 4.5:1 and marks at least 3:1`, () => {
    const low = [
      ...text.map((pair) => ({ pair, needs: 4.5 })),
      ...marks.map((pair) => ({ pair, needs: 3 })),
    ].flatMap(({ pair: [front, back], needs }) => {
      const ratio = contrast(color(theme, front), color(theme, back))
      return ratio < needs
        ? `${front} on ${back} is ${ratio.toFixed(2)}, needs ${needs}`
        : []
    })
    assert.deepEqual(low, [])
  })
}
