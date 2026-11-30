import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent, JSX, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type {
  DownloadPostprocessStatus,
  DownloadQueueItem,
  DownloadSettings,
  DownloadStatus,
  DownloadsSnapshot,
  ReleaseType
} from '@shared/types'
import { getErrorMessage } from '../lib/errors'
import { formatBytes, formatCount } from '../lib/format'
import { PageHeader } from './PageHeader'
import { Spinner } from './Spinner'
import type { ToastTone } from './Toast'
import {
  AlertCircleIcon,
  ArchiveIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  DownloadsIcon,
  FolderIcon,
  InfoIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
  WifiIcon
} from './Icons'

interface DownloadsViewProps {
  onToast: (message: string, tone?: ToastTone) => void
}

const STATUS_META: Record<
  DownloadStatus,
  { label: string; tone: string; dot: string; bar: string }
> = {
  queued: {
    label: 'Queued',
    tone: 'text-ayanami-accent/80',
    dot: 'bg-ayanami-accent/60',
    bar: 'from-ayanami-accent/50 to-ayanami-accent/40'
  },
  downloading: {
    label: 'Downloading',
    tone: 'text-ayanami-highlight',
    dot: 'bg-ayanami-accent-strong shadow-[0_0_8px_rgba(151,194,245,0.8)]',
    bar: 'from-[#97C2F5] to-[#7DA0CA]'
  },
  paused: {
    label: 'Paused',
    tone: 'text-amber-300/85',
    dot: 'bg-amber-400',
    bar: 'from-amber-400/70 to-amber-300/60'
  },
  complete: {
    label: 'Complete',
    tone: 'text-emerald-300/85',
    dot: 'bg-emerald-400',
    bar: 'from-emerald-400/70 to-emerald-300/80'
  },
  error: {
    label: 'Error',
    tone: 'text-red-300/90',
    dot: 'bg-red-400',
    bar: 'from-red-400/70 to-red-300/60'
  }
}

const RELEASE_LABELS: Record<ReleaseType, string> = {
  preinstalled: 'Pre-installed',
  repack: 'Repack'
}

function formatSpeed(bytesPerSecond: number): string {
  return bytesPerSecond > 0 ? `${formatBytes(bytesPerSecond)}/s` : '—'
}

function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—'
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${Math.round(seconds % 60)}s`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes % 60}m`
}

function postprocessTone(status: DownloadPostprocessStatus): string {
  if (status === 'error') return 'text-red-300/90'
  if (status === 'ready') return 'text-emerald-300/85'
  if (status === 'extracting' || status === 'installing' || status === 'pending') {
    return 'text-ayanami-highlight'
  }
  return 'text-ayanami-accent/70'
}

function isPostprocessBusy(status: DownloadPostprocessStatus): boolean {
  return status === 'pending' || status === 'extracting' || status === 'installing'
}

function Badge({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'accent' }): JSX.Element {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-medium ${
        tone === 'accent'
          ? 'border-ayanami-accent/30 bg-ayanami-accent/[0.08] text-ayanami-highlight'
          : 'border-ayanami-line/50 bg-ayanami-card-2/50 text-ayanami-accent'
      }`}
    >
      {children}
    </span>
  )
}

function IconButton({
  label,
  onClick,
  disabled,
  tone = 'default',
  children
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  tone?: 'default' | 'danger' | 'accent'
  children: ReactNode
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex h-8 w-8 items-center justify-center rounded-lg border transition disabled:cursor-wait disabled:opacity-40 ${
        tone === 'danger'
          ? 'border-transparent text-ayanami-accent/60 hover:border-red-400/30 hover:bg-red-400/[0.08] hover:text-red-300'
          : tone === 'accent'
            ? 'border-ayanami-accent/30 bg-ayanami-accent/[0.08] text-ayanami-highlight hover:border-ayanami-accent/45 hover:bg-ayanami-accent/[0.14]'
            : 'border-ayanami-line/45 text-ayanami-accent hover:border-ayanami-accent/35 hover:bg-white/[0.04] hover:text-ayanami-highlight'
      }`}
    >
      {children}
    </button>
  )
}

