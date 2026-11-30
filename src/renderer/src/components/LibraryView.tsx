import { useMemo, useState } from 'react'
import type { JSX } from 'react'
import type { Game } from '@shared/types'
import { createPlaceholderCover } from '@shared/placeholderCover'
import { formatCount, formatLastPlayed, formatPlaytime } from '../lib/format'
import { PageHeader } from './PageHeader'
import { GameCard } from './GameCard'
import { AlertCircleIcon, PlusIcon, RefreshIcon } from './Icons'
import { Spinner } from './Spinner'

interface LibraryViewProps {
  games: Game[]
  loading: boolean
  loadError: string | null
  launchingIds: ReadonlySet<number>
  onAddGame: () => void
  onLaunch: (game: Game) => void
  onOpenGame: (game: Game) => void
  onRetry: () => void
}

function AddGameButton({ onClick }: { onClick: () => void }): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-12 items-center gap-2.5 rounded-[10px] border border-ayanami-line/70 bg-ayanami-card-2 px-5 text-[13px] font-medium text-ayanami-highlight transition-colors hover:border-ayanami-accent/40 hover:bg-[#163761]"
    >
      <PlusIcon className="h-4 w-4" strokeWidth={1.9} />
      Add game
    </button>
  )
}

function HeroCover({ game }: { game: Game }): JSX.Element {
  const fallbackCover = useMemo(() => createPlaceholderCover(game.title), [game.title])
  const [coverFailed, setCoverFailed] = useState(false)
  const coverUrl = game.coverUrl && !coverFailed ? game.coverUrl : fallbackCover

  return (
    <img
      src={coverUrl}
      alt={`${game.title} cover art`}
      draggable={false}
      onError={() => setCoverFailed(true)}
      className="h-full w-full object-cover"
    />
  )
}

function ContinuePlaying({
  game,
  isLaunching,
  onLaunch
}: {
  game: Game
  isLaunching: boolean
  onLaunch: (game: Game) => void
}): JSX.Element {
  const meta = [formatPlaytime(game.totalPlaytimeSeconds), formatLastPlayed(game.lastPlayedAt)]

  return (
    <section className="relative mt-8 flex min-h-[280px] overflow-hidden rounded-[16px] border border-ayanami-line/40 bg-[#001c2d]">
      <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center px-7 py-8 lg:px-10">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#011c2c]">
          Jump back in
        </p>
        <h2 className="mt-3 max-w-[430px] text-[32px] font-semibold leading-[39px] tracking-[-0.02em] text-ayanami-highlight">
          Your next adventure starts right here.
        </h2>
        <p className="mt-3 text-[16px] font-semibold text-[#011c2c]">{game.title}</p>
        <p className="mt-2 text-[12px] text-ayanami-accent-strong">
          {meta.join('  ·  ')}
        </p>
        <button
          type="button"
          disabled={isLaunching}
          onClick={() => onLaunch(game)}
          className="mt-5 inline-flex h-[42px] w-[170px] items-center justify-center gap-2.5 rounded-[8px] bg-[#011c2c] text-[13px] font-semibold text-ayanami-soft transition disabled:cursor-wait disabled:opacity-70 hover:bg-[#06263f]"
        >
          {isLaunching ? (
            <Spinner className="h-3.5 w-3.5" />
          ) : (
            <span className="text-[11px]">▶</span>
          )}
          {isLaunching ? 'Launching…' : `Play ${game.title}`}
        </button>
      </div>

      <div className="relative hidden w-[450px] shrink-0 overflow-hidden md:block">
        <HeroCover game={game} />
        <div className="pointer-events-none absolute inset-y-0 left-0 w-[180px] bg-gradient-to-r from-[#001c2d] to-transparent" />
      </div>
    </section>
  )
}

function EmptyLibrary({ onAddGame }: { onAddGame: () => void }): JSX.Element {
  return (
    <div className="mt-8 overflow-hidden rounded-[14px] border border-dashed border-ayanami-line/70 bg-ayanami-card/40 px-6 py-16 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl border border-ayanami-line/70 bg-ayanami-card-2 text-ayanami-highlight">
        <PlusIcon className="h-6 w-6" />
      </div>
      <h2 className="mt-5 text-[20px] font-semibold tracking-[-0.01em] text-ayanami-highlight">
        Your library is waiting
      </h2>
      <p className="mx-auto mt-2 max-w-md text-[13px] leading-[19px] text-ayanami-accent">
        Add a game, choose its Windows executable, and it will be ready to launch from one quiet,
        local library.
      </p>
      <button
        type="button"
        onClick={onAddGame}
        className="mt-7 inline-flex h-11 items-center gap-2 rounded-[10px] border border-ayanami-line/70 bg-ayanami-card-2 px-5 text-[13px] font-medium text-ayanami-highlight transition-colors hover:border-ayanami-accent/40 hover:bg-[#163761]"
      >
        <PlusIcon className="h-4 w-4" />
        Add your first game
      </button>
      <p className="mt-6 text-[9px] font-semibold uppercase tracking-[0.22em] text-ayanami-accent/50">
        Stored locally · No account required
      </p>
    </div>
  )
}

