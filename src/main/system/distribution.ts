// How this copy of GameMate was installed: from the Microsoft Store (an MSIX package, which the
// Store keeps up to date), with GameMate's own installer from GitHub (which updates itself), or
// not at all (running from source).
export type Distribution = 'store' | 'installer' | 'source'

export function distributionOf(where: { packaged: boolean; windowsStore: boolean }): Distribution {
  if (!where.packaged) return 'source'
  return where.windowsStore ? 'store' : 'installer'
}
