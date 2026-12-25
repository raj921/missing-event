const privateHost =
  /^(localhost|.+\.(localhost|local|internal)|(0|10|127)(\.\d+){3}|192\.168(\.\d+){2}|169\.254(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|\[(::|f[cde]).*\])$/

/** Returns what is wrong with an app's address, or undefined if it is fine. */
// shortcut: only reads the text of the address, the server check in plan 06 also looks up where a name points.
export function checkAddress(address: string) {
  const url = URL.parse(address.trim())
  if (!url || !/^https?:$/.test(url.protocol))
    return "This isn’t a full web address. Use one like https://shop.example.com/webhooks."
  if (privateHost.test(url.hostname))
    return "This address is on a private network, so we can’t reach it. Use a public https address."
  if (url.protocol === "http:")
    return "This address isn’t secure. Use one that starts with https://."
}
