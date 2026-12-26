import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

const MAX_RESPONSE_BYTES = 4_096;

const notPublic = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) {
  notPublic.addSubnet(network, prefix);
}
// Parts of the public IPv6 range that are reserved or wrap an IPv4 address.
for (const [network, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]] as const) {
  notPublic.addSubnet(network, prefix, "ipv6");
}
const publicIpv6 = new BlockList();
publicIpv6.addSubnet("2000::", 3, "ipv6");

export function isPublicAddress(address: string) {
  if (isIP(address) === 4) return !notPublic.check(address);
  return publicIpv6.check(address, "ipv6") && !notPublic.check(address, "ipv6");
}

export class BlockedAddressError extends Error { }

// Runs as part of connecting, so DNS can't change between the check and the request.
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "");
    if (!addresses.every(({ address }) => isPublicAddress(address))) {
      return callback(new BlockedAddressError(`${hostname} is on a private network`), "");
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/**
 * Sends one POST and never follows a redirect. Only `allowPrivate` skips the
 * address checks: use it for our built-in apps, never for an address a user typed.
 */
export async function safeFetch(
  address: string,
  options: {
    allowPrivate: boolean;
    timeoutMs: number;
    headers: Record<string, string>;
    body: string;
  }
) {
  const url = new URL(address);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!options.allowPrivate) {
    if (url.protocol !== "https:") throw new BlockedAddressError("The address must use https");
    if (url.username || url.password) {
      throw new BlockedAddressError("The address can't contain a username or password");
    }
    // Node skips `lookup` when the host is already an IP address.
    if (isIP(host) && !isPublicAddress(host)) {
      throw new BlockedAddressError(`${host} is on a private network`);
    }
  }

  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    let answered = false;
    const request = (url.protocol === "https:" ? https : http).request(url, {
      method: "POST",
      headers: options.headers,
      // A new connection each time: a kept one can close under us and look like a failure.
      agent: false,
      lookup: options.allowPrivate ? undefined : publicLookup,
      signal: AbortSignal.timeout(options.timeoutMs),
    });
    request.on("response", async (response) => {
      answered = true;
      const chunks: Buffer[] = [];
      let size = 0;
      try {
        for await (const chunk of response) {
          chunks.push(chunk);
          size += chunk.length;
          if (size >= MAX_RESPONSE_BYTES) break;
        }
      } catch {
        // The status already says how it went, so a cut-off body doesn't matter.
      }
      resolve({
        status: response.statusCode!,
        body: Buffer.concat(chunks).subarray(0, MAX_RESPONSE_BYTES).toString("utf8"),
      });
    });
    request.on("error", (error) => {
      if (!answered) reject(error);
    });
    request.on("close", () => {
      if (!answered) reject(new Error("The connection closed without an answer"));
    });
    request.end(options.body);
  });
}
