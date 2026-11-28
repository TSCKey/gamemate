// A small memory for things fetched from the web or read from disk: it holds a limited number of
// entries, and forgets each after a while. A plain Map with an expiry checked on reading keeps
// every entry that is never asked for again, for as long as GameMate runs.
//
// Each entry can have its own lifetime (news for minutes, wiki pages for hours), and the cache
// can also be bounded by the total size of what it holds (for example the length of page texts),
// so a few huge entries can't fill memory either.
export class BoundedCache<V> {
  private readonly entries = new Map<string, { at: number; ttl: number; size: number; value: V }>()
  private used = 0

  constructor(
    private readonly max: number,
    private readonly ttlMs = Infinity,
    private readonly limit?: { maxSize: number; sizeOf: (value: V) => number }
  ) {}

  private fresh(entry: { at: number; ttl: number }): boolean {
    return Date.now() - entry.at < entry.ttl
  }

  private remove(key: string): void {
    const entry = this.entries.get(key)
    if (!entry) return
    this.used -= entry.size
    this.entries.delete(key)
  }

  has(key: string): boolean {
    const entry = this.entries.get(key)
    if (entry && !this.fresh(entry)) this.remove(key)
    return this.entries.has(key)
  }

  get(key: string): V | undefined {
    if (!this.has(key)) return undefined
    const entry = this.entries.get(key)!
    // Most recently used goes last, so the first entry is the one unused the longest.
    this.entries.delete(key)
    this.entries.set(key, entry)
    return entry.value
  }

  // ttlMs: this entry's own lifetime, instead of the cache's.
  set(key: string, value: V, ttlMs = this.ttlMs): void {
    for (const [k, entry] of this.entries) if (!this.fresh(entry)) this.remove(k)
    this.remove(key)
    const size = this.limit ? Math.max(0, this.limit.sizeOf(value)) : 0
    // Something bigger than the whole cache isn't kept at all.
    if (this.limit && size > this.limit.maxSize) return
    this.entries.set(key, { at: Date.now(), ttl: ttlMs, size, value })
    this.used += size
    while (this.entries.size > this.max || (this.limit && this.used > this.limit.maxSize)) {
      this.remove(this.entries.keys().next().value as string)
    }
  }

  delete(key: string): void {
    this.remove(key)
  }

  clear(): void {
    this.entries.clear()
    this.used = 0
  }

  // The keys and values still fresh, least recently used first.
  entriesFresh(): [string, V][] {
    return [...this.entries]
      .filter(([, entry]) => this.fresh(entry))
      .map(([key, entry]) => [key, entry.value])
  }

  get size(): number {
    return this.entries.size
  }

  // The total size of what is kept, as measured by the size limit (0 without one).
  get totalSize(): number {
    return this.used
  }
}
