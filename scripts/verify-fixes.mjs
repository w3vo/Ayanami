// Dependency-free regression checks for the post-B1–B29 fixes.
// Run with: node scripts/verify-fixes.mjs
// Node 26 strips TypeScript types when importing the .ts modules below.
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

import {
  inferReleaseTypeFromHints,
  isUriCompatibleWithRelease,
  orderDownloadUris,
  parseReleaseType,
  uriReleaseType
} from '../src/shared/download-links.ts'
import {
  onlineStatusBucket,
  onlineStatusMeta,
  resolveOnlineStatus
} from '../src/shared/catalog.ts'
import {
  parseSevenZipListing,
  sevenZipListArgs
} from '../src/main/downloads/sevenzip-listing.ts'

const require = createRequire(import.meta.url)
const { path7za } = require('7zip-bin')

let checks = 0
function check(name, fn) {
  fn()
  checks += 1
  console.log(`ok ${checks} - ${name}`)
}

console.log('B9 — transport and release type stay consistent')

const landing = 'https://example.com/download/game'
const magnet = 'magnet:?xt=urn:btih:0123456789abcdef&dn=Game'
const installerExe = 'https://cdn.example.com/Game%20Setup.exe'
const portableExe = 'https://cdn.example.com/Game.exe'
const archiveZip = 'https://cdn.example.com/Game.zip'

check('a magnet may be promoted above a landing page', () => {
  const ordered = orderDownloadUris(landing, [magnet], 'preinstalled')
  assert.equal(ordered[0], magnet)
  assert.equal(uriReleaseType(magnet), null)
  assert.equal(isUriCompatibleWithRelease(magnet, 'preinstalled'), true)
})

check('a preinstalled archive never replaces a repack installer', () => {
  const ordered = orderDownloadUris(installerExe, [archiveZip], 'repack')
  assert.equal(ordered[0], installerExe)
  assert.equal(isUriCompatibleWithRelease(archiveZip, 'repack'), false)
})

check('a repack archive mirror is not promoted above the landing page', () => {
  const ordered = orderDownloadUris(landing, [archiveZip], 'repack')
  assert.equal(ordered[0], landing)
})

check('an installer mirror is promoted for a repack release', () => {
  const ordered = orderDownloadUris(landing, [installerExe], 'repack')
  assert.equal(ordered[0], installerExe)
})

check('a portable .exe remains a preinstalled primary', () => {
  const ordered = orderDownloadUris(portableExe, [archiveZip], 'preinstalled')
  assert.equal(ordered[0], portableExe)
})

console.log('B16 — only installer hints imply repack')

check('a bare portable .exe is preinstalled', () => {
  assert.equal(inferReleaseTypeFromHints('Portal 2', [portableExe]), 'preinstalled')
})

check('a repack title makes the .exe a repack', () => {
  assert.equal(inferReleaseTypeFromHints('Portal 2 Repack', [portableExe]), 'repack')
})

check('setup/installer filenames make the .exe a repack', () => {
  assert.equal(inferReleaseTypeFromHints('Portal 2', [installerExe]), 'repack')
  assert.equal(
    inferReleaseTypeFromHints('Portal 2', ['https://cdn.example.com/Game-Installer.exe']),
    'repack'
  )
})

check('an explicit manifest release type wins', () => {
  assert.equal(parseReleaseType('exe'), 'repack')
  assert.equal(parseReleaseType('portable'), 'preinstalled')
  assert.equal(parseReleaseType(''), null)
})

console.log('B28 — one online precedence rule')

const offline = {
  onlineStatus: 'offline',
  onlineCheckedAt: null,
  onlineByKeyword: false
}

check('online-fix wins over a title keyword', () => {
  assert.equal(
    resolveOnlineStatus({ ...offline, onlineStatus: 'online-fix', onlineByKeyword: true }),
    'online-fix'
  )
  assert.equal(
    onlineStatusMeta({ ...offline, onlineStatus: 'online-fix', onlineByKeyword: true }).label,
    'Online-Fix Available'
  )
})

check('a keyword-only title is online and not pending', () => {
  assert.equal(resolveOnlineStatus({ ...offline, onlineByKeyword: true }), 'keyword')
  assert.equal(onlineStatusBucket({ ...offline, onlineByKeyword: true }), 'online')
  assert.equal(onlineStatusMeta({ ...offline, onlineByKeyword: true }).label, 'Online Play')
})

check('an unchecked title without signals is pending, then offline', () => {
  assert.equal(onlineStatusBucket(offline), 'unchecked')
  assert.equal(
    onlineStatusBucket({ ...offline, onlineCheckedAt: '2026-01-01T00:00:00.000Z' }),
    'offline'
  )
})

console.log('B25 — 7-Zip listing parser')

function run7z(args, cwd) {
  const result = spawnSync(path7za, args, { cwd, encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`7za failed: ${result.stderr || result.stdout}`)
  }
  return result.stdout
}

const workspace = mkdtempSync(join(tmpdir(), 'ayanami-7z-'))
try {
  const spacedDir = join(workspace, 'space dir')
  mkdirSync(spacedDir)
  writeFileSync(join(spacedDir, 'hello world.txt'), 'hello')
  const archivePath = join(spacedDir, 'sample archive.7z')
  const create = spawnSync(path7za, ['a', archivePath, join(spacedDir, 'hello world.txt')])
  assert.equal(create.status, 0, 'could not create the test archive')

  check('absolute path with spaces lists the real entry', () => {
    const output = run7z(sevenZipListArgs(archivePath), workspace)
    const listing = parseSevenZipListing(output, archivePath)
    assert.equal(listing.hasLink, false)
    assert.deepEqual(listing.entries, ['hello world.txt'])
  })

  check('relative archive path is handled', () => {
    const relativeArchive = relative(workspace, archivePath)
    const output = run7z(sevenZipListArgs(relativeArchive), workspace)
    const listing = parseSevenZipListing(output, archivePath)
    assert.deepEqual(listing.entries, ['hello world.txt'])
  })

  check('Windows casing differences do not confuse the header skip', () => {
    const output = run7z(sevenZipListArgs(archivePath), workspace)
    const listing = parseSevenZipListing(output, archivePath.toUpperCase())
    assert.deepEqual(listing.entries, ['hello world.txt'])
  })

  check('no-separator (-ba) output skips only the archive header', () => {
    const output = [
      `Path = ${archivePath}`,
      'Type = 7z',
      'Physical Size = 123',
      '',
      'Path = hello world.txt',
      'Size = 5',
      ''
    ].join('\n')
    const listing = parseSevenZipListing(output, archivePath)
    assert.deepEqual(listing.entries, ['hello world.txt'])
  })

  check('link entries are reported', () => {
    const output = [
      '----------',
      'Path = link.txt',
      'Symbolic Link = target.txt',
      ''
    ].join('\n')
    const listing = parseSevenZipListing(output, archivePath)
    assert.equal(listing.hasLink, true)
    assert.deepEqual(listing.entries, [])
  })
} finally {
  rmSync(workspace, { recursive: true, force: true })
}

console.log(`\n${checks} checks passed`)