function SkeletonGrid(): JSX.Element {
  return (
    <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="flex min-h-[304px] overflow-hidden rounded-[14px] border border-ayanami-line/35 bg-ayanami-card"
        >
          <div className="skeleton w-[185px] shrink-0" />
          <div className="flex-1 space-y-4 p-5">
            <div className="skeleton h-2.5 w-20 rounded-full" />
            <div className="skeleton h-6 w-3/5 rounded-md" />
            <div className="skeleton h-3 w-32 rounded-full" />
            <div className="skeleton h-3 w-40 rounded-full" />
            <div className="skeleton mt-10 h-[42px] w-full rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function LibraryView({
  games,
  loading,
  loadError,
  launchingIds,
  onAddGame,
  onLaunch,
  onOpenGame,
  onRetry
}: LibraryViewProps): JSX.Element {
  const [query, setQuery] = useState('')
  const totalPlaytime = games.reduce((sum, game) => sum + game.totalPlaytimeSeconds, 0)
  const runningCount = games.filter((game) => game.isRunning).length
  const summary =
    games.length === 0
      ? 'Your local collection lives here — no storefront, no clutter.'
      : `${formatCount(games.length, 'game')}  ·  ${
          totalPlaytime > 0 ? `${formatPlaytime(totalPlaytime)} logged` : 'No playtime yet'
        }${runningCount > 0 ? `  ·  ${runningCount} running now` : ''}`

  const filteredGames = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return games
    return games.filter((game) => game.title.toLowerCase().includes(needle))
  }, [games, query])

  const continueGame = useMemo(() => {
    const running = games.find((game) => game.isRunning)
    if (running) return running
    const played = [...games]
      .filter((game) => game.lastPlayedAt)
      .sort((a, b) => (a.lastPlayedAt! < b.lastPlayedAt! ? 1 : -1))
    return played[0] ?? games[0] ?? null
  }, [games])

  return (
    <>
      <PageHeader title="Library" description={summary} aside={<AddGameButton onClick={onAddGame} />} />

      {loadError && games.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-[14px] border border-red-400/15 bg-red-400/[0.035] px-6 py-14 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-red-400/20 bg-red-400/[0.08] text-red-300">
            <AlertCircleIcon className="h-5 w-5" />
          </span>
          <h2 className="mt-4 text-[18px] font-semibold text-ayanami-highlight">
            Your library couldn’t be loaded
          </h2>
          <p className="mt-2 max-w-md text-[12px] leading-5 text-ayanami-accent">{loadError}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-6 inline-flex h-10 items-center gap-2 rounded-[10px] border border-ayanami-line/70 bg-ayanami-card-2 px-4 text-[12px] font-medium text-ayanami-highlight transition hover:border-ayanami-accent/40"
          >
            <RefreshIcon className="h-3.5 w-3.5" />
            Try again
          </button>
        </div>
      ) : loading && games.length === 0 ? (
        <SkeletonGrid />
      ) : games.length === 0 ? (
        <EmptyLibrary onAddGame={onAddGame} />
      ) : (
        <>
          {continueGame && (
            <ContinuePlaying
              game={continueGame}
              isLaunching={launchingIds.has(continueGame.id)}
              onLaunch={onLaunch}
            />
          )}

          <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-baseline gap-3">
              <h2 className="text-[21px] font-semibold tracking-[-0.01em] text-ayanami-highlight">
                All games
              </h2>
              <span className="text-[12px] text-ayanami-accent">
                {formatCount(games.length, 'title')}
              </span>
            </div>

            <label className="group flex h-[42px] w-full items-center gap-2.5 rounded-[8px] border border-[#1e262f] px-3.5 text-ayanami-accent transition-colors focus-within:border-ayanami-accent/40 sm:w-[280px]">
              <span className="text-[22px] leading-none text-ayanami-accent-strong">⌕</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search your games"
                aria-label="Search your games"
                className="w-full bg-transparent text-[12px] text-ayanami-highlight outline-none placeholder:text-ayanami-accent-strong"
              />
            </label>
          </div>

          {filteredGames.length === 0 ? (
            <p className="mt-8 rounded-[14px] border border-ayanami-line/45 bg-ayanami-card/50 px-5 py-10 text-center text-[13px] text-ayanami-accent">
              No games match “{query.trim()}”.
            </p>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
              {filteredGames.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  isLaunching={launchingIds.has(game.id)}
                  onLaunch={onLaunch}
                  onOpen={onOpenGame}
                />
              ))}
            </div>
          )}
        </>
      )}

      {loading && games.length > 0 && (
        <div className="mt-4 flex items-center gap-2 text-[10px] text-ayanami-accent">
          <Spinner className="h-3 w-3" />
          Refreshing library…
        </div>
      )}
    </>
  )
}
