import assert from "node:assert/strict"
import { test } from "node:test"

import { checkAddress } from "./check-address.ts"

test("accepts public https addresses", () => {
  for (const address of [
    "https://orders.example.com/webhooks",
    " https://10.example.com ",
    "https://172.32.0.1/hook",
    "https://[2606:4700::1111]/",
  ])
    assert.equal(checkAddress(address), undefined, address)
})

test("explains why an address can't be used", () => {
  const cases = {
    "full web address": ["", "orders.example.com", "ftp://example.com"],
    "private network": [
      "http://192.168.1.20/webhooks",
      "http://127.0.0.1",
      "https://0x7f.1/",
      "https://10.0.0.1",
      "https://172.16.0.1",
      "https://169.254.169.254",
      "https://localhost:3000",
      "http://[::1]",
      "https://[::ffff:127.0.0.1]",
    ],
    "isn’t secure": ["http://example.com/webhooks"],
  }
  for (const [message, addresses] of Object.entries(cases))
    for (const address of addresses)
      assert.match(checkAddress(address) ?? "", new RegExp(message), address)
})
