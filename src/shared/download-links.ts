import type { ReleaseType } from './types'

const DIRECT_FILE_PATTERN = /\.(?:rar|zip|7z|exe|iso|tar|gz|bz2|xz|bin|dmg|torrent)(?:[?#]|$)/i

const INSTALLER_TITLE_HINT = /\b(?:repack|installer|setup|install)\b/i
const INSTALLER_FILE_HINT = /(?:^|[/\\_. -])(?:setup|install(?:er)?|repack)(?:[._ -]|$)/i
const ARCHIVE_FILE_PATTERN = /\.(?:rar|zip|7z)(?:[?#]|$)/i

/**
 * Hosts whose public file page is a normal page the user has to drive: a
 * countdown, a CAPTCHA, or a free-account login. These are deliberately not
 * automated.
 */
const MANUAL_HOSTS = new Set([
  '1fichier.com',
  'gofile.io',
  'megadb.net',
  'vikingfile.com',
  'vik1ngfile.site',
  'vik1ngfile.com',
  'datanodes.to'
])

/** Hosts verified to hand a real file to a plain HTTP client. */
const AUTOMATIC_HOSTS = new Set(['bzzhr.to', 'buzzheavier.com'])

function httpHost(uri: string): string | null {
  try {
    const parsed = new URL(uri)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return null
  }
}

/** True when the URI points straight at a file (or magnet), not a landing page. */
export function isDirectDownloadUri(uri: string): boolean {
  if (/^magnet:/i.test(uri)) return true

  try {
    const parsed = new URL(uri)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    return DIRECT_FILE_PATTERN.test(parsed.pathname)
  } catch {
    return false
  }
}

/** True when the URI should be handed to the torrent engine. */
export function isTorrentUri(uri: string): boolean {
  return /^magnet:/i.test(uri) || /\.torrent(?:[?#]|$)/i.test(uri)
}

function uriPathname(uri: string): string {
  if (/^magnet:/i.test(uri)) return uri
  try {
    const pathname = new URL(uri).pathname
    try {
      return decodeURIComponent(pathname)
    } catch {
      return pathname
    }
  } catch {
    return uri
  }
}

/**
 * Reads an explicit manifest release type. Explicit values always win over
 * filename/title guesses.
 */
export function parseReleaseType(value: unknown): ReleaseType | null {
  if (typeof value !== 'string') return null
  const text = value.trim().toLowerCase()
  if (!text) return null
  if (['preinstalled', 'pre-installed', 'portable', 'archive', 'zip'].includes(text)) {
    return 'preinstalled'
  }
  if (['repack', 'installer', 'setup', 'exe'].includes(text)) return 'repack'
  return null
}

/**
 * Infers a release type from title and filename hints. A bare `.exe` is
 * ambiguous: portable games ship as a single executable, so only installer
 * names (setup/installer) or explicit repack markers make an entry a repack.
 */
export function inferReleaseTypeFromHints(
  title: string,
  uris: readonly string[]
): ReleaseType {
  if (INSTALLER_TITLE_HINT.test(title)) return 'repack'
  if (uris.some((uri) => INSTALLER_FILE_HINT.test(uriPathname(uri)))) return 'repack'
  return 'preinstalled'
}

/**
 * Release semantics implied by a URI. Returns null when the URI is ambiguous
 * (a magnet, a landing page, or a plain `.exe` that may be portable).
 */
export function uriReleaseType(uri: string): ReleaseType | null {
  if (isTorrentUri(uri)) return null
  const pathname = uriPathname(uri)
  if (INSTALLER_FILE_HINT.test(pathname)) return 'repack'
  if (ARCHIVE_FILE_PATTERN.test(pathname)) return 'preinstalled'
  return null
}

/** True when promoting this URI cannot change the release's semantics. */
export function isUriCompatibleWithRelease(
  uri: string,
  releaseType: ReleaseType | null
): boolean {
  if (!releaseType) return true
  const implied = uriReleaseType(uri)
  return implied === null || implied === releaseType
}

/**
 * Matches the apex host only, so a signed CDN subdomain (for example
 * `store-eu-par-2.gofile.io`) is not mistaken for the file page itself.
 */
export function isManualDownloadUri(uri: string): boolean {
  const host = httpHost(uri)
  return host !== null && MANUAL_HOSTS.has(host)
}

/** True for a provider Ayanami can transfer without showing a page. */
export function isAutomaticDownloadUri(uri: string): boolean {
  if (/^magnet:/i.test(uri)) return true
  const host = httpHost(uri)
  return host !== null && AUTOMATIC_HOSTS.has(host)
}

/**
 * Lower is preferred. Unknown hosts sort last on purpose: a stale or dead
 * mirror must never outrank a working manual page that the user can drive.
 */
export function downloadSourceRank(uri: string): number {
  if (isDirectDownloadUri(uri)) return 0
  if (isAutomaticDownloadUri(uri)) return 10
  if (isManualDownloadUri(uri)) return 20
  return 30
}

/**
 * Puts the simplest sources to automate first while keeping the catalog order
 * inside each capability tier. Duplicate URIs are removed.
 *
 * When a release type is supplied, URIs whose filename implies different
 * release semantics (for example an installer `.exe` mirror for a preinstalled
 * archive) are kept as fallbacks instead of being promoted above the primary.
 */
export function orderDownloadUris(
  primary: string | null | undefined,
  mirrors: readonly string[] = [],
  releaseType: ReleaseType | null = null
): string[] {
  const seen = new Set<string>()
  const ordered: { uri: string; index: number }[] = []

  for (const candidate of [primary, ...mirrors]) {
    if (typeof candidate !== 'string') continue
    const uri = candidate.trim()
    if (!uri || seen.has(uri)) continue
    seen.add(uri)
    ordered.push({ uri, index: ordered.length })
  }

  ordered.sort((first, second) => {
    const firstCompatible = isUriCompatibleWithRelease(first.uri, releaseType)
    const secondCompatible = isUriCompatibleWithRelease(second.uri, releaseType)
    if (firstCompatible !== secondCompatible) return firstCompatible ? -1 : 1
    return (
      downloadSourceRank(first.uri) - downloadSourceRank(second.uri) ||
      first.index - second.index
    )
  })
  return ordered.map((entry) => entry.uri)
}
