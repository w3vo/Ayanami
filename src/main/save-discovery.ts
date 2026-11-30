import { existsSync, readdirSync, statSync } from 'fs'
import { dirname, join } from 'path'
import { homedir } from 'os'
import type { Game, SaveFolderCandidate } from '../shared/types'

function candidate(path: string, score: number, reason: string): SaveFolderCandidate {
  let exists = false
  try {
    exists = existsSync(path) && statSync(path).isDirectory()
  } catch {
    exists = false
  }
  return { path, exists, score, reason }
}

/**
 * Searches the common save locations listed in the spec and returns ranked
 * candidates (existing folders first). Nothing is written; the caller decides.
 */
export function discoverSaveFolders(game: Game): SaveFolderCandidate[] {
  const home = homedir()
  const publicRoot = process.env.PUBLIC?.trim() || join('C:\\', 'Users', 'Public')
  const exeDir = game.exePath ? dirname(game.exePath) : null
  const title = game.title.trim()
  const publisher = (game.publisher ?? '').split(',')[0]?.trim() || title
  const appId = game.steamAppId

  const results: SaveFolderCandidate[] = []

  // 1. Goldberg SteamEmu Saves\<AppID>\remote
  if (appId) {
    results.push(
      candidate(
        join(home, 'AppData', 'Roaming', 'Goldberg SteamEmu Saves', String(appId), 'remote'),
        10,
        'Goldberg SteamEmu remote save folder'
      )
    )
  }

  // 2. %PUBLIC%\Documents\Steam\RUNE\<AppID>\remote
  if (appId) {
    results.push(
      candidate(
        join(publicRoot, 'Documents', 'Steam', 'RUNE', String(appId), 'remote'),
        20,
        'RUNE remote save folder'
      )
    )
  }

  // 3. Documents\My Games\<Game>
  results.push(
    candidate(join(home, 'Documents', 'My Games', title), 30, 'My Games folder')
  )
  // also try a normalized folder name (no spaces) just in case
  const noSpaces = title.replace(/\s+/g, '')
  if (noSpaces !== title) {
    results.push(
      candidate(join(home, 'Documents', 'My Games', noSpaces), 35, 'My Games folder (no spaces)')
    )
  }

  // 4. C:\Users\<user>\Saved Games\<Publisher_or_Game>
  results.push(
    candidate(join(home, 'Saved Games', publisher), 40, 'Saved Games (publisher)')
  )
  if (publisher !== title) {
    results.push(
      candidate(join(home, 'Saved Games', title), 45, 'Saved Games (title)')
    )
  }

  // 5. <game directory>/Save(s)
  if (exeDir) {
    for (const name of ['Saves', 'Save', 'saves', 'save']) {
      results.push(candidate(join(exeDir, name), 50, `${name} folder next to the executable`))
    }
    // also scan exeDir for any folder containing "save"
    try {
      for (const entry of readdirSync(exeDir, { withFileTypes: true })) {
        if (entry.isDirectory() && /save/i.test(entry.name)) {
          results.push(candidate(join(exeDir, entry.name), 55, 'Save folder next to the executable'))
        }
      }
    } catch {
      // ignore
    }
  }

  // dedupe by path, keep lowest score
  const byPath = new Map<string, SaveFolderCandidate>()
  for (const c of results) {
    const existing = byPath.get(c.path.toLowerCase())
    if (!existing || c.score < existing.score) byPath.set(c.path.toLowerCase(), c)
  }

  return [...byPath.values()].sort((a, b) => {
    if (a.exists !== b.exists) return a.exists ? -1 : 1
    return a.score - b.score
  })
}