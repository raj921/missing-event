import { createHmac, timingSafeEqual } from "node:crypto";

function safeEqual(expected: string, received: string): boolean {
  const expectedBuf = Buffer.from(expected, "utf8");
  const receivedBuf = Buffer.from(received, "utf8");
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, receivedBuf);
}

function getHeader(headers: Headers, name: string): string | null {
  return headers.get(name) ?? headers.get(name.toLowerCase());
}

export function verifySignature(
  sourceSlug: string,
  rawBody: string,
  headers: Headers,
  secret: string
): boolean {
  if (!secret) return false;

  if (sourceSlug === "github") {
    const sig = getHeader(headers, "x-hub-signature-256");
    if (!sig || !sig.startsWith("sha256=")) return false;
    const expected =
      "sha256=" + createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
    return safeEqual(expected, sig.trim());
  }

  if (sourceSlug === "shopify") {
    const sig = getHeader(headers, "x-shopify-hmac-sha256");
    if (!sig) return false;
    const expected = createHmac("sha256", secret)
      .update(rawBody, "utf8")
      .digest("base64");
    return safeEqual(expected, sig.trim());
  }

  if (sourceSlug === "stripe") {
    const header = getHeader(headers, "stripe-signature");
    if (!header) return false;
    let timestamp = "";
    const signatures: string[] = [];
    for (const part of header.split(",")) {
      const idx = part.indexOf("=");
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (key === "t") timestamp = val;
      if (key === "v1" && val) signatures.push(val);
    }
    if (!timestamp || signatures.length === 0) return false;
    const expected = createHmac("sha256", secret)
      .update(`${timestamp}.${rawBody}`, "utf8")
      .digest("hex");
    return signatures.some((sig) => safeEqual(expected, sig));
  }

  return false;
}

export function signPayload(
  sourceSlug: "stripe" | "shopify" | "github",
  rawBody: string,
  secret: string,
  timestamp = Math.floor(Date.now() / 1000)
): Record<string, string> {
  if (sourceSlug === "github") {
    const digest = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
    return { "x-hub-signature-256": `sha256=${digest}` };
  }
  if (sourceSlug === "shopify") {
    const digest = createHmac("sha256", secret).update(rawBody, "utf8").digest("base64");
    return { "x-shopify-hmac-sha256": digest };
  }
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  return { "stripe-signature": `t=${timestamp},v1=${digest}` };
}
