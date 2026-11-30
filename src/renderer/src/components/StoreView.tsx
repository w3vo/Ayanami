import { useCallback, useEffect, useMemo, useState } from 'react'
import type { JSX, ReactNode } from 'react'
import {
  ONLINE_AVAILABLE_META,
  ONLINE_STATUS_META,
  ONLINE_UNCHECKED_META,
  olderCatalogVersions,
  onlineStatusBucket,
  selectLatestCatalogGames
} from '@shared/catalog'
import { evaluateRequirements } from '@shared/specs'
import type {
  CatalogSnapshot,
  CompatibilityResult,
  CompatibilityTier,
  ImportCatalogResult,
  PopularGamesResult,
  StoreGame
} from '@shared/types'
import { getErrorMessage } from '../lib/errors'
import { formatCount } from '../lib/format'
import { PageHeader } from './PageHeader'
import { COMPATIBILITY_META } from './StoreBadges'
import { StoreGameCard } from './StoreGameCard'
import { StoreGameDetail } from './StoreGameDetail'
import type { ToastTone } from './Toast'
import {
  AlertCircleIcon,
  ChevronDownIcon,
  CloseIcon,
  CpuIcon,
  HardDriveIcon,
  MemoryIcon,
  MonitorIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  SlidersIcon,
  StoreIcon
} from './Icons'
import { Spinner } from './Spinner'

interface StoreViewProps {
  catalogRevision: number
  onCatalogChanged: () => void
  onOpenSettings: () => void
  onScrollTop: () => void
  onToast: (message: string, tone?: ToastTone) => void
}

type OnlineFilter = 'all' | 'online' | 'offline' | 'unchecked'
type SpecFilter = 'all' | CompatibilityTier
type SortMode = 'popular' | 'title' | 'release' | 'added' | 'compatibility'
type CatalogAction = 'import' | 'sample' | null

const PAGE_SIZE = 60

const SORT_OPTIONS: Array<{ value: SortMode; label: string }> = [
  { value: 'popular', label: 'Most played' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'release', label: 'Newest release' },
  { value: 'added', label: 'Recently added' },
  { value: 'compatibility', label: 'Best for your PC' }
]

const TIER_RANK: Record<CompatibilityTier, number> = {
  recommended: 3,
  minimum: 2,
  below: 1,
  unknown: 0
}

const SPEC_FILTERS: CompatibilityTier[] = ['recommended', 'minimum', 'below', 'unknown']

/** Folds punctuation, accents, and spacing so “nier automata” finds “NieR:Automata”. */
function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function matchesToken(token: string, candidate: string): boolean {
  if (candidate === token) return true
  if (candidate.startsWith(token) && token.length >= 2) return true
  if (token.length >= 4 && candidate.includes(token)) return true
  return false
}

/**
 * Returns a relevance score (lower is better) when every query token matches,
 * or null when the game should be filtered out. Titles rank ahead of metadata.
 */
function searchScore(game: StoreGame, normalizedQuery: string, queryTokens: string[]): number | null {
  const normalizedTitle = normalizeSearch(game.title)
  const titleTokens = normalizedTitle.split(' ').filter(Boolean)

  const titleMatches = queryTokens.every((token) =>
    titleTokens.some((candidate) => matchesToken(token, candidate))
  )

  if (titleMatches) {
    let score: number
    if (normalizedTitle === normalizedQuery) score = 0
    else if (normalizedTitle.startsWith(normalizedQuery)) score = 1
    else if (normalizedTitle.includes(normalizedQuery)) score = 2
    else score = 4 + Math.max(0, titleTokens.length - queryTokens.length) * 0.2
    return score
  }

  const metadataTokens = normalizeSearch(
    [game.developer ?? '', game.publisher ?? '', game.genres.join(' '), game.synopsis].join(' ')
  )
    .split(' ')
    .filter(Boolean)
  const metadataMatches = queryTokens.every((token) =>
    metadataTokens.some((candidate) => matchesToken(token, candidate))
  )
  return metadataMatches ? 20 : null
}

function importSummary(result: ImportCatalogResult): string {  const count = formatCount(result.importedCount, 'title')
  const base = result.replaced
    ? `Refreshed “${result.source.name}” — ${count}.`
    : `Added “${result.source.name}” with ${count}.`
  if (result.warnings.length === 0) return base
  return `${base} ${formatCount(result.warnings.length, 'warning')} to review.`
}

