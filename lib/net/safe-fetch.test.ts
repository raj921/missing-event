import assert from "node:assert/strict";
import { test } from "node:test";

import { BlockedAddressError, isPublicAddress, safeFetch } from "./safe-fetch.ts";

test("only public addresses count as public", () => {
  for (const address of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "2606:4700::1111"])
    assert(isPublicAddress(address), address);
  for (const address of [
    "0.0.0.0", "10.0.0.1", "100.64.0.1", "127.0.0.1", "169.254.169.254",
    "172.31.255.255", "192.168.1.1", "224.0.0.1", "255.255.255.255",
    "::", "::1", "fc00::1", "fe80::1", "ff02::1", "2001:db8::1",
    "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::a00:1", "2002:7f00:1::",
  ])
    assert(!isPublicAddress(address), address);
});

test("refuses unsafe addresses before connecting", async () => {
  for (const address of [
    "https://169.254.169.254/",
    "https://[::1]/",
    "https://0x7f.1/",
    "https://localhost/",
    "https://user:pass@example.com/",
    "http://example.com/",
  ])
    await assert.rejects(
      safeFetch(address, { allowPrivate: false, timeoutMs: 1_000, headers: {}, body: "" }),
      BlockedAddressError,
      address
    );
});
