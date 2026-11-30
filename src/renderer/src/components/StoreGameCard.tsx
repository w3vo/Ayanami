import { useMemo, useState } from 'react'
import type { JSX } from 'react'
import type { StoreGame } from '@shared/types'
import { createPlaceholderCover } from '@shared/placeholderCover'
import { formatBytes, formatMonthYear } from '../lib/format'
import { OnlineStatusBadge } from './StoreBadges'

interface StoreGameCardProps {
  game: StoreGame
  onOpen: (game: StoreGame) => void
}

export function StoreGameCard({ game, onOpen }: StoreGameCardProps): JSX.Element {
  const fallbackCover = useMemo(
    () => createPlaceholderCover(game.title, 'STORE CATALOG · AYANAMI'),
    [game.title]
  )
  const [coverFailed, setCoverFailed] = useState(false)
  const coverUrl = game.coverUrl && !coverFailed ? game.coverUrl : fallbackCover

  const metaParts = [
    game.releaseYear ? String(game.releaseYear) : null,
    ...game.genres.slice(0, 2)
  ].filter(Boolean)
  const meta =
    metaParts.length > 0
      ? metaParts.join(' · ')
      : game.catalogAddedAt
        ? `Added ${formatMonthYear(game.catalogAddedAt)}`
        : 'Genre not listed'
  const sizeLabel = game.download.sizeBytes
    ? formatBytes(game.download.sizeBytes)
    : game.storageGb
      ? `${Math.round(game.storageGb)} GB`
      : null
  const mirrorLabel =
    game.download.mirrors.length > 0
      ? `${game.download.mirrors.length} mirrors`
      : game.onlineStatus === 'online-fix'
        ? 'Online play'
        : 'Direct download'

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-[12px] border border-ayanami-line/45 bg-ayanami-card transition-colors duration-300 hover:border-ayanami-accent/45">
      <button
        type="button"
        onClick={() => onOpen(game)}
        aria-label={`Open the store page for ${game.title}`}
        className="flex flex-1 flex-col text-left"
      >
        <div className="relative aspect-[271/286] overflow-hidden bg-[#071523]">
          <img
            src={coverUrl}
            alt={`${game.title} cover art`}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setCoverFailed(true)}
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.035]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#021024]/35 via-transparent to-transparent" />

          <div className="absolute left-2.5 top-2.5 flex max-w-[calc(100%-20px)] flex-wrap gap-1.5">
            <OnlineStatusBadge game={game} size="sm" variant="glass" />
          </div>

          {sizeLabel && (
            <span className="absolute bottom-2.5 right-2.5 inline-flex items-center rounded-[12px] bg-[#021024] px-2.5 py-1.5 text-[9px] font-medium text-ayanami-highlight">
              {sizeLabel}
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-col px-[16px] pb-4 pt-[16px]">
          <h3 className="line-clamp-2 min-h-[38px] text-[13px] font-semibold leading-[19px] tracking-[-0.01em] text-ayanami-highlight">
            {game.title}
          </h3>
          <p className="mt-2 truncate text-[10px] leading-[12px] text-ayanami-accent">{meta}</p>
          <div className="mt-auto pt-3">
            <div className="h-px w-full bg-ayanami-line/60" />
            <div className="flex items-center justify-between gap-2 pt-3">
              <span className="truncate text-[10px] text-ayanami-accent/80">{mirrorLabel}</span>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-[10px] font-semibold text-ayanami-highlight transition group-hover:text-ayanami-white">
                View game →
              </span>
            </div>
          </div>
        </div>
      </button>
    </article>
  )
}
