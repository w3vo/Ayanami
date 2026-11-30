import { basename, resolve } from 'path'

export interface SevenZipListing {
  entries: string[]
  hasLink: boolean
}

/** Arguments for a machine-readable 7-Zip listing. */
export function sevenZipListArgs(archivePath: string): string[] {
  return ['l', '-slt', '-sccUTF-8', archivePath]
}

interface ListingBlock {
  path: string | null
  linked: boolean
}

/**
 * True when a path names the archive itself. 7-Zip may echo an absolute path,
 * a relative path, or only the file name, and Windows paths are case-insensitive.
 */
function isArchiveHeaderPath(path: string, archivePath: string): boolean {
  const folded = path.trim().toLowerCase()
  if (!folded) return false
  if (folded === basename(archivePath).toLowerCase()) return true
  try {
    return resolve(folded) === resolve(archivePath).toLowerCase()
  } catch {
    return false
  }
}

/**
 * Parses `7z l -slt` output. Blocks before the `----------` separator are the
 * archive header; with no separator (for example `-ba` output) only a block
 * that names the archive itself is skipped. Link entries are reported so the
 * caller can refuse the archive before extracting anything.
 */
export function parseSevenZipListing(
  output: string,
  archivePath: string
): SevenZipListing {
  const blocks: ListingBlock[] = []
  let current: ListingBlock = { path: null, linked: false }
  let separatorIndex: number | null = null

  const flush = (): void => {
    if (current.path !== null || current.linked) blocks.push(current)
    current = { path: null, linked: false }
  }

  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (/^-{4,}$/.test(trimmed)) {
      flush()
      separatorIndex = blocks.length
      continue
    }
    if (!trimmed) {
      flush()
      continue
    }
    const match = /^([^=]+?)\s*=\s?(.*)$/.exec(line)
    if (!match) continue
    const key = match[1].trim()
    if (key === 'Path') current.path = match[2].trim()
    else if (key === 'Symbolic Link' || key === 'Hard Link') current.linked = true
  }
  flush()

  const candidates = separatorIndex === null ? blocks : blocks.slice(separatorIndex)
  const entries: string[] = []
  let hasLink = false

  for (const block of candidates) {
    if (block.path === null) continue
    if (separatorIndex === null && isArchiveHeaderPath(block.path, archivePath)) continue
    if (block.linked) {
      hasLink = true
      continue
    }
    entries.push(block.path)
  }

  return { entries, hasLink }
}
