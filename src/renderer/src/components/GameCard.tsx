import { useMemo, useState } from 'react'
import type { JSX } from 'react'
import type { Game } from '@shared/types'
import { createPlaceholderCover } from '@shared/placeholderCover'
import { formatLastPlayed, formatPlaytime } from '../lib/format'
import { PlayIcon } from './Icons'
import { Spinner } from './Spinner'

interface GameCardProps {
  game: Game
  isLaunching: boolean
  onLaunch: (game: Game) => void
  onOpen: (game: Game) => void
}

export function GameCard({
  game,
  isLaunching,
  onLaunch,
  onOpen
}: GameCardProps): JSX.Element {
  const fallbackCover = useMemo(() => createPlaceholderCover(game.title), [game.title])
  const [coverFailed, setCoverFailed] = useState(false)
  const coverUrl = game.coverUrl && !coverFailed ? game.coverUrl : fallbackCover

  return (
    <article
      className={`group relative flex min-h-[304px] overflow-hidden rounded-[14px] border bg-[#131c2b] transition-all duration-300 ${
        game.isRunning
          ? 'border-emerald-400/25 shadow-[0_18px_50px_-24px_rgba(16,185,129,0.45)]'
          : 'border-ayanami-line/35 hover:border-ayanami-line/80 hover:shadow-[0_24px_55px_-28px_rgba(0,0,0,0.9)]'
      }`}
    >
      <button
        type="button"
        onClick={() => onOpen(game)}
        aria-label={`Open details for ${game.title}`}
        className="relative w-[185px] shrink-0 p-[14px] pr-0 text-left"
      >
        <div className="relative h-full min-h-[276px] overflow-hidden rounded-[10px] bg-[#071523]">
          <img
            src={coverUrl}
            alt={`${game.title} cover art`}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setCoverFailed(true)}
            className={`h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03] ${
              game.isRunning ? 'brightness-[0.82]' : ''
            }`}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#021024]/45 via-transparent to-transparent" />
          <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/[0.05]" />

          {game.isRunning && (
            <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-[#04120f]/85 px-2 py-1 text-[8px] font-semibold uppercase tracking-[0.14em] text-emerald-300 backdrop-blur-md">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </span>
              Running
            </span>
          )}
        </div>
      </button>

      <div className="flex min-w-0 flex-1 flex-col px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#011c2c]">
            {game.isRunning ? 'Running now' : 'Installed'}
          </span>
          <button
            type="button"
            onClick={() => onOpen(game)}
            aria-label={`Options for ${game.title}`}
            title="Game details"
            className="-mr-1 -mt-1 flex h-7 w-8 items-center justify-center rounded-md text-[15px] leading-none tracking-[0.1em] text-ayanami-accent/75 transition hover:bg-white/[0.05] hover:text-ayanami-highlight"
          >
            •••
          </button>
        </div>

        <button
          type="button"
          onClick={() => onOpen(game)}
          className="mt-5 min-w-0 text-left"
        >
          <h3 className="line-clamp-2 text-[21px] font-semibold leading-[25px] tracking-[-0.02em] text-ayanami-highlight">
            {game.title}
          </h3>
        </button>

        <div className="mt-4 space-y-1.5">
          <p className="truncate text-[13px] text-ayanami-accent-strong">
            {formatPlaytime(game.totalPlaytimeSeconds)}
          </p>
          <p className="truncate text-[12px] text-ayanami-accent-strong">
            {formatLastPlayed(game.lastPlayedAt)}
          </p>
        </div>

        <div className="mt-auto pt-5">
          <div className="mb-3 h-px w-full bg-ayanami-line/35" />
          <button
            type="button"
            disabled={game.isRunning || isLaunching}
            onClick={() => onLaunch(game)}
            aria-busy={isLaunching}
            className={`flex h-[42px] w-[270px] max-w-full items-center justify-center gap-2 rounded-lg border text-[13px] font-semibold transition-all duration-200 ${
              game.isRunning
                ? 'cursor-default border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300'
                : 'border-ayanami-line/45 bg-ayanami-ink text-ayanami-highlight hover:border-ayanami-line hover:bg-[#06263f] active:scale-[0.99] disabled:cursor-wait disabled:opacity-70'
            }`}
          >
            {isLaunching ? (
              <Spinner className="h-3.5 w-3.5" />
            ) : game.isRunning ? (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            ) : (
              <PlayIcon className="h-3.5 w-3.5 translate-x-px" />
            )}
            {game.isRunning ? 'Running' : isLaunching ? 'Launching…' : 'Play'}
          </button>
        </div>
      </div>
    </article>
  )
}
