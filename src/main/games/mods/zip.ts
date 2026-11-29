// Reads files out of a zip archive (a mod's .jar) without unpacking it: only the central directory
// (the list of files at the end) and the files asked for are read, so a 50 MB jar costs a few
// small reads. Archives come from the internet: every size and offset is checked, and anything
// unusual (encryption, other compression, sizes past the limits) makes that file unreadable
// rather than crashing. Kept free of Electron so it can be tested on its own.
import { open, type FileHandle } from 'fs/promises'
import { inflateRaw } from 'zlib'
import { promisify } from 'util'

const inflate = promisify(inflateRaw)

// Where the bytes come from: a file on disk, or a jar inside a jar held in memory.
export interface ZipSource {
  size: number
  read: (position: number, length: number) => Promise<Buffer>
  close?: () => Promise<void>
}

export interface ZipEntry {
  name: string
  // 0 = stored, 8 = deflated; anything else is skipped.
  method: number
  compressedSize: number
  size: number
  // Where the entry's local header starts.
  offset: number
  encrypted: boolean
}

export class ZipError extends Error {}

const EOCD = 0x06054b50
const ZIP64_LOCATOR = 0x07064b50
const ZIP64_EOCD = 0x06064b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50
// The end record and its longest comment.
const TAIL = 22 + 0xffff
// A central directory larger than this is not a mod (the biggest mods list ~30,000 files).
const MAX_DIRECTORY = 32 * 1024 * 1024
const MAX_ENTRIES = 200_000

export async function fileSource(path: string): Promise<ZipSource> {
  const handle: FileHandle = await open(path, 'r')
  const { size } = await handle.stat()
  return {
    size,
    read: async (position, length) => {
      const buffer = Buffer.alloc(length)
      const { bytesRead } = await handle.read(buffer, 0, length, position)
      return bytesRead === length ? buffer : buffer.subarray(0, bytesRead)
    },
    close: () => handle.close()
  }
}

export function bufferSource(buffer: Buffer): ZipSource {
  return {
    size: buffer.length,
    read: async (position, length) => buffer.subarray(position, position + length)
  }
}

// 64-bit numbers in zip64 records; anything past 2^53 is not a real offset.
function u64(buffer: Buffer, at: number): number {
  const value = buffer.readBigUInt64LE(at)
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new ZipError('zip64 value out of range')
  return Number(value)
}

interface Directory {
  offset: number
  size: number
  count: number
}

async function findDirectory(source: ZipSource): Promise<Directory> {
  const tailLength = Math.min(source.size, TAIL)
  if (tailLength < 22) throw new ZipError('too small to be a zip')
  const tailStart = source.size - tailLength
  const tail = await source.read(tailStart, tailLength)
  let at = -1
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === EOCD) {
      at = i
      break
    }
  }
  if (at < 0) throw new ZipError('no end of central directory')
  let count = tail.readUInt16LE(at + 10)
  let size = tail.readUInt32LE(at + 12)
  let offset = tail.readUInt32LE(at + 16)
  if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
    // Zip64: a locator just before the end record points to the 64-bit end record.
    const locatorAt = at - 20
    if (locatorAt < 0 || tail.readUInt32LE(locatorAt) !== ZIP64_LOCATOR) {
      throw new ZipError('zip64 locator missing')
    }
    const recordAt = u64(tail, locatorAt + 8)
    const record = await source.read(recordAt, 56)
    if (record.length < 56 || record.readUInt32LE(0) !== ZIP64_EOCD) {
      throw new ZipError('zip64 end record missing')
    }
    count = u64(record, 32)
    size = u64(record, 40)
    offset = u64(record, 48)
  }
  if (offset + size > source.size || size > MAX_DIRECTORY || count > MAX_ENTRIES) {
    throw new ZipError('central directory out of range')
  }
  return { offset, size, count }
}

