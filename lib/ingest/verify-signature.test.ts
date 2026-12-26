import assert from "node:assert/strict"
import { test } from "node:test"

import { signPayload, verifySignature } from "./verify-signature.ts"

const body = '{"id":"evt_1","note":"café"}'

// Expected values come from outside this code: GitHub's own docs example, and openssl.
const known = [
  {
    source: "github",
    secret: "It's a Secret to Everybody",
    body: "Hello, World!",
    header: "x-hub-signature-256",
    value:
      "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17",
  },
  {
    source: "shopify",
    secret: "shop_secret",
    body,
    header: "x-shopify-hmac-sha256",
    value: "rrQcaxyd76L7LQY+octOkVKUTxBuD3xZPKY1qDSA1jY=",
  },
  {
    source: "stripe",
    secret: "stripe_secret",
    body,
    header: "stripe-signature",
    value:
      "t=1700000000,v1=dd3b48692c3a7a5c75854c7b44e45e9f61b17c74d5456f045ac5f02d2f8ec3a4",
  },
]

for (const { source, secret, body, header, value } of known) {
  const verify = (
    text: string,
    headers: Record<string, string>,
    key = secret
  ) => verifySignature(source, text, new Headers(headers), key)

  test(`${source}: accepts a real signature and refuses everything else`, () => {
    assert(verify(body, { [header]: value }))
    assert(!verify(body + " ", { [header]: value }), "changed body")
    assert(!verify(body, { [header]: value }, "wrong"), "wrong secret")
    assert(!verify(body, { [header]: value }, ""), "empty secret")
    assert(!verify(body, { [header]: value.slice(0, -1) }), "cut short")
    assert(!verify(body, { [header]: "" }), "empty header")
    assert(!verify(body, {}), "no header")
  })
}

test("stripe: accepts either signature while a secret is being replaced", () => {
  const { body, header, secret, value } = known[2]
  const [time, signature] = value.split(",")
  const both = `${time},v1=${"0".repeat(64)},${signature}`
  assert(
    verifySignature("stripe", body, new Headers({ [header]: both }), secret)
  )
  const newTime = value.replace("1700000000", "1700000001")
  assert(
    !verifySignature("stripe", body, new Headers({ [header]: newTime }), secret)
  )
})

test("an unknown source is never trusted", () => {
  const headers = new Headers(signPayload("github", body, "secret"))
  assert(!verifySignature("gitlab", body, headers, "secret"))
})
