// Which web addresses GameMate may fetch on its own (a search result, a redirect): public HTTPS
// pages only. Local and private addresses (the player's own PC, their router, other devices on
// their network, cloud metadata services) are refused, by name and again after the name is
// looked up, so a page or a redirect can't point GameMate at them.
import { lookup } from 'dns/promises'
import { isIP } from 'net'

export class UnsafeUrlError extends Error {}

// IPv4 ranges that are not the public internet.
const PRIVATE_V4: [number, number][] = [
  [0x00000000, 8], // 0.0.0.0/8 "this network"
  [0x0a000000, 8], // 10.0.0.0/8
  [0x64400000, 10], // 100.64.0.0/10 carrier-grade NAT
  [0x7f000000, 8], // 127.0.0.0/8 loopback
  [0xa9fe0000, 16], // 169.254.0.0/16 link-local, cloud metadata
  [0xac100000, 12], // 172.16.0.0/12
  [0xc0000000, 24], // 192.0.0.0/24
  [0xc0000200, 24], // 192.0.2.0/24 documentation
  [0xc0a80000, 16], // 192.168.0.0/16
  [0xc6120000, 15], // 198.18.0.0/15 benchmarking
  [0xc6336400, 24], // 198.51.100.0/24 documentation
  [0xcb007100, 24], // 203.0.113.0/24 documentation
  [0xe0000000, 4], // 224.0.0.0/4 multicast
  [0xf0000000, 4] // 240.0.0.0/4 reserved, broadcast
]

function v4Number(ip: string): number {
  return ip.split('.').reduce((n, part) => (n << 8) + Number(part), 0) >>> 0
}

export function isPrivateAddress(ip: string): boolean {
  const kind = isIP(ip)
  if (kind === 4) {
    const n = v4Number(ip)
    return PRIVATE_V4.some(([base, bits]) => n >>> (32 - bits) === base >>> (32 - bits))
  }
  if (kind === 6) {
    const lower = ip.toLowerCase().replace(/^\[|\]$/g, '')
    // An IPv4 address written as IPv6 (::ffff:10.0.0.1) is checked as IPv4.
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower)
    if (mapped) return isPrivateAddress(mapped[1])
    // The same, as URLs write it: ::ffff:a00:1 is 10.0.0.1.
    const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(lower)
    if (hex) {
      const high = parseInt(hex[1], 16)
      const low = parseInt(hex[2], 16)
      return isPrivateAddress(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`)
    }
    return (
      lower === '::' ||
      lower === '::1' ||
      /^f[cd]/.test(lower) || // fc00::/7 unique local
      /^fe[89ab]/.test(lower) || // fe80::/10 link-local
      /^ff/.test(lower) || // multicast
      /^2001:db8:/.test(lower) || // documentation
      /^64:ff9b:/.test(lower) // NAT64, may reach IPv4 private space
    )
  }
  return true
}

const LOCAL_NAMES =
  /(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|test|invalid|example|onion)$/i

// Checks an address without looking it up: HTTPS, the default port, no user name or password,
// and a public-looking host name.
export function checkUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new UnsafeUrlError('not a web address')
  }
  if (url.protocol !== 'https:') throw new UnsafeUrlError('only https addresses are fetched')
  if (url.username || url.password) throw new UnsafeUrlError('addresses with a login are refused')
  if (url.port && url.port !== '443') throw new UnsafeUrlError('only the standard port is used')
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!host || (!host.includes('.') && !isIP(host))) throw new UnsafeUrlError('not a public host')
  if (LOCAL_NAMES.test(host)) throw new UnsafeUrlError('local host names are refused')
  if (isIP(host) && isPrivateAddress(host))
    throw new UnsafeUrlError('private addresses are refused')
  return url
}

export type Resolver = (host: string) => Promise<string[]>

const systemResolver: Resolver = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map((a) => a.address)

// Checks an address and every IP address its name points to.
export async function checkPublicUrl(
  raw: string,
  resolve: Resolver = systemResolver
): Promise<URL> {
  const url = checkUrl(raw)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host)) return url
  let addresses: string[]
  try {
    addresses = await resolve(host)
  } catch {
    throw new UnsafeUrlError(`${host} couldn't be found`)
  }
  if (!addresses.length || addresses.some(isPrivateAddress)) {
    throw new UnsafeUrlError(`${host} points to a private address`)
  }
  return url
}