function StatCard({
  label,
  value,
  detail,
  icon
}: {
  label: string
  value: string
  detail: string
  icon: ReactNode
}): JSX.Element {
  return (
    <div className="px-5 py-5">
      <div className="flex items-center justify-between">
        <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-ayanami-accent">
          {label}
        </p>
        <span className="text-ayanami-accent">{icon}</span>
      </div>
      <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.02em] text-ayanami-white">
        {value}
      </p>
      <p className="mt-3 truncate text-[10.5px] text-ayanami-accent/85" title={detail}>
        {detail}
      </p>
    </div>
  )
}

function DownloadCard({
  item,
  busy,
  onPause,
  onResume,
  onRemove,
  onOpenFolder,
  onRetryPostprocess
}: {
  item: DownloadQueueItem
  busy: boolean
  onPause: () => void
  onResume: () => void
  onRemove: () => void
  onOpenFolder: () => void
  onRetryPostprocess: () => void
}): JSX.Element {
  const status = STATUS_META[item.status]
  const merging = item.phase === 'merge'
  const mergePercent =
    merging && item.totalBytes && item.mergeProcessedBytes !== undefined
      ? Math.max(0, Math.min(100, (item.mergeProcessedBytes / item.totalBytes) * 100))
      : null
  const rawPercent = mergePercent ?? Math.max(0, Math.min(100, item.progress))
  const percent = rawPercent >= 99.95 ? 100 : rawPercent
  const total = item.totalBytes
  const transferLine = merging
    ? item.totalBytes
      ? `${formatBytes(item.mergeProcessedBytes ?? 0)} merged of ${formatBytes(item.totalBytes)}`
      : `${formatBytes(item.mergeProcessedBytes ?? 0)} merged`
    : total && total > 0
      ? `${formatBytes(item.downloadedBytes)} of ${formatBytes(total)}`
      : item.downloadedBytes > 0
        ? `${formatBytes(item.downloadedBytes)} downloaded`
        : 'Waiting for size…'
  const postprocessVisible =
    item.status === 'complete' && item.postprocessStatus !== 'idle'

  return (
    <article className="group rounded-[10px] border border-ayanami-line/45 bg-ayanami-card/70 p-5 transition-colors hover:border-ayanami-accent/30">
      <div className="flex flex-wrap items-start gap-3.5">
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border ${
            item.status === 'error'
              ? 'border-red-400/25 bg-red-400/[0.07] text-red-300'
              : item.status === 'complete'
                ? 'border-emerald-400/25 bg-emerald-400/[0.06] text-emerald-300'
                : 'border-ayanami-line/60 bg-ayanami-card-2 text-ayanami-accent-strong'
          }`}
        >
          {item.downloadType === 'torrent' ? (
            <WifiIcon className="h-5 w-5" />
          ) : (
            <DownloadIcon className="h-5 w-5" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="max-w-full truncate text-[14px] font-semibold text-ayanami-white">
              {item.title}
            </h3>
            <Badge>{item.downloadType === 'torrent' ? 'Torrent' : 'HTTP'}</Badge>
            <Badge tone={item.releaseType === 'repack' ? 'accent' : 'default'}>
              {item.releaseType === 'repack' ? (
                <PlayIcon className="h-2.5 w-2.5" />
              ) : (
                <ArchiveIcon className="h-2.5 w-2.5" />
              )}
              {RELEASE_LABELS[item.releaseType]}
            </Badge>
          </div>
          <p
            className="mt-1.5 truncate text-[10px] text-ayanami-accent/60"
            title={item.filePath ?? item.savePath}
          >
            {item.filePath ?? item.savePath}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 text-[10px] font-medium ${
              merging ? STATUS_META.downloading.tone : status.tone
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${merging ? STATUS_META.downloading.dot : status.dot}`}
            />
            {merging ? 'Merging parts' : status.label}
          </span>

          <div className="flex items-center gap-1.5">
            {(item.status === 'downloading' || item.status === 'queued') && !merging && (
              <IconButton label="Pause download" onClick={onPause} disabled={busy}>
                <PauseIcon className="h-3.5 w-3.5" />
              </IconButton>
            )}
            {(item.status === 'paused' || item.status === 'error') && (
              <IconButton label="Resume download" onClick={onResume} disabled={busy} tone="accent">
                <PlayIcon className="h-3.5 w-3.5" />
              </IconButton>
            )}
            {(item.status === 'complete' || item.status === 'error') && (
              <IconButton label="Open download folder" onClick={onOpenFolder} disabled={busy}>
                <FolderIcon className="h-3.5 w-3.5" />
              </IconButton>
            )}
            {item.status === 'complete' && item.postprocessStatus === 'error' && (
              <IconButton
                label="Retry extraction or installer"
                onClick={onRetryPostprocess}
                disabled={busy}
              >
                <RefreshIcon className="h-3.5 w-3.5" />
              </IconButton>
            )}
            <IconButton
              label={merging ? 'Wait for merge to finish' : 'Remove download'}
              onClick={onRemove}
              disabled={busy || merging}
              tone="danger"
            >
              <TrashIcon className="h-3.5 w-3.5" />
            </IconButton>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ayanami-ink">
          <div
            className={`h-full rounded-full bg-gradient-to-r transition-[width] duration-500 ${
              merging ? STATUS_META.downloading.bar : status.bar
            } ${item.status === 'downloading' && !merging ? 'progress-shimmer' : ''}`}
            style={{ width: `${percent}%` }}
          />
        </div>
        <span className="w-11 text-right text-[10px] font-medium tabular-nums text-ayanami-accent">
          {merging ? `${Math.round(percent)}%` : percent.toFixed(item.status === 'downloading' ? 1 : 0)}
          %
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[10px] sm:grid-cols-4">
        <div>
          <p className="text-[8.5px] font-semibold uppercase tracking-[0.16em] text-ayanami-accent/55">
            {merging ? 'Merged' : 'Transferred'}
          </p>
          <p className="mt-1 truncate tabular-nums text-ayanami-highlight/85">{transferLine}</p>
        </div>
        <div>
          <p className="text-[8.5px] font-semibold uppercase tracking-[0.16em] text-ayanami-accent/55">
            Download
          </p>
          <p className="mt-1 tabular-nums text-ayanami-highlight">
            {merging ? '—' : formatSpeed(item.downloadSpeed)}
          </p>
        </div>
        <div>
          <p className="text-[8.5px] font-semibold uppercase tracking-[0.16em] text-ayanami-accent/55">
            Upload
          </p>
          <p className="mt-1 tabular-nums text-ayanami-highlight/85">
            {merging ? '—' : formatSpeed(item.uploadSpeed)}
          </p>
        </div>
        <div>
          <p className="text-[8.5px] font-semibold uppercase tracking-[0.16em] text-ayanami-accent/55">
            ETA
          </p>
          <p className="mt-1 tabular-nums text-ayanami-highlight/85">
            {item.status === 'downloading' && !merging ? formatEta(item.etaSeconds) : '—'}
          </p>
        </div>
      </div>

      {postprocessVisible && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-ayanami-line/45 bg-ayanami-card-2/35 px-3 py-2.5">
          {isPostprocessBusy(item.postprocessStatus) ? (
            <Spinner className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ayanami-accent-strong" />
          ) : item.postprocessStatus === 'error' ? (
            <AlertCircleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-300" />
          ) : (
            <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300/80" />
          )}
          <p className={`text-[10px] leading-5 ${postprocessTone(item.postprocessStatus)}`}>
            {item.postprocessMessage ?? 'Post-processing…'}
          </p>
        </div>
      )}

      {item.status === 'error' && item.errorMessage && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-400/20 bg-red-400/[0.05] px-3 py-2.5">
          <AlertCircleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-300" />
          <p className="text-[10px] leading-5 text-red-200/85">{item.errorMessage}</p>
        </div>
      )}
    </article>
  )
}