function FilterChip({
  active,
  onClick,
  children,
  dotColor,
  title
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  dotColor?: string
  title?: string
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10px] font-medium transition ${
        active
          ? 'border-ayanami-accent/35 bg-ayanami-accent/[0.09] text-ayanami-highlight'
          : 'border-ayanami-line/40 bg-transparent text-ayanami-accent hover:border-ayanami-accent/30 hover:text-ayanami-soft'
      }`}
    >
      {dotColor && (
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: dotColor }}
        />
      )}
      {children}
    </button>
  )
}

function ChipCount({ value, active }: { value: number; active: boolean }): JSX.Element {
  return (
    <span className={`tabular-nums ${active ? 'text-ayanami-highlight/70' : 'text-ayanami-accent/55'}`}>
      {value}
    </span>
  )
}

function HardwareFact({
  icon,
  label,
  value
}: {
  icon: ReactNode
  label: string
  value: string
}): JSX.Element {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-ayanami-accent/75">
        <span className="shrink-0">{icon}</span>
        {label}
      </p>
      <p
        className="mt-2.5 truncate text-[13px] font-medium text-ayanami-white"
        title={value}
      >
        {value}
      </p>
    </div>
  )
}

function StoreSkeleton(): JSX.Element {
  return (
    <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, index) => (
        <div
          key={index}
          className="overflow-hidden rounded-[12px] border border-ayanami-line/45 bg-ayanami-card"
        >
          <div className="skeleton aspect-[271/286]" />
          <div className="space-y-3 px-[18px] py-4">
            <div className="skeleton h-3.5 w-4/5 rounded-full" />
            <div className="skeleton h-2.5 w-1/2 rounded-full" />
            <div className="skeleton mt-6 h-2.5 w-2/3 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  )
}

function EmptyStore({
  hasSources,
  busy,
  onImport,
  onLoadSample,
  onOpenSettings
}: {
  hasSources: boolean
  busy: CatalogAction
  onImport: () => void
  onLoadSample: () => void
  onOpenSettings: () => void
}): JSX.Element {
  return (
    <section className="mt-8 overflow-hidden rounded-[14px] border border-dashed border-ayanami-line/70 bg-ayanami-card/40 px-6 py-14 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl border border-ayanami-line/70 bg-ayanami-card-2 text-ayanami-highlight">
        <StoreIcon className="h-6 w-6" />
      </div>

      <h2 className="mt-5 text-[20px] font-semibold tracking-[-0.01em] text-ayanami-highlight">
        {hasSources ? 'This catalog has no titles' : 'Your store shelves are empty'}
      </h2>
      <p className="mx-auto mt-2 max-w-lg text-[13px] leading-[19px] text-ayanami-accent">
        {hasSources
          ? 'The imported manifest is present, but it does not currently expose any games. Refresh the source or import a different manifest.'
          : 'Ayanami does not ship with a storefront. Import a local sources.json manifest — or start with the sample catalog — and the Store fills itself.'}
      </p>

      <div className="mt-7 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
        <button
          type="button"
          onClick={onImport}
          disabled={busy !== null}
          className="inline-flex h-11 items-center gap-2 rounded-[10px] border border-ayanami-line/70 bg-ayanami-card-2 px-5 text-[13px] font-medium text-ayanami-highlight transition hover:border-ayanami-accent/40 hover:bg-[#163761] disabled:cursor-wait disabled:opacity-70"
        >
          {busy === 'import' ? <Spinner className="h-4 w-4" /> : <PlusIcon className="h-4 w-4" />}
          {busy === 'import' ? 'Importing…' : 'Import manifest'}
        </button>
        <button
          type="button"
          onClick={onLoadSample}
          disabled={busy !== null}
          className="inline-flex h-11 items-center gap-2 rounded-[10px] border border-ayanami-line/45 px-5 text-[13px] font-medium text-ayanami-accent transition hover:border-ayanami-accent/35 hover:text-ayanami-highlight disabled:cursor-wait disabled:opacity-60"
        >
          {busy === 'sample' ? <Spinner className="h-4 w-4" /> : <StoreIcon className="h-4 w-4" />}
          {busy === 'sample' ? 'Loading sample…' : 'Load sample catalog'}
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-[10px] text-ayanami-accent/60">
        <code className="rounded-md border border-ayanami-line/45 bg-ayanami-ink/60 px-2 py-1 font-mono text-[9px] text-ayanami-accent">
          sources.json
        </code>
        <span>·</span>
        <span>Stored locally</span>
        <span>·</span>
        <span>No storefront account</span>
      </div>

      <button
        type="button"
        onClick={onOpenSettings}
        className="mt-5 inline-flex items-center gap-1.5 text-[10px] font-medium text-ayanami-accent/70 transition hover:text-ayanami-highlight"
      >
        <SlidersIcon className="h-3 w-3" />
        Manage catalog sources in Settings
      </button>
    </section>
  )
}

export function StoreView({
  catalogRevision,
  onCatalogChanged,
  onOpenSettings,
  onScrollTop,
  onToast
}: StoreViewProps): JSX.Element {
  const [snapshot, setSnapshot] = useState<CatalogSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [catalogBusy, setCatalogBusy] = useState<CatalogAction>(null)
  const [hardwareBusy, setHardwareBusy] = useState(false)
  const [selectedGameId, setSelectedGameId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [onlineFilter, setOnlineFilter] = useState<OnlineFilter>('all')
  const [specFilter, setSpecFilter] = useState<SpecFilter>('all')
  const [sortMode, setSortMode] = useState<SortMode>('popular')
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE)
  const [popular, setPopular] = useState<PopularGamesResult | null>(null)
  const [popularLoading, setPopularLoading] = useState(true)
  const [popularFailed, setPopularFailed] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)

    window.ayanami
      .listCatalog()
      .then((catalog) => {
        if (!active) return
        setSnapshot(catalog)
      })
      .catch((error) => {
        if (!active) return
        setLoadError(getErrorMessage(error))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [catalogRevision, reloadToken])

  useEffect(() => {
    let active = true
    setPopularLoading(true)
    setPopularFailed(false)

    window.ayanami
      .getPopularGames()
      .then((result) => {
        if (!active) return
        setPopular(result)
      })
      .catch(() => {
        if (!active) return
        setPopular(null)
        setPopularFailed(true)
      })
      .finally(() => {
        if (active) setPopularLoading(false)
      })

    return () => {
      active = false
    }
  }, [catalogRevision, reloadToken])

  const games = snapshot?.games ?? []
  const sources = snapshot?.sources ?? []
  const latestGames = useMemo(() => selectLatestCatalogGames(games), [games])
  const collapsedVersionCount = games.length - latestGames.length

  const popularGames = useMemo(() => {
    const byId = new Map(games.map((game) => [game.id, game]))
    const resolved = (popular?.games ?? [])
      .map((game) => byId.get(game.id))
      .filter((game): game is StoreGame => Boolean(game))
    if (resolved.length > 0) return resolved.slice(0, 20)
    return latestGames.slice(0, 20)
  }, [games, popular, latestGames])

  useEffect(() => {
    onScrollTop()
  }, [selectedGameId, onScrollTop])

  useEffect(() => {
    if (selectedGameId === null || !snapshot) return
    if (!snapshot.games.some((game) => game.id === selectedGameId)) {
      setSelectedGameId(null)
    }
  }, [snapshot, selectedGameId])

  const compatibilityById = useMemo(() => {
    const map = new Map<number, CompatibilityResult>()
    if (!snapshot) return map
    for (const game of snapshot.games) {
      map.set(game.id, evaluateRequirements(game.requirements, snapshot.hardware))
    }
    return map
  }, [snapshot])

  const onlineCounts = useMemo(() => {
    let online = 0
    let offline = 0
    let unchecked = 0
    for (const game of latestGames) {
      const bucket = onlineStatusBucket(game)
      if (bucket === 'online') online += 1
      else if (bucket === 'unchecked') unchecked += 1
      else offline += 1
    }
    return { online, offline, unchecked }
  }, [latestGames])

  const specCounts = useMemo(() => {
    const counts: Record<CompatibilityTier, number> = {
      recommended: 0,
      minimum: 0,
      below: 0,
      unknown: 0
    }
    for (const game of latestGames) {
      const tier = compatibilityById.get(game.id)?.tier ?? 'unknown'
      counts[tier] += 1
    }
    return counts
  }, [latestGames, compatibilityById])

  const recommendedCount = specCounts.recommended

  const normalizedQuery = normalizeSearch(query)
  const queryTokens = useMemo(
    () => normalizedQuery.split(' ').filter(Boolean),
    [normalizedQuery]
  )
  const hasFilters =
    normalizedQuery.length > 0 || onlineFilter !== 'all' || specFilter !== 'all'

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE)
  }, [normalizedQuery, onlineFilter, specFilter, sortMode, latestGames.length])

  const visibleGames = useMemo(() => {
    if (!snapshot) return []
    const filtered: Array<{ game: StoreGame; relevance: number }> = []

    for (const game of latestGames) {
      if (onlineFilter !== 'all' && onlineStatusBucket(game) !== onlineFilter) continue
      if (specFilter !== 'all') {
        const tier = compatibilityById.get(game.id)?.tier ?? 'unknown'
        if (tier !== specFilter) continue
      }

      const relevance =
        queryTokens.length > 0 ? searchScore(game, normalizedQuery, queryTokens) : 0
      if (relevance === null) continue
      filtered.push({ game, relevance })
    }

    filtered.sort((firstEntry, secondEntry) => {
      const first = firstEntry.game
      const second = secondEntry.game

      if (queryTokens.length > 0 && firstEntry.relevance !== secondEntry.relevance) {
        return firstEntry.relevance - secondEntry.relevance
      }

      if (sortMode === 'release') {
        return (
          (second.releaseYear ?? 0) - (first.releaseYear ?? 0) ||
          first.title.localeCompare(second.title)
        )
      }
      if (sortMode === 'added') {
        const firstAdded = Date.parse(first.catalogAddedAt ?? '') || 0
        const secondAdded = Date.parse(second.catalogAddedAt ?? '') || 0
        return secondAdded - firstAdded || first.title.localeCompare(second.title)
      }
      if (sortMode === 'compatibility') {
        const firstTier = compatibilityById.get(first.id)?.tier ?? 'unknown'
        const secondTier = compatibilityById.get(second.id)?.tier ?? 'unknown'
        return (
          TIER_RANK[secondTier] - TIER_RANK[firstTier] ||
          first.title.localeCompare(second.title)
        )
      }
      return first.title.localeCompare(second.title)
    })

    return filtered.map((entry) => entry.game)
  }, [snapshot, latestGames, onlineFilter, specFilter, normalizedQuery, queryTokens, sortMode, compatibilityById])

  const isFrontPage = !hasFilters
  const sortLabel = SORT_OPTIONS.find((option) => option.value === sortMode)?.label ?? 'Most played'

  const frontPageGames = useMemo(() => {
    if (sortMode === 'popular') return popularGames
    const list = [...popularGames]
    list.sort((first, second) => {
      if (sortMode === 'release') {
        return (
          (second.releaseYear ?? 0) - (first.releaseYear ?? 0) ||
          first.title.localeCompare(second.title)
        )
      }
      if (sortMode === 'added') {
        const firstAdded = Date.parse(first.catalogAddedAt ?? '') || 0
        const secondAdded = Date.parse(second.catalogAddedAt ?? '') || 0
        return secondAdded - firstAdded || first.title.localeCompare(second.title)
      }
      if (sortMode === 'compatibility') {
        const firstTier = compatibilityById.get(first.id)?.tier ?? 'unknown'
        const secondTier = compatibilityById.get(second.id)?.tier ?? 'unknown'
        return TIER_RANK[secondTier] - TIER_RANK[firstTier] || first.title.localeCompare(second.title)
      }
      return first.title.localeCompare(second.title)
    })
    return list
  }, [popularGames, sortMode, compatibilityById])

  const displayGames = isFrontPage ? frontPageGames : visibleGames
  const frontPagePending =
    isFrontPage && popularLoading && popular === null && !popularFailed
  const frontPageLabel =
    popular?.source === 'catalog' || popularFailed ? 'Catalog highlights' : 'Popular on Steam'
  const renderedGames = displayGames.slice(0, visibleLimit)

  useEffect(() => {
    return window.ayanami.onCatalogGameUpdated((updatedGame) => {
      setSnapshot((current) => {
        if (!current) return current
        const index = current.games.findIndex((game) => game.id === updatedGame.id)
        if (index === -1) return current
        const nextGames = current.games.slice()
        nextGames[index] = updatedGame
        return { ...current, games: nextGames }
      })
    })
  }, [])

  const pendingEnrichmentKey = renderedGames
    .filter((game) => game.metadataStatus === 'pending')
    .map((game) => game.id)
    .join(',')

  useEffect(() => {
    if (!pendingEnrichmentKey) return
    const gameIds = pendingEnrichmentKey.split(',').map(Number)
    void window.ayanami.enrichCatalogGames(gameIds).catch(() => undefined)
  }, [pendingEnrichmentKey])

  const handleImport = useCallback(async (): Promise<void> => {
    if (catalogBusy) return
    setCatalogBusy('import')
    try {
      const result = await window.ayanami.importCatalogSource()
      if (!result) return
      onCatalogChanged()
      onToast(importSummary(result), 'success')
    } catch (error) {
      onToast(`Couldn’t import that manifest. ${getErrorMessage(error)}`, 'error')
    } finally {
      setCatalogBusy(null)
    }
  }, [catalogBusy, onCatalogChanged, onToast])

  const handleLoadSample = useCallback(async (): Promise<void> => {
    if (catalogBusy) return
    setCatalogBusy('sample')
    try {
      const result = await window.ayanami.loadSampleCatalog()
      onCatalogChanged()
      onToast(importSummary(result), 'success')
    } catch (error) {
      onToast(`Couldn’t load the sample catalog. ${getErrorMessage(error)}`, 'error')
    } finally {
      setCatalogBusy(null)
    }
  }, [catalogBusy, onCatalogChanged, onToast])

  const handleRefreshHardware = useCallback(async (): Promise<void> => {
    if (hardwareBusy) return
    setHardwareBusy(true)
    try {
      const hardware = await window.ayanami.getHardwareProfile(true)
      setSnapshot((previous) => (previous ? { ...previous, hardware } : previous))
      onToast('Hardware profile refreshed.', 'success')
    } catch (error) {
      onToast(`Couldn’t refresh this PC’s hardware. ${getErrorMessage(error)}`, 'error')
    } finally {
      setHardwareBusy(false)
    }
  }, [hardwareBusy, onToast])

  const clearFilters = useCallback((): void => {
    setQuery('')
    setOnlineFilter('all')
    setSpecFilter('all')
  }, [])

  const selectedGame = selectedGameId === null
    ? null
    : games.find((game) => game.id === selectedGameId) ?? null
  const selectedVersions = selectedGame ? olderCatalogVersions(selectedGame, games) : []

  if (selectedGame && snapshot) {
    const compatibility =
      compatibilityById.get(selectedGame.id) ??
      evaluateRequirements(selectedGame.requirements, snapshot.hardware)

    return (
      <StoreGameDetail
        game={selectedGame}
        compatibility={compatibility}
        hardware={snapshot.hardware}
        hardwareBusy={hardwareBusy}
        olderVersions={selectedVersions}
        onOpenVersion={(version) => setSelectedGameId(version.id)}
        onBack={() => setSelectedGameId(null)}
        onRefreshHardware={() => void handleRefreshHardware()}
        onToast={onToast}
      />
    )
  }

  const allSpecsUnknown = latestGames.length > 0 && specCounts.unknown === latestGames.length
  const sortOptions = isFrontPage
    ? SORT_OPTIONS
    : SORT_OPTIONS.filter((option) => option.value !== 'popular')

  return (
    <>
      <PageHeader
        title="Store"
        aside={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleImport()}
              disabled={catalogBusy !== null}
              className="inline-flex h-12 items-center gap-2.5 rounded-[10px] border border-ayanami-line/70 bg-ayanami-card-2 px-5 text-[13px] font-medium text-ayanami-highlight transition-colors hover:border-ayanami-accent/40 hover:bg-[#163761] disabled:cursor-wait disabled:opacity-70"
            >
              {catalogBusy === 'import' ? (
                <Spinner className="h-4 w-4" />
              ) : (
                <PlusIcon className="h-4 w-4" strokeWidth={1.9} />
              )}
              Import catalog
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Manage catalog sources"
              title="Manage catalog sources"
              className="flex h-12 w-12 items-center justify-center rounded-[10px] border border-ayanami-line/45 text-ayanami-accent transition hover:border-ayanami-accent/35 hover:text-ayanami-highlight"
            >
              <SlidersIcon className="h-4 w-4" />
            </button>
          </div>
        }
      />

      {loadError && (
        <div className="mb-6 flex flex-col gap-3 rounded-[10px] border border-red-400/20 bg-red-400/[0.05] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
            <div>
              <p className="text-[12px] font-medium text-red-100/90">
                {snapshot ? 'The catalog could not be refreshed' : 'The catalog could not be loaded'}
              </p>
              <p className="mt-0.5 text-[11px] leading-4 text-red-100/65">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReloadToken((token) => token + 1)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 self-start rounded-lg border border-red-400/25 px-3 text-[11px] font-medium text-red-100/85 transition hover:bg-red-400/10 sm:self-auto"
          >
            <RefreshIcon className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      {!snapshot && loading ? (
        <StoreSkeleton />
      ) : !snapshot ? (
        <div className="mt-6 flex flex-col items-center rounded-[14px] border border-dashed border-ayanami-line/70 bg-ayanami-card/40 px-6 py-16 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-ayanami-line/70 bg-ayanami-card-2 text-ayanami-accent">
            <StoreIcon className="h-5 w-5" />
          </span>
          <h2 className="mt-4 text-[18px] font-semibold text-ayanami-highlight">Store unavailable</h2>
          <p className="mt-2 max-w-md text-[12px] leading-5 text-ayanami-accent">
            Ayanami could not read its local catalog. Nothing has been changed.
          </p>
          <button
            type="button"
            onClick={() => setReloadToken((token) => token + 1)}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-[10px] border border-ayanami-line/70 bg-ayanami-card-2 px-4 text-[12px] font-medium text-ayanami-highlight transition hover:border-ayanami-accent/40"
          >
            <RefreshIcon className="h-3.5 w-3.5" />
            Try again
          </button>
        </div>
      ) : games.length === 0 ? (
        <EmptyStore
          hasSources={sources.length > 0}
          busy={catalogBusy}
          onImport={() => void handleImport()}
          onLoadSample={() => void handleLoadSample()}
          onOpenSettings={onOpenSettings}
        />
      ) : (
        <>
          <section className="relative mt-1 w-full max-w-[760px] rounded-[12px] border border-ayanami-line/40 bg-ayanami-card px-5 py-3">
            <div className="grid grid-cols-2 gap-x-6 gap-y-5 pr-32 sm:grid-cols-4">
              <HardwareFact
                icon={<CpuIcon className="h-3 w-3" />}
                label="Your PC"
                value={snapshot.hardware.cpu || 'Not detected'}
              />
              <HardwareFact
                icon={<MonitorIcon className="h-3 w-3" />}
                label="GPU"
                value={snapshot.hardware.gpu || 'Not detected'}
              />
              <HardwareFact
                icon={<MemoryIcon className="h-3 w-3" />}
                label="RAM"
                value={
                  snapshot.hardware.memoryGb > 0
                    ? `${Math.round(snapshot.hardware.memoryGb * 10) / 10} GB`
                    : 'Not detected'
                }
              />
              <HardwareFact
                icon={<HardDriveIcon className="h-3 w-3" />}
                label={
                  snapshot.hardware.storageDrive
                    ? `${snapshot.hardware.storageDrive}: free`
                    : 'Free space'
                }
                value={
                  snapshot.hardware.freeStorageGb !== null
                    ? `${Math.round(snapshot.hardware.freeStorageGb)} GB`
                    : 'Not detected'
                }
              />
            </div>
            <div className="absolute right-12 top-1/2 hidden -translate-y-1/2 flex-col gap-0.5 sm:flex">
              <span className="text-[12px] font-semibold text-ayanami-highlight">
                {recommendedCount.toLocaleString('en-US')} recommended
              </span>
              <span className="text-[10px] text-ayanami-accent/80">
                {specCounts.unknown > 0
                  ? `${specCounts.unknown.toLocaleString('en-US')} titles without specs`
                  : 'All titles have specs'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleRefreshHardware()}
              disabled={hardwareBusy}
              aria-label="Refresh detected hardware"
              title="Refresh detected hardware"
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-ayanami-accent/60 transition hover:bg-white/[0.04] hover:text-ayanami-highlight disabled:opacity-40"
            >
              <RefreshIcon className={`h-4 w-4 ${hardwareBusy ? 'animate-spin' : ''}`} />
            </button>
          </section>

          <div className="mt-7 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <label className="group flex h-[46px] w-full max-w-[932px] items-center gap-3 rounded-[9px] border border-[#1a3555] px-4 text-ayanami-accent transition-colors focus-within:border-ayanami-accent/50">
              <span className="text-[22px] leading-none text-ayanami-accent-strong">⌕</span>
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search titles, studios, genres…"
                aria-label="Search the store catalog"
                className="h-full w-full bg-transparent text-[13px] text-ayanami-highlight outline-none placeholder:text-ayanami-accent-strong"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ayanami-accent/70 transition hover:bg-white/[0.05] hover:text-ayanami-highlight"
                >
                  <CloseIcon className="h-3 w-3" />
                </button>
              )}
            </label>

            <div className="flex items-center gap-2">
              <div className="relative">
                <select
                  value={sortMode}
                  onChange={(event) => setSortMode(event.target.value as SortMode)}
                  aria-label="Sort store titles"
                  className="h-[46px] w-full appearance-none rounded-[9px] border-0 bg-ayanami-card-2 pl-4 pr-10 text-[13px] font-medium text-ayanami-highlight outline-none sm:w-[188px]"
                >
                  {sortOptions.map((option) => (
                    <option key={option.value} value={option.value} className="bg-ayanami-card">
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ayanami-highlight" />
              </div>
              <button
                type="button"
                onClick={() => setReloadToken((token) => token + 1)}
                disabled={loading}
                aria-label="Reload catalog"
                title="Reload catalog"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] border border-ayanami-line/45 text-ayanami-accent transition hover:border-ayanami-accent/35 hover:text-ayanami-highlight disabled:opacity-40"
              >
                <RefreshIcon className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <FilterChip active={onlineFilter === 'all'} onClick={() => setOnlineFilter('all')}>
              All titles
              <ChipCount value={latestGames.length} active={onlineFilter === 'all'} />
            </FilterChip>
            <FilterChip
              active={onlineFilter === 'online'}
              onClick={() => setOnlineFilter('online')}
              dotColor={ONLINE_AVAILABLE_META.color}
              title={ONLINE_AVAILABLE_META.description}
            >
              {ONLINE_AVAILABLE_META.label}
              <ChipCount value={onlineCounts.online} active={onlineFilter === 'online'} />
            </FilterChip>
            <FilterChip
              active={onlineFilter === 'offline'}
              onClick={() => setOnlineFilter('offline')}
              dotColor={ONLINE_STATUS_META.offline.color}
              title={ONLINE_STATUS_META.offline.description}
            >
              {ONLINE_STATUS_META.offline.label}
              <ChipCount value={onlineCounts.offline} active={onlineFilter === 'offline'} />
            </FilterChip>
            {onlineCounts.unchecked > 0 && (
              <FilterChip
                active={onlineFilter === 'unchecked'}
                onClick={() => setOnlineFilter('unchecked')}
                dotColor={ONLINE_UNCHECKED_META.color}
                title={ONLINE_UNCHECKED_META.description}
              >
                {ONLINE_UNCHECKED_META.shortLabel}
                <ChipCount value={onlineCounts.unchecked} active={onlineFilter === 'unchecked'} />
              </FilterChip>
            )}

            <span className="mx-1 hidden h-4 w-px bg-ayanami-line/50 sm:block" />

            <FilterChip active={specFilter === 'all'} onClick={() => setSpecFilter('all')}>
              All specs
              <ChipCount value={latestGames.length} active={specFilter === 'all'} />
            </FilterChip>
            {SPEC_FILTERS.filter((tier) => tier !== 'unknown' || specCounts.unknown > 0).map(
              (tier) => {
                const meta = COMPATIBILITY_META[tier]
                return (
                  <FilterChip
                    key={tier}
                    active={specFilter === tier}
                    onClick={() => setSpecFilter(tier)}
                    dotColor={meta.color}
                    title={meta.description}
                  >
                    {meta.shortLabel}
                    <ChipCount value={specCounts[tier]} active={specFilter === tier} />
                  </FilterChip>
                )
              }
            )}

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium text-ayanami-accent/70 transition hover:text-ayanami-highlight"
              >
                <CloseIcon className="h-2.5 w-2.5" />
                Clear
              </button>
            )}
          </div>

          <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
            <h2 className="text-[21px] font-semibold tracking-[-0.01em] text-ayanami-highlight">
              {hasFilters ? 'Matching titles' : frontPageLabel}
            </h2>
            <p className="text-[12px] text-ayanami-accent">
              {hasFilters
                ? `${visibleGames.length.toLocaleString('en-US')} of ${latestGames.length.toLocaleString('en-US')}`
                : frontPagePending
                  ? 'Refreshing popularity…'
                  : `${formatCount(popularGames.length, 'title')} · ${sortLabel}`}
            </p>
          </div>

          {frontPagePending ? (
            <StoreSkeleton />
          ) : displayGames.length === 0 ? (
            <div className="mt-5 flex flex-col items-center rounded-[14px] border border-dashed border-ayanami-line/70 bg-ayanami-card/40 px-6 py-14 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-ayanami-line/70 bg-ayanami-card-2 text-ayanami-accent">
                <SearchIcon className="h-5 w-5" />
              </span>
              <h2 className="mt-4 text-[18px] font-semibold text-ayanami-highlight">
                No titles match those filters
              </h2>
              <p className="mt-2 max-w-sm text-[12px] leading-5 text-ayanami-accent">
                Try a different search term, or clear the online and compatibility filters.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-5 inline-flex h-10 items-center gap-2 rounded-[10px] border border-ayanami-line/70 bg-ayanami-card-2 px-4 text-[12px] font-medium text-ayanami-highlight transition hover:border-ayanami-accent/40"
              >
                <CloseIcon className="h-3.5 w-3.5" />
                Clear filters
              </button>
            </div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
                {renderedGames.map((game) => (
                  <StoreGameCard
                    key={game.id}
                    game={game}
                    onOpen={(selected: StoreGame) => setSelectedGameId(selected.id)}
                  />
                ))}
              </div>

              {!isFrontPage && displayGames.length > visibleLimit && (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((limit) => limit + PAGE_SIZE)}
                    className="inline-flex h-11 items-center gap-2 rounded-[10px] border border-ayanami-line/45 px-5 text-[12px] font-medium text-ayanami-accent transition hover:border-ayanami-accent/35 hover:text-ayanami-highlight"
                  >
                    <PlusIcon className="h-3.5 w-3.5" />
                    Show {Math.min(PAGE_SIZE, displayGames.length - visibleLimit)} more
                    <span className="text-ayanami-accent/55">
                      · {formatCount(displayGames.length - visibleLimit, 'title')} remaining
                    </span>
                  </button>
                </div>
              )}
            </>
          )}

          <div className="mt-7 flex flex-wrap items-center justify-between gap-2 border-t border-ayanami-line/35 pt-4 text-[10px] text-ayanami-accent/60">
            <span>
              Showing {renderedGames.length} of{' '}
              {hasFilters
                ? `${visibleGames.length} matching`
                : isFrontPage
                  ? formatCount(popularGames.length, 'title')
                  : formatCount(latestGames.length, 'title')}{' '}
              · {formatCount(sources.length, 'catalog source')}
              {collapsedVersionCount > 0
                ? ` · ${collapsedVersionCount.toLocaleString('en-US')} older ${
                    collapsedVersionCount === 1 ? 'entry' : 'entries'
                  } grouped`
                : ''}
              {latestGames.length > 0 && !allSpecsUnknown
                ? ` · ${recommendedCount} clear recommended`
                : ''}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Recommended
              <span className="ml-1 h-1.5 w-1.5 rounded-full bg-amber-400" />
              Minimum
              <span className="ml-1 h-1.5 w-1.5 rounded-full bg-red-400" />
              Below minimum
            </span>
          </div>
        </>
      )}
    </>
  )
}
