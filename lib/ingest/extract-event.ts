import { randomUUID } from "node:crypto";

export interface ExtractedEvent {
  externalId: string;
  type: string;
  customerRef: string | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return null;
  // Postgres text can't hold a NUL character, so it would refuse the whole event.
  const text = value.replaceAll("\0", "");
  return text.trim() ? text : null;
}

export function extractEvent(
  sourceSlug: string,
  rawBody: string,
  headers: Headers
): ExtractedEvent {
  let parsed: Record<string, unknown> | null = null;
  let validJson = false;

  try {
    const json: unknown = JSON.parse(rawBody);
    parsed = asRecord(json);
    validJson = true;
  } catch {
    validJson = false;
  }

  let externalId: string | null = null;
  let type: string | null = null;
  let customerRef: string | null = null;

  if (sourceSlug === "stripe") {
    externalId = asNonEmptyString(parsed?.id);
    type = asNonEmptyString(parsed?.type);
    const data = asRecord(parsed?.data);
    const obj = asRecord(data?.object);
    customerRef =
      asNonEmptyString(obj?.customer) ??
      asNonEmptyString(obj?.receipt_email) ??
      null;
  } else if (sourceSlug === "shopify") {
    // The body's id is the order's, shared by every event about that order.
    externalId = asNonEmptyString(headers.get("x-shopify-webhook-id"));
    type =
      asNonEmptyString(headers.get("x-shopify-topic")) ??
      asNonEmptyString(parsed?.topic);
    const customer = asRecord(parsed?.customer);
    customerRef =
      asNonEmptyString(customer?.email) ??
      asNonEmptyString(customer?.id) ??
      null;
  } else if (sourceSlug === "github") {
    externalId = asNonEmptyString(headers.get("x-github-delivery"));
    type = asNonEmptyString(headers.get("x-github-event"));
    customerRef = null;
  }

  if (!type) {
    type = validJson ? "unknown" : "raw/unparsed";
  }

  return {
    externalId: externalId ?? randomUUID(),
    type,
    customerRef,
  };
}