function FolderRow({
  label,
  description,
  path,
  busy,
  onChange
}: {
  label: string
  description: string
  path: string
  busy: boolean
  onChange: () => void
}): JSX.Element {
  return (
    <div className="rounded-[10px] bg-[#122c53] px-5 py-4">
      <div className="flex items-start gap-3">
        <FolderIcon className="mt-0.5 h-4 w-4 shrink-0 text-ayanami-accent" />
        <div className="min-w-0 flex-1">
          <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-ayanami-accent">
            {label}
          </p>
          <p className="mt-2 truncate text-[15px] text-ayanami-white" title={path}>
            {path}
          </p>
        </div>
        <button
          type="button"
          onClick={onChange}
          disabled={busy}
          className="inline-flex h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-[7px] border border-[#5483b3] px-4 text-[11px] font-medium text-ayanami-highlight transition hover:bg-ayanami-card-2/60 disabled:cursor-wait disabled:opacity-50"
        >
          {busy && <Spinner className="h-3 w-3" />}
          Change
        </button>
      </div>
      <p className="mt-2 pl-7 text-[10.5px] text-ayanami-accent/85">{description}</p>
    </div>
  )
}

function AddDownloadModal({
  settings,
  onClose,
  onToast
}: {
  settings: DownloadSettings
  onClose: () => void
  onToast: (message: string, tone?: ToastTone) => void
}): JSX.Element {
  const [uri, setUri] = useState('')
  const [torrentPath, setTorrentPath] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [releaseType, setReleaseType] = useState<ReleaseType>('preinstalled')
  const [busy, setBusy] = useState(false)
  const [pickerBusy, setPickerBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const torrentName = torrentPath ? (torrentPath.split(/[\\/]/).pop() ?? torrentPath) : null

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [busy, onClose])

  const handlePickTorrent = async (): Promise<void> => {
    if (busy || pickerBusy) return
    setPickerBusy(true)
    setError(null)
    try {
      const selected = await window.ayanami.pickTorrentFile()
      if (!selected) return
      setTorrentPath(selected)
      setUri('')
    } catch (pickError) {
      setError(getErrorMessage(pickError))
    } finally {
      setPickerBusy(false)
    }
  }

  const handleSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (busy) return

    const trimmedUri = uri.trim()
    if (!trimmedUri && !torrentPath) {
      setError('Paste a magnet link or direct download URL, or choose a .torrent file.')
      return
    }
    if (!torrentPath && !/^(magnet:|https?:\/\/)/i.test(trimmedUri)) {
      setError('Only magnet links, http(s) download URLs, and local .torrent files are supported.')
      return
    }

    setBusy(true)
    setError(null)
    try {
      const result = await window.ayanami.addDownload({
        ...(torrentPath ? { torrentPath } : { uri: trimmedUri }),
        releaseType,
        ...(title.trim() ? { title: title.trim() } : {})
      })
      if (!result.item) {
        onToast('The download page opened in Ayanami.', 'info')
        onClose()
        return
      }
      onToast(
        result.alreadyQueued
          ? `“${result.item.title}” is already in the download queue.`
          : `“${result.item.title}” was added to Downloads.`,
        result.alreadyQueued ? 'info' : 'success'
      )
      onClose()
    } catch (submitError) {
      setError(getErrorMessage(submitError))
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div
        className="overlay-enter absolute inset-0 bg-[#05070b]/80 backdrop-blur-md"
        onClick={() => {
          if (!busy) onClose()
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-download-title"
        className="modal-card relative flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-[14px] border border-ayanami-line/70 bg-[#0a1a2b] shadow-[0_40px_120px_-20px_rgba(0,0,0,0.9)]"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-ayanami-accent/40 to-transparent" />
        <div className="flex items-start gap-4 px-6 pb-4 pt-6">
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-semibold uppercase tracking-[0.24em] text-ayanami-accent">
              New transfer
            </p>
            <h2
              id="add-download-title"
              className="mt-2 text-[24px] font-semibold tracking-[-0.02em] text-ayanami-white"
            >
              Add a download
            </h2>
            <p className="mt-1.5 text-[12px] leading-5 text-ayanami-accent">
              Magnet links, direct file URLs, and local .torrent files join the same queue.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close add download dialog"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-ayanami-line/50 text-ayanami-accent transition hover:bg-white/[0.05] hover:text-ayanami-highlight disabled:opacity-40"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
          {error && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-400/15 bg-red-400/[0.05] px-3.5 py-3 text-[10.5px] leading-5 text-red-200/85">
              <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
              <p>{error}</p>
            </div>
          )}

          <label className="block">
            <span className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.18em] text-ayanami-accent/70">
              Link or magnet
            </span>
            <textarea
              value={uri}
              onChange={(event) => {
                setUri(event.target.value)
                if (event.target.value.trim()) setTorrentPath(null)
              }}
              rows={3}
              autoFocus
              spellCheck={false}
              placeholder="magnet:?xt=urn:btih:…  or  https://example.com/game.zip"
              className="w-full resize-none rounded-[10px] border border-ayanami-line/60 bg-ayanami-ink/70 px-3.5 py-3 font-mono text-[11px] leading-5 text-ayanami-highlight outline-none transition placeholder:text-ayanami-accent/45 focus:border-ayanami-accent/50"
            />
          </label>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handlePickTorrent()}
              disabled={busy || pickerBusy}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-ayanami-line/55 px-3 text-[10px] font-medium text-ayanami-accent transition hover:border-ayanami-accent/40 hover:text-ayanami-highlight disabled:cursor-wait disabled:opacity-50"
            >
              {pickerBusy ? <Spinner className="h-3 w-3" /> : <ArchiveIcon className="h-3 w-3" />}
              {torrentPath ? 'Choose another .torrent' : 'Choose .torrent file'}
            </button>
            {torrentPath && (
              <>
                <span
                  className="min-w-0 flex-1 truncate text-[10px] text-ayanami-accent"
                  title={torrentPath}
                >
                  {torrentName}
                </span>
                <button
                  type="button"
                  onClick={() => setTorrentPath(null)}
                  disabled={busy}
                  aria-label="Remove selected torrent file"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-ayanami-line/50 text-ayanami-accent transition hover:bg-white/[0.05] hover:text-ayanami-highlight disabled:opacity-40"
                >
                  <CloseIcon className="h-3 w-3" />
                </button>
              </>
            )}
          </div>

          <label className="mt-4 block">
            <span className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.18em] text-ayanami-accent/70">
              Title{' '}
              <span className="font-normal normal-case tracking-normal text-ayanami-accent/50">
                (optional)
              </span>
            </span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={240}
              placeholder="Detected from the link when left empty"
              className="h-10 w-full rounded-[10px] border border-ayanami-line/60 bg-ayanami-ink/70 px-3.5 text-[12px] text-ayanami-highlight outline-none transition placeholder:text-ayanami-accent/45 focus:border-ayanami-accent/50"
            />
          </label>

          <div className="mt-4">
            <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-ayanami-accent/70">
              Release type
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  {
                    value: 'preinstalled' as ReleaseType,
                    label: 'Pre-installed',
                    detail: 'Extract .zip / .rar into your Games folder and delete the archive.'
                  },
                  {
                    value: 'repack' as ReleaseType,
                    label: 'Repack',
                    detail: 'Open the setup .exe automatically when the download finishes.'
                  }
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setReleaseType(option.value)}
                  aria-pressed={releaseType === option.value}
                  className={`rounded-[10px] border p-3 text-left transition ${
                    releaseType === option.value
                      ? 'border-ayanami-accent/45 bg-ayanami-accent/[0.08]'
                      : 'border-ayanami-line/45 bg-ayanami-card/40 hover:border-ayanami-accent/30'
                  }`}
                >
                  <span className="flex items-center gap-2 text-[11.5px] font-semibold text-ayanami-highlight">
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                        releaseType === option.value
                          ? 'border-ayanami-accent bg-ayanami-accent text-ayanami-ink'
                          : 'border-ayanami-line text-transparent'
                      }`}
                    >
                      <CheckIcon className="h-2.5 w-2.5" strokeWidth={3} />
                    </span>
                    {option.label}
                  </span>
                  <span className="mt-1.5 block pl-6 text-[10px] leading-4 text-ayanami-accent">
                    {option.detail}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2.5 rounded-[10px] border border-ayanami-line/45 bg-ayanami-card/40 px-3.5 py-3">
            <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-ayanami-accent/70" />
            <p className="text-[10px] leading-5 text-ayanami-accent">
              Files are saved to{' '}
              <span className="text-ayanami-highlight">{settings.downloadDirectory}</span>.
              Pre-installed archives are unpacked into{' '}
              <span className="text-ayanami-highlight">{settings.gamesDirectory}</span> after
              download.
            </p>
          </div>

          <div className="mt-5 flex flex-col-reverse gap-2.5 border-t border-ayanami-line/45 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="inline-flex h-10 items-center justify-center rounded-[10px] border border-ayanami-line/55 px-4 text-[11.5px] font-medium text-ayanami-accent transition hover:border-ayanami-accent/35 hover:text-ayanami-highlight disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-ayanami-highlight px-4 text-[11.5px] font-semibold text-ayanami-ink transition hover:bg-white active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
            >
              {busy ? <Spinner className="h-4 w-4" /> : <PlusIcon className="h-4 w-4" />}
              {busy ? 'Adding…' : 'Start download'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}

function DownloadSkeleton(): JSX.Element {
  return (
    <div className="space-y-3">
      {Array.from({ length: 3 }).map((_, index) => (
        <div
          key={index}
          className="rounded-[10px] border border-ayanami-line/45 bg-ayanami-card/70 p-5"
        >
          <div className="flex items-center gap-3.5">
            <div className="skeleton h-11 w-11 rounded-[10px]" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-3.5 w-2/5 rounded-full" />
              <div className="skeleton h-2.5 w-3/5 rounded-full" />
            </div>
          </div>
          <div className="skeleton mt-4 h-1.5 w-full rounded-full" />
          <div className="mt-4 grid grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((__, cell) => (
              <div key={cell} className="space-y-1.5">
                <div className="skeleton h-2 w-12 rounded-full" />
                <div className="skeleton h-2.5 w-16 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export function DownloadsView({ onToast }: DownloadsViewProps): JSX.Element {
  const [snapshot, setSnapshot] = useState<DownloadsSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [busyIds, setBusyIds] = useState<Set<number>>(new Set())
  const [settingsBusy, setSettingsBusy] = useState<'downloads' | 'games' | null>(null)

  useEffect(() => {
    let active = true
    window.ayanami
      .listDownloads()
      .then((result) => {
        if (!active) return
        setSnapshot(result)
        setLoadError(null)
      })
      .catch((error) => {
        if (!active) return
        setLoadError(getErrorMessage(error))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    const unsubscribe = window.ayanami.onDownloadUpdated((update) => {
      setSnapshot((current) => {
        if (!current) return current
        const nextItem = update.item
        const items = nextItem
          ? current.items.some((item) => item.id === nextItem.id)
            ? current.items.map((item) => (item.id === nextItem.id ? nextItem : item))
            : [nextItem, ...current.items]
          : current.items.filter((item) => item.id !== update.id)
        return { ...current, items: items.sort((first, second) => second.id - first.id) }
      })
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const items = snapshot?.items ?? []
  const settings = snapshot?.settings ?? null

  const stats = useMemo(() => {
    let downloadSpeed = 0
    let uploadSpeed = 0
    let activeCount = 0
    let queuedCount = 0
    let completeCount = 0
    for (const item of items) {
      downloadSpeed += item.downloadSpeed
      uploadSpeed += item.uploadSpeed
      if (item.status === 'downloading') activeCount += 1
      if (item.status === 'queued') queuedCount += 1
      if (item.status === 'complete') completeCount += 1
    }
    return { downloadSpeed, uploadSpeed, activeCount, queuedCount, completeCount }
  }, [items])

  const runAction = useCallback(
    async (id: number, action: () => Promise<unknown>, successMessage?: string): Promise<void> => {
      setBusyIds((previous) => new Set(previous).add(id))
      try {
        await action()
        if (successMessage) onToast(successMessage, 'success')
      } catch (error) {
        onToast(getErrorMessage(error), 'error')
      } finally {
        setBusyIds((previous) => {
          const next = new Set(previous)
          next.delete(id)
          return next
        })
      }
    },
    [onToast]
  )

  const handlePause = useCallback(
    (item: DownloadQueueItem): void => {
      void runAction(item.id, () => window.ayanami.pauseDownload(item.id))
    },
    [runAction]
  )

  const handleResume = useCallback(
    (item: DownloadQueueItem): void => {
      void runAction(item.id, () => window.ayanami.resumeDownload(item.id))
    },
    [runAction]
  )

  const handleRemove = useCallback(
    (item: DownloadQueueItem): void => {
      if (item.phase === 'merge') return
      const confirmed = window.confirm(
        `Remove “${item.title}” from Downloads?${
          item.status === 'complete'
            ? ' The downloaded files stay on disk.'
            : ' Incomplete files will be deleted.'
        }`
      )
      if (!confirmed) return
      void runAction(item.id, () => window.ayanami.removeDownload(item.id))
    },
    [runAction]
  )

  const handleOpenFolder = useCallback(
    (item: DownloadQueueItem): void => {
      void runAction(item.id, () => window.ayanami.openDownloadFolder(item.id))
    },
    [runAction]
  )

  const handleRetryPostprocess = useCallback(
    (item: DownloadQueueItem): void => {
      void runAction(
        item.id,
        () => window.ayanami.retryDownloadPostprocess(item.id),
        'Retrying post-processing…'
      )
    },
    [runAction]
  )

  const handlePickFolder = useCallback(
    async (kind: 'downloads' | 'games'): Promise<void> => {
      if (settingsBusy) return
      setSettingsBusy(kind)
      try {
        const selected = await window.ayanami.pickDownloadFolder(kind)
        if (!selected) return
        const updated = await window.ayanami.updateDownloadSettings(
          kind === 'games' ? { gamesDirectory: selected } : { downloadDirectory: selected }
        )
        setSnapshot((current) => (current ? { ...current, settings: updated } : current))
        onToast(kind === 'games' ? 'Games folder updated.' : 'Downloads folder updated.', 'success')
      } catch (error) {
        onToast(getErrorMessage(error), 'error')
      } finally {
        setSettingsBusy(null)
      }
    },
    [onToast, settingsBusy]
  )

  return (
    <>
      <PageHeader
        title="Downloads"
        description="A quiet queue for torrents, direct links, and everything after."
        aside={
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex h-12 items-center gap-2.5 rounded-[10px] border border-ayanami-line/70 bg-ayanami-card-2 px-5 text-[13px] font-medium text-ayanami-highlight transition-colors hover:border-ayanami-accent/40 hover:bg-[#163761]"
          >
            <PlusIcon className="h-4 w-4" strokeWidth={1.9} />
            Add download
          </button>
        }
      />

      {loadError && !snapshot && (
        <div className="mb-6 flex items-start gap-2.5 rounded-[10px] border border-red-400/20 bg-red-400/[0.05] px-4 py-3.5">
          <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
          <div>
            <p className="text-[12px] font-medium text-red-100/90">Downloads could not be loaded</p>
            <p className="mt-0.5 text-[11px] leading-4 text-red-100/65">{loadError}</p>
          </div>
        </div>
      )}

      <div className="mt-1 grid grid-cols-1 overflow-hidden rounded-[10px] border border-[#183c66] bg-[#122c53] sm:grid-cols-2 xl:grid-cols-4">
        <div className="bg-[#122c53]">
          <StatCard
            label="ACTIVE"
            value={String(stats.activeCount)}
            detail={
              stats.queuedCount > 0
                ? `${formatCount(stats.queuedCount, 'transfer')} queued`
                : 'Two transfers run at once'
            }
            icon={<DownloadsIcon className="h-4 w-4" />}
          />
        </div>
        <div className="bg-[#122c53]">
          <StatCard
            label="DOWNLOAD"
            value={stats.downloadSpeed > 0 ? formatSpeed(stats.downloadSpeed) : '—'}
            detail="Combined across active transfers"
            icon={<DownloadIcon className="h-4 w-4" />}
          />
        </div>
        <div className="bg-[#122c53]">
          <StatCard
            label="UPLOAD"
            value={stats.uploadSpeed > 0 ? formatSpeed(stats.uploadSpeed) : '—'}
            detail="Torrent seeding and peer traffic"
            icon={<WifiIcon className="h-4 w-4" />}
          />
        </div>
        <div className="bg-[#122c53]">
          <StatCard
            label="COMPLETED"
            value={String(stats.completeCount)}
            detail={
              stats.completeCount > 0
                ? 'Files ready or post-processed'
                : 'Finished transfers land here'
            }
            icon={<CheckIcon className="h-4 w-4" />}
          />
        </div>
      </div>

      <section className="mt-6 overflow-hidden rounded-[14px] border border-[#183c66] bg-[#021024]">
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-ayanami-white">Queue</h2>
          <span className="rounded-full border border-ayanami-line/50 bg-ayanami-card-2/45 px-4 py-1.5 text-[11px] text-ayanami-accent">
            {items.length > 0 ? formatCount(items.length, 'transfer') : 'Empty'}
          </span>
        </div>

        <div className="px-5 pb-5">
          {loading && !snapshot ? (
            <DownloadSkeleton />
          ) : items.length === 0 ? (
            <div className="rounded-[10px] border border-dashed border-ayanami-line/50 px-6 py-12 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-[12px] border border-ayanami-line/60 bg-ayanami-card-2 text-ayanami-accent-strong">
                <DownloadsIcon className="h-6 w-6" />
              </span>
              <h3 className="mt-5 text-[23px] font-semibold tracking-[-0.02em] text-ayanami-white">
                No transfers yet
              </h3>
              <p className="mx-auto mt-2.5 max-w-xl text-[12.5px] leading-[20px] text-ayanami-accent">
                Paste a magnet link or a direct download URL. Ayanami keeps the queue moving,
                unpacks pre-installed archives, and opens repack installers when they finish.
              </p>
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-ayanami-highlight px-5 text-[13px] font-semibold text-ayanami-ink transition hover:bg-white active:scale-[0.99]"
              >
                <PlusIcon className="h-4 w-4" strokeWidth={2} />
                Add your first download
              </button>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
                <span className="rounded-full bg-ayanami-card-2 px-3 py-1.5 text-[10.5px] text-ayanami-accent">
                  Torrent + magnet
                </span>
                <span className="rounded-full bg-ayanami-card-2 px-3 py-1.5 text-[10.5px] text-ayanami-accent">
                  4-part HTTP
                </span>
                <span className="rounded-full bg-ayanami-card-2 px-3 py-1.5 text-[10.5px] text-ayanami-accent">
                  Auto-extract
                </span>
                <span className="rounded-full bg-ayanami-card-2 px-3 py-1.5 text-[10.5px] text-ayanami-accent">
                  Installer launch
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <DownloadCard
                  key={item.id}
                  item={item}
                  busy={busyIds.has(item.id)}
                  onPause={() => handlePause(item)}
                  onResume={() => handleResume(item)}
                  onRemove={() => handleRemove(item)}
                  onOpenFolder={() => handleOpenFolder(item)}
                  onRetryPostprocess={() => handleRetryPostprocess(item)}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {settings && (
        <section className="mt-8">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-ayanami-white">
              Folders
            </h2>
            <p className="text-[11px] text-ayanami-accent/75">
              Post-download rules apply automatically
            </p>
          </div>
          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            <FolderRow
              label="Downloads"
              description="Archives, installers, and torrent payloads are saved here."
              path={settings.downloadDirectory}
              busy={settingsBusy === 'downloads'}
              onChange={() => void handlePickFolder('downloads')}
            />
            <FolderRow
              label="Games"
              description="Pre-installed archives are extracted into this folder."
              path={settings.gamesDirectory}
              busy={settingsBusy === 'games'}
              onChange={() => void handlePickFolder('games')}
            />
          </div>
        </section>
      )}

      {addOpen && settings && (
        <AddDownloadModal
          settings={settings}
          onClose={() => setAddOpen(false)}
          onToast={onToast}
        />
      )}
    </>
  )
}