// Every file in the archive (folders left out).
export async function listEntries(source: ZipSource): Promise<ZipEntry[]> {
  const directory = await findDirectory(source)
  const data = await source.read(directory.offset, directory.size)
  const entries: ZipEntry[] = []
  let at = 0
  while (at + 46 <= data.length && entries.length < directory.count) {
    if (data.readUInt32LE(at) !== CENTRAL) break
    const flags = data.readUInt16LE(at + 8)
    const method = data.readUInt16LE(at + 10)
    let compressedSize = data.readUInt32LE(at + 20)
    let size = data.readUInt32LE(at + 24)
    const nameLength = data.readUInt16LE(at + 28)
    const extraLength = data.readUInt16LE(at + 30)
    const commentLength = data.readUInt16LE(at + 32)
    let offset = data.readUInt32LE(at + 42)
    const nameEnd = at + 46 + nameLength
    if (nameEnd + extraLength > data.length) break
    // Names are UTF-8 when bit 11 is set; mods are nearly always plain ASCII either way.
    const name = data.toString(flags & 0x800 ? 'utf8' : 'latin1', at + 46, nameEnd)
    if (size === 0xffffffff || compressedSize === 0xffffffff || offset === 0xffffffff) {
      // Zip64 sizes and offset, in that order, for the fields that overflowed.
      let extra = nameEnd
      const extraEnd = nameEnd + extraLength
      while (extra + 4 <= extraEnd) {
        const id = data.readUInt16LE(extra)
        const length = data.readUInt16LE(extra + 2)
        if (id === 0x0001) {
          let field = extra + 4
          const fieldEnd = Math.min(field + length, extraEnd)
          if (size === 0xffffffff && field + 8 <= fieldEnd) {
            size = u64(data, field)
            field += 8
          }
          if (compressedSize === 0xffffffff && field + 8 <= fieldEnd) {
            compressedSize = u64(data, field)
            field += 8
          }
          if (offset === 0xffffffff && field + 8 <= fieldEnd) offset = u64(data, field)
          break
        }
        extra += 4 + length
      }
    }
    if (!name.endsWith('/')) {
      entries.push({ name, method, compressedSize, size, offset, encrypted: (flags & 1) === 1 })
    }
    at = nameEnd + extraLength + commentLength
  }
  return entries
}

// The file's bytes, or null when it can't be read safely (too big, encrypted, unknown
// compression, damaged). maxBytes bounds what one file may take in memory.
export async function readEntry(
  source: ZipSource,
  entry: ZipEntry,
  maxBytes = 4 * 1024 * 1024
): Promise<Buffer | null> {
  if (entry.encrypted || entry.size > maxBytes || entry.compressedSize > maxBytes * 2) return null
  if (entry.method !== 0 && entry.method !== 8) return null
  if (entry.offset + 30 > source.size) return null
  const header = await source.read(entry.offset, 30)
  if (header.length < 30 || header.readUInt32LE(0) !== LOCAL) return null
  const start = entry.offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28)
  if (start + entry.compressedSize > source.size) return null
  const raw = await source.read(start, entry.compressedSize)
  if (raw.length < entry.compressedSize) return null
  if (entry.method === 0) return raw
  try {
    // maxOutputLength stops a "zip bomb" from inflating past what the directory promised.
    const out = await inflate(raw, { maxOutputLength: Math.max(1, entry.size) })
    return out.length === entry.size ? out : null
  } catch {
    return null
  }
}

// Reads many files with few reads: entries close together in the archive are fetched in one
// read and cut apart, since a mod's recipes are thousands of tiny files side by side.
export async function readEntries(
  source: ZipSource,
  entries: ZipEntry[],
  onEntry: (entry: ZipEntry, data: Buffer) => void | Promise<void>,
  { maxBytes = 4 * 1024 * 1024, chunk = 2 * 1024 * 1024, gap = 64 * 1024 } = {}
): Promise<number> {
  const sorted = entries
    .filter((e) => !e.encrypted && (e.method === 0 || e.method === 8) && e.size <= maxBytes)
    .sort((a, b) => a.offset - b.offset)
  let failed = 0
  let i = 0
  while (i < sorted.length) {
    // A run of entries that fit one read: each one's data ends before the next starts, so the
    // run ends past the last entry's data (local headers are at most 30 + 2 × 65,535 bytes).
    const first = sorted[i]
    let j = i
    const endOf = (e: ZipEntry): number => e.offset + 30 + 0x1ffff + e.compressedSize
    let end = Math.min(source.size, endOf(first))
    while (j + 1 < sorted.length) {
      const next = sorted[j + 1]
      const nextEnd = Math.min(source.size, endOf(next))
      if (next.offset - end > gap || nextEnd - first.offset > chunk) break
      end = Math.max(end, nextEnd)
      j++
    }
    const run = sorted.slice(i, j + 1)
    i = j + 1
    if (run.length === 1) {
      const data = await readEntry(source, first, maxBytes).catch(() => null)
      if (data) await onEntry(first, data)
      else failed++
      continue
    }
    const block = await source.read(first.offset, end - first.offset)
    for (const entry of run) {
      const data = await fromBlock(block, first.offset, entry).catch(() => null)
      if (data) await onEntry(entry, data)
      else failed++
    }
  }
  return failed
}

async function fromBlock(block: Buffer, base: number, entry: ZipEntry): Promise<Buffer | null> {
  const at = entry.offset - base
  if (at + 30 > block.length || block.readUInt32LE(at) !== LOCAL) return null
  const start = at + 30 + block.readUInt16LE(at + 26) + block.readUInt16LE(at + 28)
  if (start + entry.compressedSize > block.length) return null
  const raw = block.subarray(start, start + entry.compressedSize)
  if (entry.method === 0) return Buffer.from(raw)
  try {
    const out = await inflate(raw, { maxOutputLength: Math.max(1, entry.size) })
    return out.length === entry.size ? out : null
  } catch {
    return null
  }
}
